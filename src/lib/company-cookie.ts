/**
 * Name of the cookie that remembers which company the user picked at the top. Not a secret: what the
 * user may open is always checked on the server. It lives in its own plain file (not in a "use client"
 * file) so the server and the browser both get the real text.
 */
export const COMPANY_COOKIE = "fcs_company";
