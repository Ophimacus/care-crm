import type { CanonicalObservationInput } from '../contracts/observation.js';
import type { IntegrationSource } from '../contracts/webhook.js';

/**
 * Pattern 4: the governed integration layer.
 *
 * Every external system is behind one of these adapters. The adapter owns the
 * vendor schema; the rest of the server only ever sees canonical shapes. A
 * vendor changing a field name breaks one adapter and nothing else.
 */
export interface IngestAdapter {
  readonly source: IntegrationSource;
  /** Human-readable contract version this adapter implements. */
  readonly version: string;
  /**
   * Translates a vendor payload into canonical observations.
   * Throws `AppError(400)` when the payload cannot be understood.
   */
  parse(payload: unknown): CanonicalObservationInput[];
}
