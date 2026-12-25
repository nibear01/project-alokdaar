import { Router } from 'express';
import { authJwt, requireRole } from '../../middleware/auth.js';
import { verifyAccessToken } from '../../utils/tokens.js';
import {
  orderSchema,
  ipnSchema,
  listCampaignsQuerySchema,
  mineQuerySchema,
  providerQuerySchema,
  receiptQuerySchema,
  renewalQuerySchema,
  validate,
} from './schemas.js';
import * as service from './service.js';

const router = Router();

function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}

/** Attach req.user when a valid token is present; stay anonymous otherwise. */
function authOptional(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme === 'Bearer' && token) {
    try {
      const p = verifyAccessToken(token);
      req.user = { id: Number(p.sub), role: p.role, name: p.name };
    } catch {
      /* anonymous */
    }
  }
  next();
}

// ---- public campaign pages ----

/** GET /api/campaigns — cards + general fund (FR-DN-01) */
router.get(
  '/campaigns',
  handle(async (req, res) => {
    const filters = validate(listCampaignsQuerySchema, req.query);
    res.json(await service.listCampaigns(filters));
  }),
);

/** GET /api/campaigns/:id — detail + recent anonymised donations (FR-DN-02) */
router.get(
  '/campaigns/:id',
  handle(async (req, res) => {
    res.json(await service.campaignDetail(Number(req.params.id)));
  }),
);

// ---- checkout + gateway ----

/** GET /api/donations/gateways — payment options for the checkout page */
router.get(
  '/donations/gateways',
  handle(async (_req, res) => {
    res.json(service.listGateways());
  }),
);

/**
 * POST /api/donations/sslcommerz/return — SSLCommerz sends the donor's browser
 * here (form POST) after paying, failing or cancelling. Same server-side
 * validation as the IPN; then the donor goes to the verifying screen.
 */
router.post(
  '/donations/sslcommerz/return',
  async (req, res) => {
    const client = service.primaryClientUrl();
    const tranId = typeof req.body?.tran_id === 'string' ? req.body.tran_id.slice(0, 64) : '';
    const donation = tranId ? await service.findForReturn(tranId).catch(() => null) : null;
    if (!donation) return res.redirect(303, `${client}/donate`);
    try {
      const data = validate(ipnSchema, req.body ?? {});
      await service.handleIpn(data);
    } catch (e) {
      // The verifying screen keeps polling; the IPN can still confirm it.
      console.error('[donations] SSLCommerz return failed:', e.cause?.code || e.message);
    }
    return res.redirect(303, `${client}/donate/status/${donation.id}?tran_id=${encodeURIComponent(donation.tran_id)}`);
  },
);

/** POST /api/donations/order — signed-in or guest (FR-DN-03) */
router.post(
  '/donations/order',
  authOptional,
  handle(async (req, res) => {
    const data = validate(orderSchema, req.body);
    res.status(201).json(await service.createOrder(req.user ?? null, data));
  }),
);

/** POST /api/donations/ipn — SSLCommerz webhook; urlencoded or JSON (FR-DN-09) */
router.post(
  '/donations/ipn',
  handle(async (req, res) => {
    const data = validate(ipnSchema, req.body ?? {});
    res.json(await service.handleIpn(data));
  }),
);

/**
 * GET /api/donations/shurjopay/return?order_id=<sp_order_id> — ShurjoPay sends
 * the donor's browser here after paying or cancelling. We verify with the
 * gateway server-to-server, then send the donor to the verifying screen.
 */
router.get(
  '/donations/shurjopay/return',
  async (req, res) => {
    const client = service.primaryClientUrl();
    const spOrderId = typeof req.query.order_id === 'string' ? req.query.order_id.slice(0, 64) : '';
    let donation = spOrderId ? await service.findForShurjopayReturn(spOrderId).catch(() => null) : null;
    try {
      const settled = await service.settleShurjopay(spOrderId);
      if (settled?.donation) donation = settled.donation;
    } catch (e) {
      // The verifying screen keeps polling and retries ShurjoPay verification server-side.
      console.error('[donations] ShurjoPay return failed:', e.cause?.code || e.message);
    }
    if (!donation) return res.redirect(302, `${client}/donate`);
    return res.redirect(302, `${client}/donate/status/${donation.id}?tran_id=${encodeURIComponent(donation.tran_id)}`);
  },
);

/** POST /api/donations/:id/dev-confirm — simulate validated IPN (dev only) */
router.post(
  '/donations/:id/dev-confirm',
  handle(async (req, res) => {
    res.json(await service.devConfirm(Number(req.params.id)));
  }),
);

/** GET /api/donations/:id/status?tran_id=… — verifying screen poll (FR-DN-04) */
router.get(
  '/donations/:id/status',
  authOptional,
  handle(async (req, res) => {
    res.json(await service.statusOf(req.user ?? null, Number(req.params.id), req.query.tran_id));
  }),
);

// ---- donor account ----

/** GET /api/donations/mine — history + recurring list (FR-DN-06) */
router.get(
  '/donations/mine',
  authJwt,
  handle(async (req, res) => {
    const filters = validate(mineQuerySchema, req.query);
    res.json(await service.listMine(req.user, filters));
  }),
);

/** POST /api/donations/:id/recurring/pause|resume|cancel (FR-DN-06) */
for (const action of ['pause', 'resume', 'cancel']) {
  router.post(
    `/donations/:id/recurring/${action}`,
    authJwt,
    handle(async (req, res) => {
      res.json(await service.setRecurring(req.user, Number(req.params.id), action));
    }),
  );
}

/**
 * GET /api/donations/:id/receipt[?format=pdf][&tran_id=] — receipt JSON or PDF (FR-DN-05).
 * Signed-in donor / admin, or a guest holding the donation's transaction ref.
 */
router.get(
  '/donations/:id/receipt',
  authOptional,
  handle(async (req, res) => {
    const q = validate(receiptQuerySchema, req.query);
    if (!req.user && !q.tran_id) throw Object.assign(new Error('Sign in to see this receipt'), { status: 401, code: 'UNAUTHENTICATED' });
    const result = await service.receipt(req.user ?? null, Number(req.params.id), { format: q.format, tranId: q.tran_id });
    if (result.pdf) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      return res.send(result.pdf);
    }
    return res.json(result);
  }),
);

/** GET /api/donations/:id/renewal[?t=] — a monthly gift's "pay this month" details (FR-DN-06) */
router.get(
  '/donations/:id/renewal',
  authOptional,
  handle(async (req, res) => {
    const q = validate(renewalQuerySchema, req.query);
    res.json(await service.renewalInfo(req.user ?? null, Number(req.params.id), q.t));
  }),
);

/** GET /api/donations/impact — anonymised donor impact (FR-DN-07) */
router.get(
  '/donations/impact',
  authJwt,
  handle(async (req, res) => {
    res.json({ impact: await service.donorImpact(req.user) });
  }),
);

// ---- provider ----

/** GET /api/providers/donations?format=csv — received + split + export (FR-DN-08) */
router.get(
  '/providers/donations',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const filters = validate(providerQuerySchema, req.query);
    const result = await service.providerReceived(req.user, filters);
    if (result.csv !== undefined) {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="donations.csv"');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(result.csv);
    }
    res.json(result);
  }),
);

export default router;
