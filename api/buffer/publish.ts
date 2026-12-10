function json(res: any, status: number, body: unknown) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

// Publishing is now gated by the identity-bound No Cappn approval ledger.
// This legacy caller-supplied payload endpoint must never schedule posts.
export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return json(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
  return json(res, 410, {
    ok: false,
    error: "LEGACY_PUBLISH_ENDPOINT_RETIRED",
    handoff_endpoint: "/api/no-cappn/publish-handoff",
  });
}
