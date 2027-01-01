/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * req.user       the logged-in user (can be empty, because guests may donate)
 * req.params.id  the id in the address
 * req.query      values after the ? in the address (filters)
 * req.body       what the page sent
 * data           req.body after the schema has checked it
 * filters        req.query after the schema has checked it
 * service        the functions in service.js
 */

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



// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();










// ============================================================================
// HELPERS EVERY ROUTE FILE NEEDS
// ============================================================================
// Passes errors from async routes to the central error handler (Express 4 does not do it by itself).
function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}










// CODE SEGMENT 103 - a page that works for guests AND logged-in users.
/** Attach req.user when a valid token is present; stay anonymous otherwise. */
// Like authJwt, but it never refuses. Guests can donate too, so a missing or wrong token
// only means "treat this person as a guest".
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

// ============================================================================
// CAMPAIGNS, ORDERS, RECEIPTS AND LISTS
// CODE SEGMENT 104 - a new endpoint: copy one router.get/post block, change the path, the role in requireRole()
//          and the service function. Delete authJwt only if the page is public.
// ============================================================================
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



    // We look the order up in our own database first. An unknown tran_id just goes back to the donate page.
    const donation = tranId ? await service.findForReturn(tranId).catch(() => null) : null;
    if (!donation) return res.redirect(303, `${client}/donate`);



    try {
      const data = validate(ipnSchema, req.body ?? {});
      await service.handleIpn(data);
    } catch (e) {
      // The verifying screen keeps polling; the IPN can still confirm it.
      console.error('[donations] SSLCommerz return failed:', e.cause?.code || e.message);
    }



    // 303 changes the gateway's POST into a normal GET. The donor lands on the status page, which keeps asking
    // the server for the result.
    return res.redirect(303, `${client}/donate/status/${donation.id}?tran_id=${encodeURIComponent(donation.tran_id)}`);
  },
);










/** POST /api/donations/order — signed-in or guest (FR-DN-03) */
// authOptional and not authJwt, because guests may donate. req.user ?? null = null for a guest.
router.post(
  '/donations/order',
  authOptional,
  handle(async (req, res) => {
    const data = validate(orderSchema, req.body);
    res.status(201).json(await service.createOrder(req.user ?? null, data));
  }),
);










/** POST /api/donations/ipn — SSLCommerz webhook; urlencoded or JSON (FR-DN-09) */
// Called by the gateway's server, not by the donor's browser, so there is no login here.
// That is safe because handleIpn() asks the gateway itself before it believes anything.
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
// The three routes are the same except for the last word, so a loop makes them.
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



    // Checks. The function stops here with an error if one fails: UNAUTHENTICATED.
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



    // One route, two answers: a CSV download here, JSON below.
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
