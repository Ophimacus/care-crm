import type { AuthContext } from '../contracts/auth.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Correlation id for logs and the audit trail. */
      requestId: string;
      /** Set by the authenticate middleware. Never read from the body. */
      auth?: AuthContext;
      /** Output of the Zod boundary guard. Handlers read only from here. */
      validated: { body?: unknown; query?: unknown; params?: unknown };
      /** Raw bytes, kept for HMAC verification of webhooks. */
      rawBody?: Buffer;
    }
  }
}

export {};
