/**
 * Cookie policy – every cookie the application sets is defined here so the
 * security flags are consistent and easy to audit.
 *
 * | Cookie     | Purpose                         | HttpOnly | Secure | SameSite | Lifetime         |
 * |------------|---------------------------------|----------|--------|----------|------------------|
 * | sh_sid     | session id (random token)       | yes      | yes    | Strict   | session TTL (2h) |
 * | sh_recent  | ids of recently viewed requests | yes      | yes    | Strict   | 30 days          |
 * | sh_theme   | UI preference (light/dark)      | no*      | yes    | Lax      | 1 year           |
 *
 * (*) The theme cookie is deliberately readable by JavaScript so the page can
 *     apply the theme before rendering; it contains nothing sensitive.
 * No cookie ever contains passwords, emails, roles or other personal data.
 */
const config = require('../config');

const DAY = 24 * 60 * 60 * 1000;
const { sessionName, recentName, themeName, secure } = config.cookies;

function setSessionCookie(res, token) {
  res.cookie(sessionName, token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/',
    maxAge: config.security.sessionTtlMs,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(sessionName, { httpOnly: true, secure, sameSite: 'strict', path: '/' });
}

function readRecent(req) {
  const raw = req.cookies?.[recentName] || '';
  return raw
    .split('-')
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 5);
}

/** Tracks the last 5 requests a user opened (an interaction-tracking cookie). */
function pushRecent(req, res, requestId) {
  const list = [requestId, ...readRecent(req).filter((id) => id !== requestId)].slice(0, 5);
  res.cookie(recentName, list.join('-'), {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/',
    maxAge: 30 * DAY,
  });
}

function clearRecent(res) {
  res.clearCookie(recentName, { httpOnly: true, secure, sameSite: 'strict', path: '/' });
}

function setThemeCookie(res, theme) {
  res.cookie(themeName, theme, {
    httpOnly: false,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: 365 * DAY,
  });
}

module.exports = {
  setSessionCookie,
  clearSessionCookie,
  readRecent,
  pushRecent,
  clearRecent,
  setThemeCookie,
};
