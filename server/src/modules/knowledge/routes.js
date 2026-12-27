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

const router = Router();
router.use(authJwt, requireRole('admin'));

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};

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

const articleSchema = z.object({
  lang: z.enum(['en', 'bn']),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(300).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  audience: z.array(z.enum(['student', 'provider', 'donor'])).max(3).optional().default([]),
  body: z.string().trim().min(20).max(20000),
  published: z.boolean().optional().default(true),
});
const idOf = (req) => validate(z.coerce.number().int().positive(), req.params.id);

router.get('/', handle(async (req, res) => {
  const { lang } = validate(z.object({ lang: z.enum(['en', 'bn']).optional() }), req.query);
  res.json(await service.list({ lang }));
}));
router.get('/test', handle(async (req, res) => {
  const params = validate(z.object({
    q: z.string().trim().min(2).max(300),
    lang: z.enum(['en', 'bn']).optional().default('en'),
    role: z.enum(['student', 'provider', 'donor']).optional(),
  }), req.query);
  res.json(await service.testSearch(params));
}));
router.post('/', handle(async (req, res) => {
  res.status(201).json(await service.create(req.user, validate(articleSchema, req.body)));
}));
router.put('/:id', handle(async (req, res) => {
  res.json(await service.update(req.user, idOf(req), validate(articleSchema, req.body)));
}));
router.delete('/:id', handle(async (req, res) => {
  res.json(await service.remove(idOf(req)));
}));

export default router;
