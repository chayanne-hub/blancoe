const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');
const { serializeOrder } = require('./orders.routes');

const router = express.Router();
router.use(requireAdmin);

// GET /api/admin/orders?status=paid
router.get('/orders', (req, res) => {
  const { status } = req.query;
  const rows = status
    ? db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC').all(status)
    : db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  res.json({ orders: rows.map(serializeOrder) });
});

// GET /api/admin/orders/:id
router.get('/orders/:id', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  res.json({ order: serializeOrder(order) });
});

// PATCH /api/admin/orders/:id  { status }
const ALLOWED_STATUSES = ['pending_payment', 'paid', 'fulfilled', 'cancelled', 'refunded'];
router.patch('/orders/:id', (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${ALLOWED_STATUSES.join(', ')}` });
  }
  const result = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Order not found.' });

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  res.json({ order: serializeOrder(order) });
});

// GET /api/admin/users
router.get('/users', (_req, res) => {
  const users = db.prepare('SELECT id, name, email, is_admin, created_at FROM users ORDER BY created_at DESC').all();
  res.json({ users: users.map((u) => ({ ...u, isAdmin: !!u.is_admin, is_admin: undefined })) });
});

// GET /api/admin/stats  — quick dashboard numbers
router.get('/stats', (_req, res) => {
  const revenue = db
    .prepare(`SELECT COALESCE(SUM(total_cents), 0) AS cents FROM orders WHERE status IN ('paid','fulfilled')`)
    .get().cents;
  const orderCount = db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE status IN ('paid','fulfilled')`).get().n;
  const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const productCount = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;

  res.json({
    revenueCents: revenue,
    paidOrderCount: orderCount,
    userCount,
    productCount,
  });
});

module.exports = router;
