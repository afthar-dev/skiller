/**
 * Opens a signed document URL in a new tab; only if the browser really blocked the pop-up does it go there in this tab.
 *
 * `window.open(url, "_blank", "noopener")` cannot be used for the check: with the `noopener` feature it always returns null, even when the tab
 * opened, so the fallback would navigate this tab too. Opening without the feature and cutting the opener by hand keeps the same protection
 * and a result that means what it says (null: blocked).
 */
export function openDocument(url: string): void {
  const opened = window.open(url, "_blank");
  if (!opened) {
    window.location.assign(url);
    return;
  }
  try {
    opened.opener = null;
  } catch {
    // The new tab is already on another origin; it can no longer reach us through window.opener in any case.
  }
}
