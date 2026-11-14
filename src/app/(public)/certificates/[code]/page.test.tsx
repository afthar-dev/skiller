import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const publicFetch = vi.fn();
vi.mock("@/lib/api/server", () => ({ publicFetch: (...a: unknown[]) => publicFetch(...a), visitorIp: async () => "203.0.113.9" }));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

import CertificatePage, { generateMetadata } from "./page";

const certificate = {
  code: "ABCD2345",
  learnerName: "Ada <b>Lovelace</b>",
  courseTitle: "Intro to Design",
  issuer: "Skiller Academy",
  issuedAt: "2026-11-01T10:00:00.000Z",
  status: "VALID",
};
const props = (code = "ABCD2345") => ({ params: Promise.resolve({ code }) });

beforeEach(() => {
  publicFetch.mockReset();
  notFound.mockClear();
});

describe("certificate verify page", () => {
  it("shows the learner, course, issuer and date of a valid certificate", async () => {
    publicFetch.mockResolvedValue(certificate);
    render(await CertificatePage(props()));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/valid/i);
    expect(screen.getByText("Ada <b>Lovelace</b>")).toBeInTheDocument();
    expect(screen.getByText("Intro to Design")).toBeInTheDocument();
    expect(screen.getByText("Skiller Academy")).toBeInTheDocument();
    expect(screen.getByText("1 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("ABCD2345")).toBeInTheDocument();
    expect(document.querySelector("b")).toBeNull();
    expect(screen.queryByText("Revoked")).not.toBeInTheDocument();
  });

  it("asks the API for the certificate by its code, cached with a tag", async () => {
    publicFetch.mockResolvedValue(certificate);
    await CertificatePage(props("ABCD2345"));
    expect(publicFetch).toHaveBeenCalledWith("/v1/certificates/ABCD2345", expect.objectContaining({ tags: ["certificate:ABCD2345"] }));
  });

  it("is never cached, so a certificate revoked by a refund stops verifying at once, and names the visitor for the API's per-IP limit", async () => {
    publicFetch.mockResolvedValue(certificate);
    await CertificatePage(props("ABCD2345"));
    expect(publicFetch).toHaveBeenCalledWith("/v1/certificates/ABCD2345", expect.objectContaining({ revalidate: 0, clientIp: "203.0.113.9" }));
  });

  it("says Revoked for a revoked certificate", async () => {
    publicFetch.mockResolvedValue({ ...certificate, status: "REVOKED" });
    render(await CertificatePage(props()));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Revoked");
    expect(screen.getByText(/no longer valid/i)).toBeInTheDocument();
  });

  it("is a real 404 for an unknown code", async () => {
    publicFetch.mockResolvedValue(null);
    await expect(CertificatePage(props("NOPE"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });

  it("escapes a code from the address before it reaches the API", async () => {
    publicFetch.mockResolvedValue(null);
    await expect(CertificatePage(props("../x?y"))).rejects.toThrow();
    expect(publicFetch.mock.calls[0][0]).toBe("/v1/certificates/..%2Fx%3Fy");
  });

  it("is indexable when valid and noindex when revoked or unknown", async () => {
    publicFetch.mockResolvedValue(certificate);
    expect((await generateMetadata(props())).robots).toBeUndefined();
    expect((await generateMetadata(props())).title).toContain("Intro to Design");

    publicFetch.mockResolvedValue({ ...certificate, status: "REVOKED" });
    expect((await generateMetadata(props())).robots).toMatchObject({ index: false });

    publicFetch.mockResolvedValue(null);
    expect((await generateMetadata(props("NOPE"))).robots).toMatchObject({ index: false });
  });
});
