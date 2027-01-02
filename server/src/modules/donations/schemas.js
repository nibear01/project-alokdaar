/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 1
 *   "The minimum donation is ৳10. Make it ৳50."
 *   line    55
 *   before  nothing, start here
 *   after   donations/Checkout.jsx
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 1 (1
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * orderSchema                           the donation form. Its fields become data.… in createOrder:
 * amount                                the donation. .min(10) is the lowest allowed
 * tip_amount                            the tip
 * recurring                             true = monthly
 * anonymous                             true = hide the name
 * donor_name, donor_email, donor_phone  the guest's details
 * provider                              the payment company
 * renewal_of                            the first donation's id, when paying a later month
 * mineQuerySchema                       the filters of My donations
 * providerQuerySchema                   the filters of Donations received
 * listCampaignsQuerySchema              the filters of the campaign list
 * ipnSchema                             the message from the payment company
 * validate()                            runs a schema and throws VALIDATION_ERROR if something is wrong
 */

import { z } from 'zod';










// ============================================================================
// DONATION ORDER
// CODE SEGMENT 105 - a form with an amount: z.coerce.number() with min/max stops zero, negative and huge values.
// ============================================================================
/** POST /api/donations/order — presets ৳500/1,000/5,000 or custom (Figma R2-3) */
// What the checkout page may send. amount is only the donation, tip_amount is extra for Alokdaar.
// Must be sent: amount. May be left out: program_id, tip_amount, recurring, anonymous, donor_name, donor_email,
// donor_phone, provider, ….
export const orderSchema = z.object({
  program_id: z.coerce.number().int().positive().nullable().optional().default(null),



  // DRILL 1 (1 of 3): raise the minimum donation from 10 to 50 taka. Swap with the line below. Also change Checkout.jsx (2 lines).
  // amount: z.number().min(50).max(10_000_000),
  amount: z.number().min(10).max(10_000_000),



  tip_amount: z.number().min(0).max(10_000_000).optional().default(0),
  recurring: z.boolean().optional().default(false),
  anonymous: z.boolean().optional().default(false),
  // guest details — required when not signed in (service enforces)
  donor_name: z.string().trim().min(2).max(120).optional(),
  donor_email: z.string().trim().email().max(255).optional(),
  donor_phone: z.string().trim().min(7).max(20).optional(),
  // which gateway the donor picked at checkout; omitted → the server default
  provider: z.enum(['sslcommerz', 'shurjopay']).optional(),
  // this month's payment of a monthly gift: the series' first donation id
  // (+ for guests, the first donation's transaction ref from the reminder link)
  renewal_of: z.coerce.number().int().positive().optional(),
  renew_token: z.string().trim().max(80).optional(),
});










// ============================================================================
// QUERY STRINGS AND GATEWAY MESSAGES
// ============================================================================
// tran_id lets a guest (who has no account) open their own receipt.
// May be left out: format, tran_id.
export const receiptQuerySchema = z.object({
  format: z.enum(['json', 'pdf']).optional().default('json'),
  tran_id: z.string().trim().max(80).optional(),
});



// May be left out: t.
export const renewalQuerySchema = z.object({
  t: z.string().trim().max(80).optional(),
});










/** POST /api/donations/ipn — gateway field names (extra keys ignored) */
// The gateway sends many more fields than we need. passthrough() keeps them and does not refuse them.
// Must be sent: tran_id. May be left out: val_id, status, amount.
export const ipnSchema = z
  .object({
    tran_id: z.string().trim().min(1).max(64),
    val_id: z.string().trim().max(128).optional(),
    status: z.string().trim().max(32).optional(),
    amount: z.coerce.number().optional(),
  })
  .passthrough();










// May be left out: closing_soon, page, limit.
export const listCampaignsQuerySchema = z.object({
  closing_soon: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});










// CODE SEGMENT 106 - page + limit rules for any list.
// May be left out: page, limit.
export const mineQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});










/** GET /api/providers/donations */
// May be left out: program_id, from, to, format, page, limit.
export const providerQuerySchema = z.object({
  program_id: z.coerce.number().int().positive().optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  format: z.enum(['json', 'csv']).default('json'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});










// ============================================================================
// RUN A SCHEMA
// ============================================================================
// Checks the data with zod. Wrong data gives 400 with the exact fields, before any service code runs.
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
