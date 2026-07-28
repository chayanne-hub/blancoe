const express = require('express');
const db = require('../db');
const { resolveCart, serializeCart } = require('./cart.helpers');

const router = express.Router();

// GET /api/cart
router.get('/', (req, res) => {
  const cart = resolveCart(req, res);
  res.json(serializeCart(cart));
});

// POST /api/cart/items  { productId, size, color, quantity }
router.post('/items', (req, res) => {
  const { productId, size = null, color = null } = req.body || {};
  const quantity = Math.max(1, parseInt(req.body?.quantity, 10) || 1);

  if (!productId) return res.status(400).json({ error: 'productId is required.' });

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  if (!product.in_stock) return res.status(400).json({ error: 'This product is currently out of stock.' });

  const cart = resolveCart(req, res);

  db.prepare(
    `INSERT INTO cart_items (cart_id, product_id, size, color, quantity)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(cart_id, product_id, size, color)
     DO UPDATE SET quantity = quantity + excluded.quantity`
  ).run(cart.id, productId, size, color, quantity);

  res.status(201).json(serializeCart(cart));
});

// PATCH /api/cart/items/:itemId  { quantity }
router.patch('/items/:itemId', (req, res) => {
  const quantity = parseInt(req.body?.quantity, 10);
  if (!Number.isFinite(quantity) || quantity < 1) {
    return res.status(400).json({ error: 'quantity must be a positive integer (use DELETE to remove an item).' });
  }

  const cart = resolveCart(req, res);
  const item = db.prepare('SELECT * FROM cart_items WHERE id = ? AND cart_id = ?').get(req.params.itemId, cart.id);
  if (!item) return res.status(404).json({ error: 'Cart item not found.' });

  db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(quantity, item.id);
  res.json(serializeCart(cart));
});

// DELETE /api/cart/items/:itemId
router.delete('/items/:itemId', (req, res) => {
  const cart = resolveCart(req, res);
  db.prepare('DELETE FROM cart_items WHERE id = ? AND cart_id = ?').run(req.params.itemId, cart.id);
  res.json(serializeCart(cart));
});

// DELETE /api/cart  — empty the whole cart
router.delete('/', (req, res) => {
  const cart = resolveCart(req, res);
  db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cart.id);
  res.json(serializeCart(cart));
});

module.exports = router;
