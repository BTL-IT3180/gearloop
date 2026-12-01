import { fork } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { requireTestDatabaseUrl } from "../tests/helpers/test-database";

async function signInAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("mai@gearloop.local");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("demo123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL("/", { timeout: 20_000 });
}

test("an expired session loses access and signing in again restores it", async ({ browser }) => {
  test.setTimeout(150_000);
  requireTestDatabaseUrl();

  const server = fork(resolve("e2e/support/session-expiry-server.mjs"), {
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const exited = once(server, "exit");
  let context: BrowserContext | undefined;

  try {
    const baseURL = await Promise.race([
      once(server, "message", { signal: AbortSignal.timeout(90_000) }).then(([url]) => url),
      exited.then(([code]) => { throw new Error(`Expiry test server exited (${code})`); }),
    ]);
    if (typeof baseURL !== "string") throw new Error("Expiry test server did not provide its URL");
    context = await browser.newContext({ baseURL });
    const page = await context.newPage();

    await page.goto("/");
    await signInAsOwner(page);
    expect((await page.request.get("/api/items")).status()).toBe(200);

    const advanced = once(server, "message", { signal: AbortSignal.timeout(5_000) });
    server.send("expire-session");
    expect(await advanced).toEqual(["clock-advanced"]);
    expect((await context.cookies()).some(({ name }) => name === "authjs.session-token")).toBe(true);

    const denied = await page.request.post("/api/items", { data: {} });
    expect(denied.status()).toBe(401);
    expect(await denied.json()).toMatchObject({
      code: "ERR-SYS-003",
      error: expect.stringContaining("đăng nhập lại"),
    });

    await page.goto("/items/new");
    await expect(page).toHaveURL("/login");
    await signInAsOwner(page);
    expect((await page.request.get("/api/items")).status()).toBe(200);
  } finally {
    try {
      await context?.close();
    } finally {
      server.kill();
      await exited;
    }
  }
});
