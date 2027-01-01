/**
 * Admin help-article routes (mounted at /api/admin/knowledge):
 *   GET    /            ?lang=en|bn
 *   GET    /test        ?q=...&lang=en|bn&role=student|provider|donor
 *   POST   /
 *   PUT    /:id
 *   DELETE /:id
 */
import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as service from './service.js';






// ============================================================================
// SETUP
// ============================================================================
// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();
// All routes in this file are for admins only, so the check is written once here.
router.use(authJwt, requireRole('admin'));




// Wraps every route. Express 4 does not catch errors thrown inside async functions by itself,
// so without this a failed request would hang. next(err) sends the error to middleware/error.js.
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};




// Checks the request data against a zod schema before the service sees it.
// Wrong data gives 400 VALIDATION_ERROR with the exact fields that are wrong.
function validate(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    const e = new Error('Validation failed');
    e.status = 400;
    e.code = 'VALIDATION_ERROR';
    e.details = result.error.flatten().fieldErrors;
    throw e;
  }

  return result.data;
}






// ============================================================================
// FORM RULES
// ============================================================================
// Must be sent: lang, title, body. May be left out: description, tags, audience, published.
const articleSchema = z.object({
  lang: z.enum(['en', 'bn']),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(300).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  audience: z.array(z.enum(['student', 'provider', 'donor'])).max(3).optional().default([]),
  body: z.string().trim().min(20).max(20000),
  published: z.boolean().optional().default(true),
});




// Checks that the id in the URL is a positive whole number.
const idOf = (req) => validate(z.coerce.number().int().positive(), req.params.id);






// ============================================================================
// ROUTES
// CODE SEGMENT 399 - the shortest full add / edit / delete module in the project. Copy knowledge/routes.js and service.js,
//          change the schema, the table and the columns, and mount it in server/src/index.js.
// ============================================================================
router.get('/', handle(async (req, res) => {
  const { lang } = validate(z.object({ lang: z.enum(['en', 'bn']).optional() }), req.query);
  res.json(await service.list({ lang }));
}));




// GET /api/admin/knowledge/test. The work is done in service.testSearch().
router.get('/test', handle(async (req, res) => {
  const params = validate(z.object({
    q: z.string().trim().min(2).max(300),
    lang: z.enum(['en', 'bn']).optional().default('en'),
    role: z.enum(['student', 'provider', 'donor']).optional(),
  }), req.query);

  res.json(await service.testSearch(params));
}));




// POST /api/admin/knowledge. The work is done in service.create().
router.post('/', handle(async (req, res) => {
  res.status(201).json(await service.create(req.user, validate(articleSchema, req.body)));
}));




// PUT /api/admin/knowledge/:id. The work is done in service.update().
router.put('/:id', handle(async (req, res) => {
  res.json(await service.update(req.user, idOf(req), validate(articleSchema, req.body)));
}));




// DELETE /api/admin/knowledge/:id. The work is done in service.remove().
router.delete('/:id', handle(async (req, res) => {
  res.json(await service.remove(idOf(req)));
}));

export default router;
