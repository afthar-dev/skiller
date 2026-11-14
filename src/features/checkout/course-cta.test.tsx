import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = { status: "signedIn", me: { profile: { displayName: "Ada" }, user: { email: "ada@example.com" } } };
let current: typeof session | { status: "signedOut" | "loading"; me: null; error?: unknown; retry?: () => Promise<void> } = session;
vi.mock("@/features/auth", () => ({ useSession: () => current }));

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/courses/intro" }));

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, newIdempotencyKey: () => "key-1", api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) } };
});
const openRazorpay = vi.fn();
vi.mock("@/lib/razorpay/open", () => ({ openRazorpay: (...a: unknown[]) => openRazorpay(...a) }));

import { CourseCta } from "./course-cta";

const paid = { id: "course-1", slug: "intro", title: "Intro to Design", pricePaise: "49950" };
const free = { ...paid, pricePaise: "0" };

const notEnrolled = { error: { error: { code: "COURSE_NOT_ENROLLED", message: "m", details: null }, requestId: "r" }, response: { status: 403 } };
const enrolled = (access = "ENROLLED") => ({ data: { course: { slug: "intro" }, access, sections: [] }, response: { status: 200 } });
const refusal = (status: number, code: string) => ({ error: { error: { code, message: "raw", details: null }, requestId: "r" }, response: { status } });

function renderCta(course = paid) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CourseCta course={course} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  current = session;
  get.mockReset();
  post.mockReset();
  push.mockReset();
  openRazorpay.mockReset();
  get.mockResolvedValue(notEnrolled);
});

describe("CourseCta", () => {
  it("never sits on Loading when restoring the session failed: it says so and offers Try again", async () => {
    // The refresh kept answering 409 REFRESH_RACE (or the network dropped): the provider stays "loading" and holds the error.
    const retry = vi.fn().mockResolvedValue(undefined);
    current = { status: "loading", me: null, error: new Error("network down"), retry };
    renderCta(free);
    expect(screen.queryByRole("button", { name: "Loading" })).not.toBeInTheDocument();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("asks a signed-out visitor to sign in and comes back to the course", async () => {
    current = { status: "signedOut", me: null };
    renderCta();
    const link = screen.getByRole("link", { name: "Sign in to buy" });
    expect(link).toHaveAttribute("href", "/sign-in?next=%2Fcourses%2Fintro");
    expect(get).not.toHaveBeenCalled();
    expect(screen.getByText("₹499.50")).toBeInTheDocument();
  });

  it("offers Continue learning to an enrolled learner", async () => {
    get.mockResolvedValue(enrolled());
    renderCta();
    const link = await screen.findByRole("link", { name: "Continue learning" });
    expect(link).toHaveAttribute("href", "/learn/intro");
    expect(get).toHaveBeenCalledWith("/v1/learn/courses/{slug}", { params: { path: { slug: "intro" } } });
  });

  it("enrols in a free course with one tap and goes to the success page", async () => {
    post.mockResolvedValue({ data: { id: "e1" }, response: { status: 201 } });
    renderCta(free);
    await userEvent.click(await screen.findByRole("button", { name: "Enrol free" }));
    expect(post).toHaveBeenCalledWith("/v1/courses/{slug}/enrol", { params: { path: { slug: "intro" } } });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/checkout/success?course=intro"));
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("says why a free enrolment failed", async () => {
    post.mockResolvedValue(refusal(409, "COURSE_OWN"));
    renderCta(free);
    await userEvent.click(await screen.findByRole("button", { name: "Enrol free" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You author this course.");
    expect(push).not.toHaveBeenCalled();
  });

  it("opens the checkout sheet for a paid course, with the price and a coupon field", async () => {
    renderCta();
    await userEvent.click(await screen.findByRole("button", { name: "Buy course" }));
    const dialog = await screen.findByRole("dialog", { name: /checkout/i });
    expect(dialog).toHaveTextContent("Intro to Design");
    expect(dialog).toHaveTextContent("₹499.50");
    expect(screen.getByLabelText(/coupon/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay ₹499.50" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/legal/terms");
    expect(within(dialog).getByRole("link", { name: "Refund Policy" })).toHaveAttribute("href", "/legal/refunds");
  });

  it("shows the coupon error from the API and keeps the sheet open", async () => {
    post.mockResolvedValue(refusal(422, "COUPON_EXPIRED"));
    renderCta();
    await userEvent.click(await screen.findByRole("button", { name: "Buy course" }));
    await userEvent.type(await screen.findByLabelText(/coupon/i), "OLD10");
    await userEvent.click(screen.getByRole("button", { name: "Pay" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This coupon has expired.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/v1/checkout", {
      body: { itemType: "COURSE", itemId: "course-1", couponCode: "OLD10" },
      headers: { "Idempotency-Key": "key-1" },
    });
    expect(openRazorpay).not.toHaveBeenCalled();
  });

  it("pays, and sends the learner to the success page with the order", async () => {
    post.mockImplementation(async (path: string) =>
      path === "/v1/checkout"
        ? { data: { orderId: "o1", razorpayOrderId: "order_R1", amountPaise: "49950", currency: "INR", keyId: "k" }, response: { status: 201 } }
        : { data: { orderId: "o1", status: "PAID" }, response: { status: 200 } },
    );
    openRazorpay.mockResolvedValue({ razorpay_payment_id: "p", razorpay_order_id: "order_R1", razorpay_signature: "s" });
    renderCta();
    await userEvent.click(await screen.findByRole("button", { name: "Buy course" }));
    await userEvent.click(await screen.findByRole("button", { name: "Pay ₹499.50" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/checkout/success?course=intro&order=o1"));
  });

  it("hides the sheet while the Razorpay window is open and brings it back when the window is closed", async () => {
    post.mockResolvedValue({ data: { orderId: "o1", razorpayOrderId: "order_R1", amountPaise: "44955", currency: "INR", keyId: "k" }, response: { status: 201 } });
    let close!: (v: "dismissed") => void;
    openRazorpay.mockImplementation(() => new Promise((r) => (close = r)));
    renderCta();
    await userEvent.click(await screen.findByRole("button", { name: "Buy course" }));
    await userEvent.click(await screen.findByRole("button", { name: "Pay ₹499.50" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    close("dismissed");
    const dialog = await screen.findByRole("dialog");
    // The total is the API's number for this order.
    expect(dialog).toHaveTextContent("₹449.55");
  });
});
