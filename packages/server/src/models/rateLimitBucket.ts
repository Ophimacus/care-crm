import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Shared rate-limit window stored in MongoDB when RATE_LIMIT_STORE=mongo.
 * The TTL index removes expired buckets automatically.
 */
const rateLimitBucketSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, required: true, default: 1 },
    resetAt: { type: Date, required: true },
  },
  { timestamps: false },
);

rateLimitBucketSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

export type RateLimitBucketDoc = InferSchemaType<typeof rateLimitBucketSchema>;
export const RateLimitBucket = model('RateLimitBucket', rateLimitBucketSchema);
