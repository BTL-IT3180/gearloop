import { describe, expect, it } from "vitest";
import { resolveRouteAccess } from "./route-access";

const guarded = [
  "/admin", "/admin/users", "/admin/items", "/admin/audit-logs",
  "/disputes", "/disputes/12",
  "/api/admin/users", "/api/admin/claims/3/resolve",
];

describe("resolveRouteAccess", () => {
  it.each(guarded)("lets only ADMIN through %s", (path) => {
    expect(resolveRouteAccess(path, "ADMIN")).toBe("allow");
    expect(resolveRouteAccess(path, "OWNER")).toBe("forbidden");
    expect(resolveRouteAccess(path, "RENTER")).toBe("forbidden");
    expect(resolveRouteAccess(path, null)).toBe("unauthenticated");
  });

  it.each(["/", "/items", "/items/5", "/administrator", "/disputes-faq", "/api/items", "/forbidden"])(
    "does not guard %s",
    (path) => {
      expect(resolveRouteAccess(path, undefined)).toBe("allow");
      expect(resolveRouteAccess(path, "RENTER")).toBe("allow");
    },
  );
});
