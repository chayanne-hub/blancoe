const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { signToken } = require('../utils/jwt');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.COOKIE_SECURE === 'true',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, isAdmin: !!user.is_admin };
}

// POST /api/auth/register
router.post('/register', (req, res) => {
  const { name, email, password } = req.body || {};

  if (!name || !isValidEmail(email) || !password || password.length < 8) {
    return res.status(400).json({
      error: 'Please provide a name, a valid email, and a password of at least 8 characters.',
    });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const result = db
    .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
    .run(name.trim(), email.toLowerCase(), passwordHash);

  const user = db.prepare('SELECT id, name, email, is_admin FROM users WHERE id = ?').get(result.lastInsertRowid);
  const token = signToken({ sub: user.id });
  res.cookie('token', token, COOKIE_OPTS);

  // If the guest had items in a cart, merge them into the new account's cart.
  mergeGuestCart(req, user.id);

  res.status(201).json({ user: publicUser(user) });
});

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }

  const token = signToken({ sub: user.id });
  res.cookie('token', token, COOKIE_OPTS);

  mergeGuestCart(req, user.id);

  res.json({ user: publicUser(user) });
});

// POST /api/auth/logout
router.post('/logout', (_req, res) => {
  res.clearCookie('token', { ...COOKIE_OPTS, maxAge: undefined });
  res.json({ ok: true });
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// If the browser had a guest cart (identified by the guest_token cookie),
// fold its items into the user's own cart on login/register so nothing
// they added before signing in gets lost.
function mergeGuestCart(req, userId) {
  const guestToken = req.cookies?.guest_cart;
  if (!guestToken) return;

  const guestCart = db.prepare('SELECT * FROM carts WHERE guest_token = ?').get(guestToken);
  if (!guestCart) return;

  let userCart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(userId);
  if (!userCart) {
    const result = db.prepare('INSERT INTO carts (user_id) VALUES (?)').run(userId);
    userCart = { id: result.lastInsertRowid };
  }

  const guestItems = db.prepare('SELECT * FROM cart_items WHERE cart_id = ?').all(guestCart.id);
  const upsert = db.prepare(`
    INSERT INTO cart_items (cart_id, product_id, size, color, quantity)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(cart_id, product_id, size, color)
    DO UPDATE SET quantity = quantity + excluded.quantity
  `);
  for (const item of guestItems) {
    upsert.run(userCart.id, item.product_id, item.size, item.color, item.quantity);
  }

  db.prepare('DELETE FROM carts WHERE id = ?').run(guestCart.id);
}

module.exports = router;
