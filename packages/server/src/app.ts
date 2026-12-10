import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestContext } from './middleware/requestContext.js';
import { healthRouter } from './routes/health.js';
import { apiRouter } from './routes/index.js';
import { wellKnownRouter } from './routes/wellKnown.js';

const WEB_DIST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/dist');

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const allowedOrigins = env.WEB_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins.length <= 1 ? (allowedOrigins[0] ?? false) : allowedOrigins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['content-type', 'authorization', 'x-request-id', 'x-webhook-signature'],
      maxAge: 600,
    }),
  );

  app.use(requestContext);
  app.use(
    pinoHttp({
      logger,
      customProps: (req) => ({
        requestId: (req as unknown as { requestId?: string }).requestId,
      }),
    }),
  );

  // Raw bytes are kept for HMAC verification of inbound webhooks.
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buffer) => {
        (req as unknown as { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
      },
    }),
  );
  // RFC 6749 OAuth 2.0 token endpoint uses application/x-www-form-urlencoded.
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));

  app.use(healthRouter);
  app.use(wellKnownRouter);
  app.use('/api/v1', apiRouter);

  if (env.SERVE_WEB && existsSync(WEB_DIST_DIR)) {
    app.use(express.static(WEB_DIST_DIR));
    app.get(/^\/(?!api\/|healthz$|readyz$|\.well-known\/).*/, (_req, res) => {
      res.sendFile(path.join(WEB_DIST_DIR, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
