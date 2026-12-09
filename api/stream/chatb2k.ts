import type { IncomingMessage, ServerResponse } from "node:http";
import { handleSanctuaryStream } from "../../src/lib/server/sanctuary-api.js";

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  return handleSanctuaryStream(req as IncomingMessage & { body?: unknown }, res);
}
