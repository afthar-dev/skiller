import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

/** The secrets the e2e backend is started with; the fake signs with the same ones. */
export const RAZORPAY_KEY_ID = "rzp_test_e2e";
export const RAZORPAY_KEY_SECRET = "e2e-key-secret";
export const RAZORPAY_WEBHOOK_SECRET = "e2e-webhook-secret";
/** RazorpayX (payouts) signs its webhooks with a secret of its own. */
export const RAZORPAYX_WEBHOOK_SECRET = "e2e-webhook-secret-x";

export type FakeOrder = { id: string; amount: number; currency: string; receipt: string | null; status: string; notes: Record<string, string>; created_at: number };
export type FakePayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: "authorized" | "captured" | "refunded" | "failed";
  captured: boolean;
  method: string;
  amount_refunded: number;
  notes: Record<string, string>;
  created_at: number;
};
export type FakeRefund = { id: string; payment_id: string; amount: number; status: string; notes: Record<string, string> };

export type FakePlan = { id: string; period: string; interval: number; item: { name: string; amount: number; currency: string } };
export type FakeSubscription = {
  id: string;
  plan_id: string;
  status: "created" | "active" | "cancelled";
  short_url: string;
  current_start: number | null;
  current_end: number | null;
  cancel_at_cycle_end: boolean;
  notes: Record<string, string>;
};
export type FakeFundAccount = { id: string; contact_id: string; account_type: "bank_account" | "vpa"; holder: string | null };
export type FakePayout = { id: string; fund_account_id: string; amount: number; mode: string; reference_id: string | null; status: string; utr: string | null };

/** What the browser's Razorpay Checkout hands the app after a subscription payment. */
export type SubscriptionProof = { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string };

/** What the browser's Razorpay Checkout hands the app after a payment. */
export type PaymentProof = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };

const hmac = (secret: string, text: string) => createHmac("sha256", secret).update(text).digest("hex");
const id = (prefix: string) => `${prefix}_${randomBytes(7).toString("hex")}`;

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      try {
        resolve(chunks.length ? (JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
  });
}

