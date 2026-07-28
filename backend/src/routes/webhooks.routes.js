const express = require('express');
const db = require('../db');
const { constructStripeEvent } = require('../utils/payments/stripe');
const { verifyCoinbaseSignature } = require('../utils/payments/coinbase');

const router = express.Router();

// Marks an order paid and clears whichever cart it came from, so the
// shopper doesn't see stale items after checking out. Idempotent — safe
// to call more than once for the same order (webhooks can be retried).
function markOrderPaid(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order || order.status === 'paid') return;

  db.prepare(`UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ?`).run(orderId);

  if (order.user_id) {
    const cart = db.prepare('SELECT id FROM carts WHERE user_id = ?').get(order.user_id);
    if (cart) db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cart.id);
  }
}

// POST /api/webhooks/stripe
// IMPORTANT: this route must receive the raw request body (not JSON-parsed)
// for Stripe's signature check to work — see the express.raw() wiring in
// server.js, which applies only to this path.
router.post('/stripe', (req, res) => {
  let event;
  try {
    event = constructStripeEvent(req.body, req.headers['stripe-signature']);
  } catch (err) {
    console.error('Stripe webhook signature check failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const orderId = event.data.object.metadata?.orderId;
    if (orderId) markOrderPaid(orderId);
  }

  res.json({ received: true });
});

// POST /api/webhooks/coinbase
// Also needs the raw body — see server.js.
router.post('/coinbase', (req, res) => {
  try {
    verifyCoinbaseSignature(req.body, req.headers['x-cc-webhook-signature']);
  } catch (err) {
    console.error('Coinbase webhook signature check failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  const event = JSON.parse(req.body.toString('utf8'));
  const eventType = event.event?.type;
  const orderId = event.event?.data?.metadata?.orderId;

  // "charge:confirmed" fires once the blockchain has confirmed the
  // transaction — that's the right moment to treat the order as paid,
  // not "charge:created" or "charge:pending".
  if (eventType === 'charge:confirmed' && orderId) {
    markOrderPaid(orderId);
  }
  if (eventType === 'charge:failed' && orderId) {
    db.prepare(`UPDATE orders SET status = 'cancelled' WHERE id = ? AND status = 'pending_payment'`).run(orderId);
  }

  res.json({ received: true });
});

module.exports = router;
