interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Small in-process limiter for the login route. In a multi-instance deployment
 * swap this for a shared store (Redis) so the limit is global.
 */
export class FixedWindowLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Returns true when the caller is still inside the limit. */
  consume(key: string): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (bucket.count >= this.limit) return false;
    bucket.count += 1;
    return true;
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

export const loginLimiter = new FixedWindowLimiter(10, 5 * 60 * 1000);
