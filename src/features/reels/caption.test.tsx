import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Caption, PlainText } from "./caption";

describe("Caption", () => {
  it("links hashtags to their page, lower-cased and encoded, and leaves mentions as plain text", () => {
    render(<Caption text={"Learn #React and #Design_Tips with @ada today"} />);
    expect(screen.getByRole("link", { name: "#React" })).toHaveAttribute("href", "/hashtags/react");
    expect(screen.getByRole("link", { name: "#Design_Tips" })).toHaveAttribute("href", "/hashtags/design_tips");
    expect(screen.queryByRole("link", { name: /@ada/ })).not.toBeInTheDocument();
    expect(screen.getByText(/with @ada today/)).toBeInTheDocument();
  });

  it("links tags in other scripts and ignores a # glued to a word", () => {
    render(<Caption text={"नमस्ते #हिंदी and email a#b and ##double"} />);
    expect(screen.getByRole("link", { name: "#हिंदी" })).toHaveAttribute("href", `/hashtags/${encodeURIComponent("हिंदी")}`);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("keeps line breaks and never turns text into HTML", () => {
    const { container } = render(<Caption text={'line one\n<b>bold</b> <img src=x onerror="alert(1)">\nline #three'} />);
    const p = container.querySelector("p")!;
    expect(p).toHaveClass("whitespace-pre-line");
    expect(p.textContent).toContain("line one\n<b>bold</b> <img src=x onerror=\"alert(1)\">\nline ");
    expect(container.querySelector("b, img")).toBeNull();
  });
});

describe("PlainText", () => {
  it("shows text exactly as written with its line breaks", () => {
    const { container } = render(<PlainText text={"a <script>x</script>\n#notalink"} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector("p")).toHaveClass("whitespace-pre-line");
    expect(container.textContent).toBe("a <script>x</script>\n#notalink");
  });
});
