import type { Types } from 'mongoose';

/** A lean document: schema fields plus the Mongo id and timestamps. */
export type Doc<T> = T & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };

/** Same, for collections that only carry createdAt (append-only logs). */
export type CreatedDoc<T> = T & { _id: Types.ObjectId; createdAt: Date };
