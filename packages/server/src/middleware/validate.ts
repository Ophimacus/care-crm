import type { Request, RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError } from '../lib/errors.js';

export interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

interface Issue {
  path: string;
  message: string;
  code: string;
}

/**
 * Pattern 1: the boundary guard.
 *
 * Every route declares its Zod schemas here. Nothing reaches Mongoose, a service
 * or the integration layer until the payload has passed `safeParse`. Invalid
 * input returns 400 with field-level issues and never touches the database.
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    const issues: Issue[] = [];
    req.validated = req.validated ?? {};

    for (const key of ['params', 'query', 'body'] as const) {
      const schema = schemas[key];
      if (!schema) continue;

      const result = schema.safeParse(req[key]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            path: [key, ...issue.path.map(String)].join('.'),
            message: issue.message,
            code: issue.code,
          });
        }
        continue;
      }
      req.validated[key] = result.data;
    }

    if (issues.length > 0) {
      next(new AppError(400, 'VALIDATION_FAILED', 'Request payload failed validation.', issues));
      return;
    }
    next();
  };
}

/** Typed access to validated input. The cast is safe: validate() ran first. */
export const validatedBody = <T>(req: Request): T => req.validated.body as T;
export const validatedQuery = <T>(req: Request): T => req.validated.query as T;
export const validatedParams = <T>(req: Request): T => req.validated.params as T;
