import type { IncomingMessage, ServerResponse } from "node:http";
import { handleSanctuaryMessages } from "../../../src/lib/server/sanctuary-api.js";

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  return handleSanctuaryMessages(req as IncomingMessage & { body?: unknown }, res);
}
