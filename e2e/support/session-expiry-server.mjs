import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import next from "next";

if (!process.send) throw new Error("Start this server through the session-expiry test");

const loopback = "127.0.0.1";
const server = createServer();
server.listen(0, loopback);
await once(server, "listening");

const { port } = server.address();
const baseURL = `http://${loopback}:${port}`;
process.env.AUTH_URL = baseURL;
process.env.AUTH_TRUST_HOST = "true";
process.env.AUTH_SECRET = randomUUID() + randomUUID();

const app = next({
  dev: true,
  hostname: loopback,
  port,
  conf: { distDir: ".next/session-expiry" },
  quiet: true,
});
await app.prepare();
server.on("request", app.getRequestHandler());

const SystemDate = Date;
let offset = 0;
const now = () => Math.floor(performance.timeOrigin + performance.now()) + offset;

// Keep the browser on real time so the server receives the original cookie.
globalThis.Date = new Proxy(SystemDate, {
  apply: () => new SystemDate(now()).toString(),
  construct(target, args, newTarget) {
    return Reflect.construct(target, args.length ? args : [now()], newTarget);
  },
  get(target, key, receiver) {
    return key === "now" ? now : Reflect.get(target, key, receiver);
  },
});

process.on("message", (message) => {
  if (message !== "expire-session") return;
  // Advance beyond the eight-hour TTL and Auth.js clock tolerance.
  offset = (8 * 60 + 1) * 60 * 1000;
  process.send("clock-advanced");
});

process.on("disconnect", () => server.close(() => process.exit(0)));
process.send(baseURL);
