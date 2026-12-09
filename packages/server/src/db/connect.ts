import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

export async function connectDatabase(): Promise<void> {
  mongoose.set('strictQuery', true);
  mongoose.set('sanitizeFilter', true);

  mongoose.connection.on('error', (error) => {
    logger.error({ err: error }, 'mongodb connection error');
  });
  mongoose.connection.on('disconnected', () => {
    logger.warn('mongodb disconnected');
  });

  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10_000,
    maxPoolSize: 20,
    autoIndex: env.NODE_ENV !== 'production',
  });

  logger.info({ db: mongoose.connection.name }, 'mongodb connected');
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}

export const isDatabaseReady = (): boolean => mongoose.connection.readyState === 1;
