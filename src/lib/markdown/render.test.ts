import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./render";

describe("renderMarkdown", () => {
  it("renders basic markdown", () => {
    const html = renderMarkdown("# Hi\n\n**bold** and *em*\n\n- a\n- b");
    expect(html).toContain("<h1>Hi</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<li>a</li>");
  });
  it("moves headings down so an author's # is never a second h1", () => {
    expect(renderMarkdown("# One\n\n## Two", { headingStart: 2 })).toBe("<h2>One</h2>\n<h3>Two</h3>\n");
    expect(renderMarkdown("# One", { headingStart: 3 })).toBe("<h3>One</h3>\n");
    expect(renderMarkdown("###### Six", { headingStart: 3 })).toBe("<h6>Six</h6>\n");
  });
  it("drops javascript: and other unsafe schemes", () => {
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("javascript:");
    expect(renderMarkdown("[x](data:text/html;base64,AAAA)")).not.toContain("data:");
    expect(renderMarkdown("[x](vbscript:evil)")).not.toContain("vbscript:");
  });
  it("never lets raw html through", () => {
    const html = renderMarkdown("<img src=x onerror=alert(1)>\n\n<script>alert(1)</script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
  });
  it("keeps safe links and opens external ones in a new tab without leaking the opener", () => {
    const html = renderMarkdown("[ok](https://a.example)");
    expect(html).toContain('href="https://a.example"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
  });
  it("keeps relative links in the same tab and allows mailto and tel", () => {
    expect(renderMarkdown("[a](/courses/x)")).not.toContain("target=");
    expect(renderMarkdown("[m](mailto:a@b.example)")).toContain('href="mailto:a@b.example"');
    expect(renderMarkdown("[t](tel:+911234567890)")).toContain('href="tel:+911234567890"');
  });
  it("does not turn bare urls into links", () => {
    expect(renderMarkdown("see https://a.example now")).not.toContain("<a ");
  });
  it("renders a rejected link as its label alone, with nothing left over and no anchor", () => {
    expect(renderMarkdown("[x](javascript:alert(1))")).toBe("<p>x</p>\n");
    expect(renderMarkdown("see [bad link](javascript:alert(1)) now")).toBe("<p>see bad link now</p>\n");
    expect(renderMarkdown("[a](data:text/html,(x)(y)) and [b](vbscript:evil)")).toBe("<p>a and b</p>\n");
    expect(renderMarkdown("[**bold** label](javascript:void(0))")).not.toContain("<a");
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain(")");
  });
});
