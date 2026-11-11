import MarkdownIt from "markdown-it";

const md = new MarkdownIt({ html: false, linkify: false, breaks: false });
// The backend's link rule: a url with a scheme must be http(s), mailto or tel. Relative links pass.
md.validateLink = (url) => !/^([a-z][a-z0-9+.-]*):/i.test(url) || /^(https?|mailto|tel):/i.test(url);

// A link the rule above would refuse is shown as its label only, so nothing like "javascript:" survives in the output. The destination is
// skipped up to its matching closing parenthesis, so "javascript:alert(1)" leaves no ")" behind.
const UNSAFE_LINK_HEAD = /^\[([^\]]*)\]\(\s*<?([a-z][a-z0-9+.-]*):/i;
md.inline.ruler.before("link", "unsafe_link", (state, silent) => {
  if (state.src.charCodeAt(state.pos) !== 0x5b) return false;
  const rest = state.src.slice(state.pos);
  const m = UNSAFE_LINK_HEAD.exec(rest);
  if (!m || md.validateLink(m[2] + ":")) return false;
  let depth = 1;
  let end = -1;
  for (let i = m[0].length; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === "\\") i++;
    else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) {
      end = i + 1;
      break;
    }
  }
  if (end === -1) return false;
  if (!silent) {
    state.pushPending();
    state.md.inline.parse(m[1], state.md, state.env, state.tokens);
  }
  state.pos += end;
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
