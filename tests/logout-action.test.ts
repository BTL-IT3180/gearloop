import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn((path: string, type?: string) => {
    calls.push(`revalidatePath:${path}:${type ?? ""}`);
  }),
}));

vi.mock("next-auth", () => ({
  CredentialsSignin: class CredentialsSignin extends Error {},
}));

vi.mock("@/features/auth/auth", () => ({
  LockedAccountSignin: class LockedAccountSignin extends Error {},
  signIn: vi.fn(),
  // signOut() của Auth.js kết thúc bằng redirect() (ném lỗi NEXT_REDIRECT).
  revokeAndSignOut: vi.fn(async () => {
    calls.push("revokeAndSignOut");
    throw new Error("NEXT_REDIRECT");
  }),
}));

import { logoutAction } from "@/features/auth/actions";

describe("logoutAction", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("invalidates the whole layout tree before sign-out redirects", async () => {
    await expect(logoutAction()).rejects.toThrow("NEXT_REDIRECT");

    // Nếu revalidatePath chạy sau (hoặc không chạy), bản production giữ Navbar
    // của phiên cũ sau khi redirect về "/" (lỗi phát hiện ở job e2e-release #305).
    expect(calls).toEqual(["revalidatePath:/:layout", "revokeAndSignOut"]);
  });
});
