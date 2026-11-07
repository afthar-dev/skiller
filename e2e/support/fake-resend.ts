import { createServer, type Server } from "node:http";

export type SentMail = { id: string; to: string; subject: string; text: string; html: string; at: number };

/**
 * A stand-in for the Resend API. The backend posts mail to `POST /emails`; tests read it back from
 * `GET /__mail?to=<address>` (newest last). It lives in the Playwright main process, so workers reach it over HTTP.
 */
export function startFakeResend(port: number): Promise<Server> {
  const mails: SentMail[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method === "POST" && url.pathname === "/emails") {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { to: string[] | string; subject?: string; text?: string; html?: string };
          const to = (Array.isArray(body.to) ? body.to[0] : body.to).toLowerCase();
          const id = `fake-${mails.length + 1}`;
          mails.push({ id, to, subject: body.subject ?? "", text: body.text ?? "", html: body.html ?? "", at: Date.now() });
          res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id }));
        } catch {
          res.writeHead(422, { "content-type": "application/json" }).end(JSON.stringify({ message: "bad body" }));
        }
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/__mail") {
      const to = url.searchParams.get("to")?.toLowerCase();
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(to ? mails.filter((m) => m.to === to) : mails));
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}
