import type { IntegrationSource } from '../contracts/webhook.js';
import type { IngestAdapter } from './adapter.js';
import { deviceAdapter } from './deviceAdapter.js';
import { fhirAdapter } from './fhirAdapter.js';
import { hl7Adapter } from './hl7Adapter.js';

/** The only place the server learns which vendor adapters exist. */
export const adapters: Record<IntegrationSource, IngestAdapter> = {
  fhir: fhirAdapter,
  hl7v2: hl7Adapter,
  device: deviceAdapter,
};

export type { IngestAdapter } from './adapter.js';
