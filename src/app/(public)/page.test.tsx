import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LandingPage from "./page";

describe("landing page", () => {
  it("writes Organization JSON-LD with name, url and logo", () => {
    const { container } = render(<LandingPage />);
    const ld = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(ld).toMatchObject({ "@context": "https://schema.org", "@type": "Organization", name: "Skiller", url: "http://site.test/", logo: "http://site.test/logo.svg" });
    expect(ld.description).toBeTruthy();
  });
});
