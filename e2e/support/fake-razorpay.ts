import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

/** The secrets the e2e backend is started with; the fake signs with the same ones. */
export const RAZORPAY_KEY_ID = "rzp_test_e2e";
export const RAZORPAY_KEY_SECRET = "e2e-key-secret";
export const RAZORPAY_WEBHOOK_SECRET = "e2e-webhook-secret";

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
 * Refunds the backend creates are "processed" at once and the refund.processed webhook is delivered, as the real service does.
 */
export function startFakeRazorpay(port: number, apiUrl: string): Promise<Server> {
  const orders = new Map<string, FakeOrder>();
  const payments = new Map<string, FakePayment>();
  const refunds: FakeRefund[] = [];
  const refundsByKey = new Map<string, FakeRefund>();

  async function deliver(event: string, payload: Record<string, unknown>) {
    const body = JSON.stringify({ entity: "event", account_id: "acc_fake", event, contains: Object.keys(payload), payload, created_at: Math.floor(Date.now() / 1000) });
    try {
      await fetch(`${apiUrl}/v1/webhooks/razorpay`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-razorpay-signature": hmac(RAZORPAY_WEBHOOK_SECRET, body), "x-razorpay-event-id": `evt_${randomUUID().replace(/-/g, "").slice(0, 16)}` },
        body,
      });
    } catch (e) {
      console.error("[fake razorpay] webhook delivery failed", (e as Error).message);
    }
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
});
