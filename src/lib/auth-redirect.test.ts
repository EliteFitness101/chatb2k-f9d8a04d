import { describe, expect, it } from "vitest";
import { getSafePostAuthRedirect } from "./auth-redirect";

describe("getSafePostAuthRedirect", () => {
  it("preserves the No Cappn destination and query", () => {
    expect(getSafePostAuthRedirect("/agency/no-cappn?tab=campaigns")).toBe("/agency/no-cappn?tab=campaigns");
  });

  it("falls back when the login page is supplied as its own destination", () => {
    expect(getSafePostAuthRedirect("/login")).toBe("/dashboard");
  });

  it("rejects external and protocol-relative redirects", () => {
    expect(getSafePostAuthRedirect("https://evil.example")).toBe("/dashboard");
    expect(getSafePostAuthRedirect("//evil.example")).toBe("/dashboard");
  });

  it("rejects malformed paths and defaults missing values", () => {
    expect(getSafePostAuthRedirect(undefined)).toBe("/dashboard");
    expect(getSafePostAuthRedirect("agency/no-cappn")).toBe("/dashboard");
  });
});
