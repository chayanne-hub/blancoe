const express = require('express');
const db = require('../db');
const { resolveCart, serializeCart } = require('./cart.helpers');
const { createStripeCheckout } = require('../utils/payments/stripe');
const { createCoinbaseCharge } = require('../utils/payments/coinbase');

const router = express.Router();

const FLAT_SHIPPING_CENTS = 0; // adjust, or compute by destination/weight

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// POST /api/checkout
// Body: { paymentMethod: "card" | "crypto", shipping: {...}, contactEmail }
router.post('/', async (req, res) => {
  const { paymentMethod, shipping, contactEmail } = req.body || {};

  if (!['card', 'crypto'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'paymentMethod must be "card" or "crypto".' });
  }
  if (!isValidEmail(contactEmail)) {
    return res.status(400).json({ error: 'A valid contact email is required.' });
  }
  const required = ['name', 'address1', 'city', 'zip', 'country'];
  const missing = required.filter((f) => !shipping?.[f]);
  if (missing.length) {
    return res.status(400).json({ error: `Missing shipping fields: ${missing.join(', ')}` });
  }

  const cart = resolveCart(req, res);
  const { items, subtotalCents } = serializeCart(cart);

  if (items.length === 0) {
    return res.status(400).json({ error: 'Your cart is empty.' });
  }
  const outOfStock = items.filter((i) => !i.inStock);
  if (outOfStock.length) {
    return res.status(400).json({
      error: `These items are no longer in stock: ${outOfStock.map((i) => i.name).join(', ')}`,
    });
  }

  const shippingCents = FLAT_SHIPPING_CENTS;
  const totalCents = subtotalCents + shippingCents;

  // Create the order in "pending_payment" up front. Stock isn't decremented
  // and the cart isn't cleared until the payment webhook confirms the
  // charge actually succeeded — see webhooks.routes.js.
  const orderResult = db
    .prepare(
      `INSERT INTO orders
       (user_id, status, payment_method, subtotal_cents, shipping_cents, total_cents,
        shipping_name, shipping_address1, shipping_address2, shipping_city, shipping_state,
        shipping_zip, shipping_country, contact_email)
       VALUES (@userId, 'pending_payment', @paymentMethod, @subtotalCents, @shippingCents, @totalCents,
        @name, @address1, @address2, @city, @state, @zip, @country, @contactEmail)`
    )
    .run({
      userId: req.user ? req.user.id : null,
      paymentMethod,
      subtotalCents,
      shippingCents,
      totalCents,
      name: shipping.name,
      address1: shipping.address1,
      address2: shipping.address2 || null,
      city: shipping.city,
      state: shipping.state || null,
      zip: shipping.zip,
      country: shipping.country,
      contactEmail,
    });

  const orderId = orderResult.lastInsertRowid;

  const insertItem = db.prepare(
    `INSERT INTO order_items (order_id, product_id, name_snapshot, price_cents_snapshot, size, color, quantity)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const item of items) {
    insertItem.run(orderId, item.productId, item.name, item.priceCents, item.size, item.color, item.quantity);
  }

  const orderItemsForPayment = items.map((i) => ({
    nameSnapshot: i.name,
    priceCentsSnapshot: i.priceCents,
    quantity: i.quantity,
  }));

  const orderForPayment = {
    id: orderId,
    totalCents,
    shippingCents,
    contactEmail,
  };

  try {
    const session =
      paymentMethod === 'card'
        ? await createStripeCheckout(orderForPayment, orderItemsForPayment)
        : await createCoinbaseCharge(orderForPayment, orderItemsForPayment);

    db.prepare('UPDATE orders SET payment_provider = ?, payment_reference = ? WHERE id = ?').run(
      paymentMethod === 'card' ? 'stripe' : 'coinbase_commerce',
      session.reference,
      orderId
    );

    res.status(201).json({ orderId, paymentUrl: session.url });
  } catch (err) {
    // Leave the order sitting in pending_payment — the shopper (or an
    // admin) can retry rather than losing the order entirely.
    console.error('Payment session creation failed:', err.message);
    res.status(502).json({
      error: 'We could not start the payment process. Please try again.',
      orderId,
    });
  }
});

module.exports = router;
