const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function serializeOrder(order) {
  const items = db
    .prepare('SELECT * FROM order_items WHERE order_id = ?')
    .all(order.id)
    .map((i) => ({
      productId: i.product_id,
      name: i.name_snapshot,
      priceCents: i.price_cents_snapshot,
      size: i.size,
      color: i.color,
      quantity: i.quantity,
    }));

  return {
    id: order.id,
    status: order.status,
    paymentMethod: order.payment_method,
    subtotalCents: order.subtotal_cents,
    shippingCents: order.shipping_cents,
    totalCents: order.total_cents,
    shippingAddress: {
      name: order.shipping_name,
      address1: order.shipping_address1,
      address2: order.shipping_address2,
      city: order.shipping_city,
      state: order.shipping_state,
      zip: order.shipping_zip,
      country: order.shipping_country,
    },
    contactEmail: order.contact_email,
    createdAt: order.created_at,
    paidAt: order.paid_at,
    items,
  };
}

// GET /api/orders/confirmation/:id?email=...
// Guest-accessible order lookup for the post-checkout confirmation page.
// Guests never get an account, so this can't require requireAuth — instead
// it only returns the order if the supplied email matches the order's
// contact email, which is enough to stop someone guessing sequential IDs.
router.get('/confirmation/:id', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  const email = (req.query.email || '').toLowerCase().trim();

  if (!order || !email || order.contact_email.toLowerCase() !== email) {
    return res.status(404).json({ error: 'Order not found. Double-check the order number and email.' });
  }
  res.json({ order: serializeOrder(order) });
});

// GET /api/orders  — the logged-in user's own order history
router.get('/', requireAuth, (req, res) => {
  const orders = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  res.json({ orders: orders.map(serializeOrder) });
});

// GET /api/orders/:id  — a single order, only if it belongs to the requester
router.get('/:id', requireAuth, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order || order.user_id !== req.user.id) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  res.json({ order: serializeOrder(order) });
});

module.exports = router;
module.exports.serializeOrder = serializeOrder;
