import { Router } from 'express';
import { z } from 'zod';
import { IdParamSchema, ObjectIdSchema, type IdParam } from '../contracts/common.js';
import {
  CreateObservationSchema,
  ListObservationsQuerySchema,
  type CreateObservationInput,
  type ListObservationsQuery,
} from '../contracts/observation.js';
import {
  CreatePatientSchema,
  ListPatientsQuerySchema,
  UpdatePatientSchema,
  type CreatePatientInput,
  type ListPatientsQuery,
  type UpdatePatientInput,
} from '../contracts/patient.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole, requireScope } from '../middleware/rbac.js';
import {
  validate,
  validatedBody,
  validatedParams,
  validatedQuery,
} from '../middleware/validate.js';
import { recordAudit } from '../services/auditService.js';
import { createObservation, listObservations } from '../services/observationService.js';
import {
  archivePatient,
  createPatient,
  getPatient,
  listPatients,
  patientChangedFields,
  updatePatient,
} from '../services/patientService.js';

export const patientsRouter = Router();

patientsRouter.use(authenticate());

const PatientIdParams = z.object({ patientId: ObjectIdSchema }).strict();

patientsRouter.get(
  '/',
  requireScope('patient/Patient.rs'),
  validate({ query: ListPatientsQuerySchema }),
  async (req, res) => {
    const auth = req.auth!;
    const query = validatedQuery<ListPatientsQuery>(req);
    const result = await listPatients(auth.tenantId, query);
    res.json(result);
  },
);

patientsRouter.post(
  '/',
  requireRole('org_admin', 'care_coordinator'),
  requireScope('patient/Patient.c'),
  validate({ body: CreatePatientSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const input = validatedBody<CreatePatientInput>(req);
    const patient = await createPatient(auth.tenantId, input);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'create',
      resourceType: 'patient',
      resourceId: patient.id,
      changedFields: Object.keys(input),
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.status(201).json({ data: patient });
  },
);

patientsRouter.get(
  '/:id',
  requireScope('patient/Patient.rs'),
  validate({ params: IdParamSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = validatedParams<IdParam>(req);
    const patient = await getPatient(auth.tenantId, id);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'read',
      resourceType: 'patient',
      resourceId: patient.id,
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.json({ data: patient });
  },
);

patientsRouter.patch(
  '/:id',
  requireRole('org_admin', 'care_coordinator', 'clinician'),
  requireScope('patient/Patient.u'),
  validate({ params: IdParamSchema, body: UpdatePatientSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = validatedParams<IdParam>(req);
    const input = validatedBody<UpdatePatientInput>(req);
    const patient = await updatePatient(auth.tenantId, id, input);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'update',
      resourceType: 'patient',
      resourceId: patient.id,
      changedFields: patientChangedFields(input),
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.json({ data: patient });
  },
);

/** Soft delete only: billing and clinical history must stay readable. */
patientsRouter.delete(
  '/:id',
  requireRole('org_admin'),
  requireScope('patient/Patient.u'),
  validate({ params: IdParamSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const { id } = validatedParams<IdParam>(req);
    await archivePatient(auth.tenantId, id);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'delete',
      resourceType: 'patient',
      resourceId: id,
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.status(204).send();
  },
);

patientsRouter.get(
  '/:patientId/observations',
  requireScope('patient/Observation.rs'),
  validate({ params: PatientIdParams, query: ListObservationsQuerySchema }),
  async (req, res) => {
    const auth = req.auth!;
    const { patientId } = validatedParams<{ patientId: string }>(req);
    const query = validatedQuery<ListObservationsQuery>(req);
    const result = await listObservations(auth.tenantId, patientId, query);
    res.json(result);
  },
);

patientsRouter.post(
  '/:patientId/observations',
  requireRole('org_admin', 'care_coordinator', 'clinician'),
  requireScope('patient/Observation.c'),
  validate({ params: PatientIdParams, body: CreateObservationSchema }),
  async (req, res) => {
    const auth = req.auth!;
    const { patientId } = validatedParams<{ patientId: string }>(req);
    const input = validatedBody<CreateObservationInput>(req);
    const observation = await createObservation(auth.tenantId, patientId, input, auth.userId);

    await recordAudit({
      tenantId: auth.tenantId,
      actorId: auth.userId,
      actorRoles: auth.roles,
      action: 'create',
      resourceType: 'observation',
      resourceId: observation.id,
      changedFields: Object.keys(input),
      ip: req.ip ?? undefined,
      requestId: req.requestId,
    });

    res.status(201).json({ data: observation });
  },
);
