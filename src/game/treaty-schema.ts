import { z } from 'zod';
import { MAX_TREATY_DAYS, TREATY_KINDS, TREATY_STATUSES } from './treaty-rules';

const id = z.number().int().positive();
const epoch = z.number().finite().nonnegative();
export const treatyIdSchema = z.string().regex(/^treaty-(?:legacy-)?[0-9]+$/).max(64);
export const treatyKindSchema = z.enum(TREATY_KINDS);
export const treatyTermsSchema = z.object({ kind: treatyKindSchema, durationDays: id.max(MAX_TREATY_DAYS) });
export const treatySchema = treatyTermsSchema.extend({
  id: treatyIdSchema, fromCountryId: id, toCountryId: id, status: z.enum(TREATY_STATUSES),
  createdAtEpochMs: epoch, createdAtTick: z.number().int().nonnegative(), acceptedAtEpochMs: epoch.optional(),
  endedAtEpochMs: epoch.optional(), amendedFromId: treatyIdSchema.optional(), endedByCountryId: id.optional(),
});
export const treatyAssessmentSchema = z.object({ base: z.number().finite(), penaltyPerDay: z.number().nonnegative(), unavailable: z.string().optional() });
