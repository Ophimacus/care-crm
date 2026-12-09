import type { RequestHandler } from 'express';
import { newRequestId } from '../lib/ids.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

/** Gives every request a correlation id and an empty validation bucket. */
export const requestContext: RequestHandler = (req, res, next) => {
  const incoming = req.header('x-request-id');
  req.requestId = incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : newRequestId();
  req.validated = {};
  res.setHeader('x-request-id', req.requestId);
  next();
};