const send = (res: ServerResponse, status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

/**
 * A stand-in for the Razorpay REST API (the backend is started with RAZORPAY_BASE_URL pointing here) and for Razorpay's webhooks to the backend.
 * It lives in the Playwright main process, so tests reach its control routes over HTTP:
 *   POST /__pay      { razorpayOrderId, capture }  a customer paid the order: returns the proof the checkout window gives the app.
 *                    capture:false leaves the payment only "authorized", so the backend's verify answers 202.
 *   POST /__capture  { paymentId }                 the bank captured it: the payment.captured webhook is delivered to the backend.
 *   POST /__fail    { razorpayOrderId }            a payment attempt on the order was declined: the payment.failed webhook is delivered, which
 *                    sets the backend's order to FAILED (a later capture on the same Razorpay order still fulfils it).
 *   GET  /__orders                                  every order the backend created.
 *   POST /__paySubscription { subscriptionId }   the customer paid the subscription's first charge: subscription.activated is delivered
 *                    (with the payment and a period end one month or one year on) and the checkout proof is returned.
 *   POST /__chargeSubscription { subscriptionId } the next period was charged: subscription.charged is delivered.
 *   POST /__payoutProcessed { payoutId }          RazorpayX paid a payout out: payout.processed is delivered to the RazorpayX endpoint.
 *   GET  /__subscriptions, /__payouts             what the backend created.
 * RazorpayX (contacts, fund accounts, their validation, payouts) is answered here too, because the backend is given one base URL for both.
 * A fund account is validated about a second after it is created and the fund_account.validation.completed webhook says "active"; the
 * registered name is the holder's name, except for a holder whose name contains "MISMATCH", whom the bank knows under another name, so the
 * account is flagged for review as in production.
 * Refunds the backend creates are "processed" at once and the refund.processed webhook is delivered, as the real service does.
 */
export function startFakeRazorpay(port: number, apiUrl: string): Promise<Server> {
  const orders = new Map<string, FakeOrder>();
  const payments = new Map<string, FakePayment>();
  const refunds: FakeRefund[] = [];
  const refundsByKey = new Map<string, FakeRefund>();
  const plans = new Map<string, FakePlan>();
  const subscriptions = new Map<string, FakeSubscription>();
  const fundAccounts = new Map<string, FakeFundAccount>();
  const payouts = new Map<string, FakePayout>();
  const payoutsByKey = new Map<string, FakePayout>();
  const DAY = 24 * 60 * 60;

  async function post(path: string, secret: string, event: string, payload: Record<string, unknown>) {
    const body = JSON.stringify({ entity: "event", account_id: "acc_fake", event, contains: Object.keys(payload), payload, created_at: Math.floor(Date.now() / 1000) });
    try {
      await fetch(`${apiUrl}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-razorpay-signature": hmac(secret, body), "x-razorpay-event-id": `evt_${randomUUID().replace(/-/g, "").slice(0, 16)}` },
        body,
      });
    } catch (e) {
      console.error("[fake razorpay] webhook delivery failed", (e as Error).message);
    }
  }
  const deliver = (event: string, payload: Record<string, unknown>) => post("/v1/webhooks/razorpay", RAZORPAY_WEBHOOK_SECRET, event, payload);
  const deliverX = (event: string, payload: Record<string, unknown>) => post("/v1/webhooks/razorpayx", RAZORPAYX_WEBHOOK_SECRET, event, payload);

  /** The subscription's first or next charge: the period moves on and Razorpay says so. */
  async function charge(sub: FakeSubscription, event: "subscription.activated" | "subscription.charged") {
    const plan = plans.get(sub.plan_id);
    const now = Math.floor(Date.now() / 1000);
    sub.status = "active";
    sub.current_start = now;
    sub.current_end = now + (plan?.period === "yearly" ? 365 : 30) * DAY * (plan?.interval ?? 1);
    const payment: FakePayment = {
      id: id("pay"),
      order_id: id("order"),
      amount: plan?.item.amount ?? 0,
      currency: plan?.item.currency ?? "INR",
      status: "captured",
      captured: true,
      method: "upi",
      amount_refunded: 0,
      notes: sub.notes,
      created_at: now,
    };
    payments.set(payment.id, payment);
    await deliver(event, { subscription: { entity: sub }, payment: { entity: payment } });
    return payment;
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname.replace(/^\/v1/, "");
    const body = req.method === "POST" ? await readBody(req) : {};
    const notFound = () => send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: `fake razorpay: nothing at ${req.method} ${url.pathname}` } });

    if (req.method === "POST" && path === "/orders") {
      const order: FakeOrder = {
        id: id("order"),
        amount: Number(body.amount),
        currency: String(body.currency ?? "INR"),
        receipt: typeof body.receipt === "string" ? body.receipt : null,
        status: "created",
        notes: (body.notes as Record<string, string> | undefined) ?? {},
        created_at: Math.floor(Date.now() / 1000),
      };
      orders.set(order.id, order);
      return send(res, 200, order);
    }

    if (req.method === "POST" && path === "/plans") {
      const item = (body.item ?? {}) as { name?: string; amount?: number; currency?: string };
      const plan: FakePlan = { id: id("plan"), period: String(body.period ?? "monthly"), interval: Number(body.interval ?? 1), item: { name: String(item.name ?? "Plan"), amount: Number(item.amount), currency: String(item.currency ?? "INR") } };
      plans.set(plan.id, plan);
      return send(res, 200, plan);
    }
    if (req.method === "POST" && path === "/subscriptions") {
      // A database that outlived the last run still holds plan ids this process never made: Razorpay would know them, so the stand-in adopts them.
      if (!plans.has(String(body.plan_id))) plans.set(String(body.plan_id), { id: String(body.plan_id), period: "monthly", interval: 1, item: { name: "Plan", amount: 99900, currency: "INR" } });
      const sub: FakeSubscription = {
        id: id("sub"),
        plan_id: String(body.plan_id),
        status: "created",
        short_url: `https://rzp.io/i/${randomBytes(4).toString("hex")}`,
        current_start: null,
        current_end: null,
        cancel_at_cycle_end: false,
        notes: (body.notes as Record<string, string> | undefined) ?? {},
      };
      subscriptions.set(sub.id, sub);
      return send(res, 200, sub);
    }
    const subscription = /^\/subscriptions\/([^/]+)$/.exec(path);
    const subscriptionCancel = /^\/subscriptions\/([^/]+)\/cancel$/.exec(path);
    if (req.method === "POST" && subscriptionCancel) {
      const sub = subscriptions.get(subscriptionCancel[1]);
      if (!sub) return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
      // Like Razorpay: a subscription that never started or already ended cannot be cancelled at the cycle's end.
      if (sub.status !== "active") return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "Subscription is not cancellable in created status" } });
      if (Number(body.cancel_at_cycle_end) === 1) sub.cancel_at_cycle_end = true;
      else sub.status = "cancelled";
      return send(res, 200, sub);
    }
    if (req.method === "PATCH" && subscription) {
      const sub = subscriptions.get(subscription[1]);
      if (!sub) return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
      if (typeof body.plan_id === "string") sub.plan_id = body.plan_id;
      return send(res, 200, sub);
    }

    // RazorpayX
    if (req.method === "POST" && path === "/contacts") return send(res, 200, { id: id("cont"), entity: "contact", name: body.name, reference_id: body.reference_id ?? null });
    if (req.method === "POST" && path === "/fund_accounts") {
      const kind = body.account_type === "vpa" ? "vpa" : "bank_account";
      const bank = (body.bank_account ?? {}) as { name?: string };
      const fund: FakeFundAccount = { id: id("fa"), contact_id: String(body.contact_id), account_type: kind, holder: kind === "bank_account" ? (bank.name ?? null) : null };
      fundAccounts.set(fund.id, fund);
      return send(res, 200, { id: fund.id, entity: "fund_account", account_type: kind, contact_id: fund.contact_id, active: true });
    }
    if (req.method === "POST" && path === "/fund_accounts/validations") {
      const fundId = String(((body.fund_account ?? {}) as { id?: string }).id);
      const fund = fundAccounts.get(fundId);
      if (!fund) return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
      const validationId = id("fav");
      // The result arrives later by webhook, after the backend has stored the account it asked about.
      setTimeout(() => {
        const registered = fund.holder === null ? null : /MISMATCH/i.test(fund.holder) ? "Different Person" : fund.holder;
        void deliverX("fund_account.validation.completed", {
          "fund_account.validation": { entity: { id: validationId, entity: "fund_account.validation", fund_account: { id: fund.id }, status: "completed", results: { account_status: "active", registered_name: registered } } },
        });
      }, 1200);
      return send(res, 200, { id: validationId, entity: "fund_account.validation", status: "created", fund_account: { id: fund.id } });
    }
    if (req.method === "POST" && path === "/payouts") {
      const key = req.headers["x-payout-idempotency"];
      const repeated = typeof key === "string" ? payoutsByKey.get(key) : undefined;
      if (repeated) return send(res, 200, repeated);
      const payout: FakePayout = {
        id: id("pout"),
        fund_account_id: String(body.fund_account_id),
        amount: Number(body.amount),
        mode: String(body.mode ?? "IMPS"),
        reference_id: typeof body.reference_id === "string" ? body.reference_id : null,
        status: "processing",
        utr: null,
      };
      payouts.set(payout.id, payout);
      if (typeof key === "string") payoutsByKey.set(key, payout);
      return send(res, 200, payout);
    }
    const payoutOne = /^\/payouts\/([^/]+)$/.exec(path);
    if (req.method === "GET" && payoutOne) {
      const p = payouts.get(payoutOne[1]);
      return p ? send(res, 200, p) : send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
    }
    if (req.method === "GET" && path === "/payouts") {
      const ref = url.searchParams.get("reference_id");
      return send(res, 200, { entity: "collection", items: [...payouts.values()].filter((p) => !ref || p.reference_id === ref) });
    }

    const payment = /^\/payments\/([^/]+)$/.exec(path);
    if (req.method === "GET" && payment) {
      const p = payments.get(payment[1]);
      return p ? send(res, 200, p) : send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
    }

    const refundCreate = /^\/payments\/([^/]+)\/refund$/.exec(path);
    if (req.method === "POST" && refundCreate) {
      const p = payments.get(refundCreate[1]);
      if (!p) return send(res, 400, { error: { code: "BAD_REQUEST_ERROR", description: "The id provided does not exist" } });
      const key = req.headers["x-refund-idempotency"];
      const repeated = typeof key === "string" ? refundsByKey.get(key) : undefined;
      if (repeated) return send(res, 200, repeated);
      const refund: FakeRefund = { id: id("rfnd"), payment_id: p.id, amount: Number(body.amount), status: "processed", notes: (body.notes as Record<string, string> | undefined) ?? {} };
      refunds.push(refund);
      if (typeof key === "string") refundsByKey.set(key, refund);
      p.amount_refunded += refund.amount;
      if (p.amount_refunded >= p.amount) p.status = "refunded";
      // Razorpay tells the backend a moment after it answers.
      setTimeout(() => void deliver("refund.processed", { refund: { entity: refund } }), 200);
      return send(res, 200, refund);
    }

    const refundList = /^\/payments\/([^/]+)\/refunds$/.exec(path);
    if (req.method === "GET" && refundList) return send(res, 200, { entity: "collection", items: refunds.filter((r) => r.payment_id === refundList[1]) });

    // Reconciliation reads; nothing here is ever settled.
    if (req.method === "GET" && path === "/payments") return send(res, 200, { entity: "collection", items: [...payments.values()].filter((p) => p.captured) });
    if (req.method === "GET" && path === "/settlements") return send(res, 200, { entity: "collection", items: [] });

    if (req.method === "POST" && path === "/__pay") {
      const order = orders.get(String(body.razorpayOrderId));
      if (!order) return send(res, 404, { error: "unknown order" });
      const captured = body.capture !== false;
      const p: FakePayment = {
        id: id("pay"),
        order_id: order.id,
        amount: order.amount,
        currency: order.currency,
        status: captured ? "captured" : "authorized",
        captured,
        method: "upi",
        amount_refunded: 0,
        notes: order.notes,
        created_at: Math.floor(Date.now() / 1000),
      };
      payments.set(p.id, p);
      const proof: PaymentProof = { razorpay_payment_id: p.id, razorpay_order_id: order.id, razorpay_signature: hmac(RAZORPAY_KEY_SECRET, `${order.id}|${p.id}`) };
      return send(res, 200, proof);
    }

    if (req.method === "POST" && path === "/__fail") {
      const order = orders.get(String(body.razorpayOrderId));
      if (!order) return send(res, 404, { error: "unknown order" });
      const declined: FakePayment = {
        id: id("pay"),
        order_id: order.id,
        amount: order.amount,
        currency: order.currency,
        status: "failed",
        captured: false,
        method: "card",
        amount_refunded: 0,
        notes: order.notes,
        created_at: Math.floor(Date.now() / 1000),
      };
      await deliver("payment.failed", { payment: { entity: declined } });
      return send(res, 200, declined);
    }

    if (req.method === "POST" && path === "/__capture") {
      const p = payments.get(String(body.paymentId));
      if (!p) return send(res, 404, { error: "unknown payment" });
      p.status = "captured";
      p.captured = true;
      await deliver("payment.captured", { payment: { entity: p } });
      return send(res, 200, p);
    }

    if (req.method === "POST" && path === "/__paySubscription") {
      const sub = subscriptions.get(String(body.subscriptionId));
      if (!sub) return send(res, 404, { error: "unknown subscription" });
      const payment = await charge(sub, "subscription.activated");
      const proof: SubscriptionProof = { razorpay_payment_id: payment.id, razorpay_subscription_id: sub.id, razorpay_signature: hmac(RAZORPAY_KEY_SECRET, `${payment.id}|${sub.id}`) };
      return send(res, 200, proof);
    }
    if (req.method === "POST" && path === "/__chargeSubscription") {
      const sub = subscriptions.get(String(body.subscriptionId));
      if (!sub) return send(res, 404, { error: "unknown subscription" });
      await charge(sub, "subscription.charged");
      return send(res, 200, sub);
    }
    if (req.method === "POST" && path === "/__payoutProcessed") {
      const p = payouts.get(String(body.payoutId));
      if (!p) return send(res, 404, { error: "unknown payout" });
      p.status = "processed";
      p.utr = `UTR${randomBytes(5).toString("hex").toUpperCase()}`;
      await deliverX("payout.processed", { payout: { entity: p } });
      return send(res, 200, p);
    }
    if (req.method === "GET" && path === "/__subscriptions") return send(res, 200, [...subscriptions.values()]);
    if (req.method === "GET" && path === "/__payouts") return send(res, 200, [...payouts.values()]);
    if (req.method === "GET" && path === "/__orders") return send(res, 200, [...orders.values()]);
    return notFound();
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function control<T>(base: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base}${path}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`fake razorpay ${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

export const fakeRazorpay = (base: string) => ({
  pay: (razorpayOrderId: string, capture = true) => control<PaymentProof>(base, "/__pay", { razorpayOrderId, capture }),
  decline: (razorpayOrderId: string) => control<FakePayment>(base, "/__fail", { razorpayOrderId }),
  capture: (paymentId: string) => control<FakePayment>(base, "/__capture", { paymentId }),
  orders: () => control<FakeOrder[]>(base, "/__orders"),
  paySubscription: (subscriptionId: string) => control<SubscriptionProof>(base, "/__paySubscription", { subscriptionId }),
  chargeSubscription: (subscriptionId: string) => control<FakeSubscription>(base, "/__chargeSubscription", { subscriptionId }),
  subscriptions: () => control<FakeSubscription[]>(base, "/__subscriptions"),
  payoutProcessed: (payoutId: string) => control<FakePayout>(base, "/__payoutProcessed", { payoutId }),
  payouts: () => control<FakePayout[]>(base, "/__payouts"),
});
