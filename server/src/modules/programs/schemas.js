import { z } from 'zod';






// ============================================================================
// SHARED RULES
// ============================================================================
const bdt = z.number().nonnegative().max(999999999);




// CODE SEGMENT 412 - a new eligibility rule: add the field here, then the check in discovery/eligibility.js, then
//          the input in client review/Programmes.jsx.
// May be left out: min_cgpa, min_gpa, renewal_min_cgpa, renewal_min_gpa, max_household_income, districts,
// education_levels.
const criteriaSchema = z.object({
  min_cgpa: z.number().min(0).max(4).optional(), // CGPA out of 4 — diploma / undergraduate / postgraduate
  min_gpa: z.number().min(0).max(5).optional(),  // GPA out of 5 — SSC / HSC
  // FR-M1-03 renewal: grade a scholar must keep each semester (defaults to min_cgpa / min_gpa)
  renewal_min_cgpa: z.number().min(0).max(4).optional(),
  renewal_min_gpa: z.number().min(0).max(5).optional(),
  max_household_income: z.number().nonnegative().optional(),
  districts: z.array(z.string().trim().min(1)).optional(),
  education_levels: z.array(z.string().trim().min(1)).optional(),
});




// In a URL everything is text, and the text "false" counts as true in JavaScript. This fixes it.
const booleanQueryParam = z.preprocess((v) => {
  if (v === undefined || v === '') return undefined;
  if (typeof v === 'boolean') return v;

  if (typeof v === 'string') {
    const lower = v.trim().toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
  }

  if (v === 1) return true;
  if (v === 0) return false;
  return v;
}, z.boolean().optional());






// ============================================================================
// CREATE, EDIT AND LIST
// ============================================================================
// LIVE-EDIT change a limit (e.g. title length, max seats): edit it here AND in updateProgramSchema below.
// LIVE-EDIT new programme field, in this order:
// 1. new migration: ALTER TABLE programs ADD COLUMN …
// 2. here: createProgramSchema and updateProgramSchema
// 3. repository.js: COLS, insertProgram, updateProgram
// 4. client Programmes.jsx: EMPTY, the useEffect that fills the form, body in save(), and a <Field>
// 5. locales en.json and bn.json
// Must be sent: title. May be left out: description, criteria, total_fund, amount_per_student, seats,
// required_docs, deadline, location_district, ….
export const createProgramSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).optional().default(''),
  criteria: criteriaSchema.optional().default({}),
  total_fund: bdt.default(0),
  amount_per_student: bdt.default(0),
  seats: z.number().int().nonnegative().default(0),
  required_docs: z.array(z.string().trim()).optional().default([]),
  deadline: z.string().datetime({ offset: true }).optional().nullable(),
  location_district: z.string().trim().max(100).optional().nullable(),
  education_level: z.string().trim().max(50).optional().nullable(),
});




// Explicit partial schema WITHOUT `.default(...)` so omitted fields are never wiped on PATCH.
// May be left out: title, description, criteria, total_fund, amount_per_student, seats, required_docs, deadline,
// ….
export const updateProgramSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  criteria: criteriaSchema.optional(),
  total_fund: bdt.optional(),
  amount_per_student: bdt.optional(),
  seats: z.number().int().nonnegative().optional(),
  required_docs: z.array(z.string().trim()).optional(),
  deadline: z.string().datetime({ offset: true }).optional().nullable(),
  location_district: z.string().trim().max(100).optional().nullable(),
  education_level: z.string().trim().max(50).optional().nullable(),
  status: z.never().optional(), // status changes only via lifecycle endpoints
});




// Must be sent: mine. May be left out: status, page, limit.
export const listProgramsQuerySchema = z.object({
  status: z.enum(['draft', 'open', 'paused', 'closed']).optional(),
  mine: booleanQueryParam,
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});






// ============================================================================
// RUN A SCHEMA
// ============================================================================
export function validate(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    const err = new Error('Validation failed');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    err.details = result.error.flatten().fieldErrors;
    throw err;
  }

  return result.data;
}
