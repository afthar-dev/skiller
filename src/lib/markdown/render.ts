import MarkdownIt from "markdown-it";

const md = new MarkdownIt({ html: false, linkify: false, breaks: false });
// The backend's link rule: a url with a scheme must be http(s), mailto or tel. Relative links pass.
md.validateLink = (url) => !/^([a-z][a-z0-9+.-]*):/i.test(url) || /^(https?|mailto|tel):/i.test(url);

// A link the rule above would refuse is shown as its label only, so nothing like "javascript:" survives in the output.
const UNSAFE_LINK = /^\[([^\]]*)\]\(\s*<?([a-z][a-z0-9+.-]*):[^)]*\)/i;
md.inline.ruler.before("link", "unsafe_link", (state, silent) => {
  if (state.src.charCodeAt(state.pos) !== 0x5b) return false;
  const m = UNSAFE_LINK.exec(state.src.slice(state.pos));
  if (!m || md.validateLink(m[2] + ":")) return false;
  if (!silent) state.push("text", "", 0).content = m[1];
  state.pos += m[0].length;
  return true;
});

const defaultLinkOpen = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const href = String(token.attrGet("href") ?? "");
  if (/^https?:/i.test(href)) {
    token.attrSet("target", "_blank");
    token.attrSet("rel", "noopener noreferrer nofollow");
  }
  return defaultLinkOpen(tokens, idx, options, env, self);
};

/** Markdown to safe HTML: no raw html, no auto-linking, only http(s)/mailto/tel/relative links. */
export function renderMarkdown(src: string): string {
  return md.render(src);
}
