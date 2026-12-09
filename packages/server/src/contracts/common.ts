import { z } from 'zod';

/** 24-char hex Mongo ObjectId, validated before it ever reaches Mongoose. */
export const ObjectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a 24-character hex id');

/**
 * ISO-8601 timestamp with an explicit offset. Normalised to a UTC Date here so
 * no downstream layer has to think about timezones.
 */
export const IsoDateTimeSchema = z
  .string()
  .datetime({ offset: true, message: 'Must be an ISO-8601 timestamp with a timezone offset' })
  .transform((value) => new Date(value));

export const PaginationSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export const SearchSchema = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export const IdParamSchema = z.object({ id: ObjectIdSchema }).strict();

export type Pagination = z.infer<typeof PaginationSchema>;
export type IdParam = z.infer<typeof IdParamSchema>;

export const paginationMeta = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});

export const toSkip = (page: number, limit: number): number => (page - 1) * limit;
