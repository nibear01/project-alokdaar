/**
 * OWNER: Common (My profile)
 * ROUTES (provider, under /api/me):
 *   GET /provider-profile — organisation details + setup progress
 *   PUT /provider-profile — update organisation details (saved directly)
 * Setup progress = has a published programme, has interview availability;
 * the client turns both into the "profile complete" meter.
 */
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../config/db.js';
import { authJwt, requireRole } from '../../middleware/auth.js';






// ============================================================================
// FORM RULES
// ============================================================================
export const ORG_TYPES = ['ngo', 'trust', 'university', 'company', 'government', 'individual'];



// CODE SEGMENT 407 - a new organisation field: add it here, in the schema, in load(), in a migration and in client
//          common/pages/ProviderOrg.jsx.
export const ORG_FIELDS = ['org_type', 'registration_no', 'district', 'address', 'website', 'about', 'contact_name'];




const text = (max) =>
  z.string().trim().max(max).nullable().optional()
    .transform((v) => (v === undefined ? undefined : (v ? v : null)));




// Must be sent: registration_no, district, address, about, contact_name. May be left out: name, phone, org_type,
// website.
export const providerProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().regex(/^\+?[0-9\s\-()]{7,20}$/, 'Invalid phone number').optional().or(z.literal('')),
  org_type: z.union([z.enum(ORG_TYPES), z.literal('').transform(() => null)]).nullable().optional(),
  registration_no: text(60),
  district: text(100),
  address: text(300),
  website: z.string().trim().max(200).nullable().optional()
    .transform((v) => (v === undefined ? undefined : (v ? (/^https?:\/\//i.test(v) ? v : `https://${v}`) : null)))
    .refine((v) => v == null || /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(v), 'Enter a web address like example.org'),
  about: text(1000),
  contact_name: text(120),
});






// ============================================================================
// HELPERS
// ============================================================================
/** Pick only organisation fields explicitly provided in the request payload (#32). */
export function pickOrgUpdateKeys(rawBody, parsed) {
  const raw = rawBody && typeof rawBody === 'object' ? rawBody : {};
  return ORG_FIELDS.filter((k) => Object.prototype.hasOwnProperty.call(raw, k) && parsed[k] !== undefined);
}




// Wraps every route. Express 4 does not catch errors thrown inside async functions by itself,
// so without this a failed request would hang. next(err) sends the error to middleware/error.js.
const handle = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };




const provider = [authJwt, requireRole('provider')];




// Reads the user and the organisation details together. EXISTS gives true/false for the progress bar.
async function load(userId) {
  const { rows } = await query(
    `SELECT u.name, u.email, u.phone,
            pp.org_type, pp.registration_no, pp.district, pp.address, pp.website, pp.about, pp.contact_name,
            EXISTS (SELECT 1 FROM programs p WHERE p.provider_id = u.id AND p.status <> 'draft') AS has_published,
            EXISTS (SELECT 1 FROM interview_slots s JOIN programs p ON p.id = s.program_id
                    WHERE p.provider_id = u.id) AS has_slots
     FROM users u LEFT JOIN provider_profiles pp ON pp.user_id = u.id
     WHERE u.id = $1`,
    [userId],
  );

  return rows[0];
}






// ============================================================================
// READ AND SAVE
// ============================================================================
// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
export const router = Router();




// GET /api/me/provider-profile.
router.get('/provider-profile', ...provider, handle(async (req, res) => {
  res.json({ profile: await load(req.user.id) });
}));




// PUT /api/me/provider-profile.
router.put('/provider-profile', ...provider, handle(async (req, res) => {
  const r = providerProfileSchema.safeParse(req.body);

  if (!r.success) {
    const e = new Error('Validation failed');
    e.status = 400; e.code = 'VALIDATION_ERROR'; e.details = r.error.flatten().fieldErrors;
    throw e;
  }

  const d = r.data;

  // Name and phone are in the users table ...
  if (d.name !== undefined || d.phone !== undefined) {
    await query(
      `UPDATE users SET name = COALESCE($2, name), phone = CASE WHEN $3::boolean THEN $4 ELSE phone END, updated_at = now()
       WHERE id = $1`,
      [req.user.id, d.name ?? null, d.phone !== undefined, d.phone || null],
    );
  }

  // ... and everything about the organisation is in provider_profiles. Only the sent fields are changed.
  const keys = pickOrgUpdateKeys(req.body, d);

  if (keys.length) {
    await query(
      `INSERT INTO provider_profiles (user_id, ${keys.join(', ')}) VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(', ')})
       ON CONFLICT (user_id) DO UPDATE SET ${keys.map((k) => `${k} = EXCLUDED.${k}`).join(', ')}, updated_at = now()`,
      [req.user.id, ...keys.map((k) => d[k])],
    );
  }

  res.json({ profile: await load(req.user.id) });
}));
