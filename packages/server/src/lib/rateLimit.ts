import mongoose from 'mongoose';
import type { RequestHandler } from 'express';
import { resolvedRateLimitStore } from '../config/env.js';
import { isDatabaseReady } from '../db/connect.js';
import { RateLimitBucket } from '../models/rateLimitBucket.js';
import { AppError } from './errors.js';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window rate limiter supporting in-memory storage (dev/test) and
 * MongoDB TTL-backed shared storage (multi-instance production).
 */
export class FixedWindowLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly namespace = 'default',
  ) {}

  private scopedKey(key: string): string {
    return `${this.namespace}:${key}`;
  }

  /** Returns true when the caller is still inside the limit. */
  async consume(key: string): Promise<boolean> {
    if (resolvedRateLimitStore === 'mongo' && isDatabaseReady()) {
      return this.consumeMongo(this.scopedKey(key));
    }
    return this.consumeMemory(this.scopedKey(key));
  }

  async reset(key: string): Promise<void> {
    const fullKey = this.scopedKey(key);
    this.buckets.delete(fullKey);
    if (resolvedRateLimitStore === 'mongo' && isDatabaseReady()) {
      await RateLimitBucket.deleteOne({ key: fullKey });
    }
  }

  private consumeMemory(fullKey: string): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(fullKey);

    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(fullKey, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (bucket.count >= this.limit) return false;
    bucket.count += 1;
    return true;
  }

  private async consumeMongo(fullKey: string): Promise<boolean> {
    const now = new Date();
    const nextReset = new Date(now.getTime() + this.windowMs);

    // Reset expired bucket or increment active bucket atomically.
    const existing = await RateLimitBucket.findOneAndUpdate(
      { key: fullKey, resetAt: mongoose.trusted({ $lte: now }) },
      { $set: { count: 1, resetAt: nextReset } },
      { new: true },
    ).lean();
    if (existing) return true;

    const updated = await RateLimitBucket.findOneAndUpdate(
      { key: fullKey },
      {
        $inc: { count: 1 },
        $setOnInsert: { resetAt: nextReset },
      },
      { upsert: true, new: true },
    ).lean();

    return (updated?.count ?? 1) <= this.limit;
  }
}

export const loginLimiter = new FixedWindowLimiter(10, 5 * 60 * 1000, 'login');
export const apiLimiter = new FixedWindowLimiter(240, 60 * 1000, 'api');
export const webhookLimiter = new FixedWindowLimiter(600, 60 * 1000, 'webhook');

export function rateLimitMiddleware(
  limiter: FixedWindowLimiter,
  keyFn: (req: Parameters<RequestHandler>[0]) => string,
  message = 'Too many requests. Try again shortly.',
): RequestHandler {
  return async (req, _res, next) => {
    try {
      const allowed = await limiter.consume(keyFn(req));
      if (!allowed) {
        next(new AppError(429, 'RATE_LIMITED', message));
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
