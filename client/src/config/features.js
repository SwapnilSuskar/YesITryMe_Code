/**
 * Feature switches. Off unless the variable is exactly "true" at build time.
 *
 * Franchises also needs FRANCHISES_ENABLED=true on the server; without it the
 * /api/franchises routes answer 404.
 */
export const FRANCHISES_ENABLED = process.env.REACT_APP_FRANCHISES_ENABLED === "true";
