import { randomUUID } from 'node:crypto';

export const newRequestId = (): string => randomUUID();

export const newIdempotencyKey = (): string => randomUUID();
