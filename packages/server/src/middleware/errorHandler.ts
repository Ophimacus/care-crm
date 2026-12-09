import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { isProduction } from '../config/env.js';
import { AppError, isDuplicateKeyError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found.', requestId: req.requestId },
  });
};

interface ErrorBody {
  code: string;
  message: string;
  details?: unknown;
  requestId: string;
}

/**
 * Single exit point for failures. The client gets a stable code and a safe
 * message; the stack trace and any PHI stay in the server log.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = req.requestId ?? 'unknown';
  let status = 500;
  let body: ErrorBody = {
    code: 'INTERNAL',
    message: 'An unexpected error occurred.',
    requestId,
  };

  if (err instanceof AppError) {
    status = err.status;
    body = { code: err.code, message: err.message, details: err.details, requestId };
  } else if (err instanceof ZodError) {
    status = 400;
    body = {
      code: 'VALIDATION_FAILED',
      message: 'Request payload failed validation.',
      details: err.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
        code: issue.code,
      })),
      requestId,
    };
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    body = {
      code: 'VALIDATION_FAILED',
      message: 'Data failed model validation.',
      details: Object.keys(err.errors),
      requestId,
    };
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    body = {
      code: 'VALIDATION_FAILED',
      message: `Invalid value for "${err.path}".`,
      requestId,
    };
  } else if (isDuplicateKeyError(err)) {
    status = 409;
    body = {
      code: 'CONFLICT',
      message: 'A record with this unique value already exists.',
      requestId,
    };
  } else if (
    typeof err === 'object' &&
    err !== null &&
    (err as { type?: string }).type === 'entity.parse.failed'
  ) {
    status = 400;
    body = { code: 'VALIDATION_FAILED', message: 'Body is not valid JSON.', requestId };
  }

  const logPayload = { requestId, status, path: req.originalUrl, method: req.method };
  if (status >= 500) {
    logger.error({ ...logPayload, err }, 'request failed');
  } else {
    logger.warn(logPayload, 'request rejected');
  }

  if (isProduction && status >= 500) {
    body = { code: 'INTERNAL', message: 'An unexpected error occurred.', requestId };
  }

  res.status(status).json({ error: body });
};
