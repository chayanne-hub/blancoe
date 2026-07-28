const { verifyToken } = require('../utils/jwt');
const db = require('../db');

// Reads the auth token from the httpOnly cookie (or an Authorization header,
// for non-browser clients), verifies it, and attaches req.user if valid.
// Never throws — just leaves req.user unset if there's no valid session,
// so it's safe to use on routes that work for both guests and logged-in users.
function attachUser(req, _res, next) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : null;
  const token = req.cookies?.token || bearer;

  if (token) {
    try {
      const payload = verifyToken(token);
      const user = db.prepare('SELECT id, name, email, is_admin FROM users WHERE id = ?').get(payload.sub);
      if (user) req.user = user;
    } catch {
      // invalid/expired token — treat as a guest rather than erroring
    }
  }
  next();
}

// Blocks the request unless attachUser found a valid logged-in user.
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'You need to be signed in to do that.' });
  next();
}

// Blocks the request unless the logged-in user is an admin.
function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'You need to be signed in to do that.' });
  if (!req.user.is_admin) return res.status(403).json({ error: 'Admin access required.' });
  next();
}

module.exports = { attachUser, requireAuth, requireAdmin };
