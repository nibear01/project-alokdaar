// ============================================================================
// UNKNOWN URL
// ============================================================================
export function notFound(req, res, _next) {
  res.status(404).json({
    error: `Not found: ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
}






// ============================================================================
// TURN EVERY ERROR INTO A JSON ANSWER
// ============================================================================
/**
 * Postgres errors that are really bad client input. Routes pass `Number(req.params.id)`
 * straight to SQL, so a non-numeric id (e.g. /applications/abc → NaN) used to surface
 * as a 500 carrying the raw Postgres code. Map them to a 400 in one place instead.
 *   22P02 invalid_text_representation (e.g. 'NaN' for a bigint)
 *   22003 numeric_value_out_of_range   (e.g. id larger than bigint)
 *   22007 invalid_datetime_format      (e.g. malformed date literal)
 *   22008 datetime_field_overflow      (e.g. calendar-invalid date like 2020-02-31)
 */
const PG_BAD_INPUT = new Set(['22P02', '22003', '22007', '22008']);




// eslint-disable-next-line no-unused-vars
// Express knows this is the error handler because it has FOUR parameters. Do not delete _next.
export function errorHandler(err, _req, res, _next) {
  if (!err.status && PG_BAD_INPUT.has(err.code)) {
    return res.status(400).json({ error: 'Invalid identifier or value in the request', code: 'INVALID_INPUT' });
  }
  console.error('[error]', err);
  const status = err.status || 500;

  res.status(status).json({
    error: status === 500 ? 'Internal server error' : err.message,
    // Never leak driver/DB error codes on unexpected failures.
    code: status === 500 ? 'INTERNAL' : err.code || 'INTERNAL',
    details: err.details,
  });
}
