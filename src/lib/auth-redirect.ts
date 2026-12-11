/**
 * Accept only same-origin app paths as post-auth destinations.
 * Prevent open redirects and avoid sending an authenticated user back to /login.
 */
export function getSafePostAuthRedirect(value?: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/dashboard";
  }

  try {
    const target = new URL(value, "https://chatb2k.resofit.fit");
    if (target.origin !== "https://chatb2k.resofit.fit" || target.pathname === "/login") {
      return "/dashboard";
    }
    return target.pathname + target.search + target.hash;
  } catch {
    return "/dashboard";
  }
}
