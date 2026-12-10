import { createApp } from './app.js';
import { env, resolvedHost } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/connect.js';
import { logger } from './lib/logger.js';

async function main(): Promise<void> {
  await connectDatabase();

  const app = createApp();
  const server = app.listen(env.PORT, resolvedHost, () => {
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : env.PORT;
    logger.info(
      { port, host: resolvedHost, env: env.NODE_ENV, jwtAlg: env.JWT_ALGORITHM },
      'care-crm server listening',
    );
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 35_000;

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'shutting down');
    server.close(() => logger.info('http server closed'));
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.error({ err: error }, 'failed to start server');
  process.exit(1);
});
