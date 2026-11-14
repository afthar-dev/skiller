import { headers } from "next/headers";

/** The per-request nonce src/proxy.ts made, for scripts a page writes itself. Reading it makes the page render per request, which a nonce needs anyway. */
export async function getNonce(): Promise<string | undefined> {
  return (await headers()).get("x-nonce") ?? undefined;
}
