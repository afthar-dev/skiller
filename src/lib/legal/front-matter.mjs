// The one reader of a legal file's front matter. Used by the app (parse.ts) and by the production build gate (scripts/check-legal-final.mjs),
// so the build can never pass a file the running site would refuse. Plain JS with no imports: node runs it as is.

/**
 * @param {string} file name used in error messages, e.g. "terms.md"
 * @param {string} raw the file's text
 * @returns {{ title: string, updated: string, status: "draft" | "final", body: string }}
 */
export function parseFrontMatter(file, raw) {
  // A UTF-8 byte order mark (Windows editors add one) would hide the opening `---`.
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`content/legal/${file} has no front matter`);
  /** @type {Record<string, string>} */
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  const { title, updated, status } = meta;
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(updated ?? "") || (status !== "draft" && status !== "final")) {
    throw new Error(`content/legal/${file} needs title, updated (YYYY-MM-DD) and status (draft or final) in its front matter`);
  }
  return { title, updated, status, body: match[2].trim() };
}
