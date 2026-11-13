import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./message-seller", () => ({ MessageSeller: () => null }));
vi.mock("./package-tabs", () => ({ PackageTabs: () => null }));
vi.mock("./gallery", () => ({ Gallery: () => null }));

import { GigDetail } from "./gig-detail";
import { gig, pkg } from "@/test/gig-support";

describe("GigDetail", () => {
  it("'Starting at' is the lowest package price, not the Basic one (as on the card)", () => {
    render(<GigDetail gig={gig({ packages: [pkg("BASIC", { pricePaise: "200000" }), pkg("STANDARD", { pricePaise: "100000" }), pkg("PREMIUM", { pricePaise: "300000" })] })} />);
    expect(screen.getByText(/Starting at/)).toHaveTextContent("₹1,000");
    expect(screen.queryByText("₹2,000")).not.toBeInTheDocument();
  });
});
