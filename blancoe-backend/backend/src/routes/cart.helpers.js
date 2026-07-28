const { v4: uuidv4 } = require('uuid');
const db = require('../db');

const GUEST_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.COOKIE_SECURE === 'true',
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
};

// Finds (or creates) the cart that belongs to the current request —
// the logged-in user's cart if they're signed in, otherwise a guest cart
// tracked via a random token stored in a cookie.
function resolveCart(req, res) {
  if (req.user) {
    let cart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(req.user.id);
    if (!cart) {
      const result = db.prepare('INSERT INTO carts (user_id) VALUES (?)').run(req.user.id);
      cart = db.prepare('SELECT * FROM carts WHERE id = ?').get(result.lastInsertRowid);
    }
    return cart;
  }

  let guestToken = req.cookies?.guest_cart;
  let cart = guestToken ? db.prepare('SELECT * FROM carts WHERE guest_token = ?').get(guestToken) : null;

  if (!cart) {
    guestToken = uuidv4();
    const result = db.prepare('INSERT INTO carts (guest_token) VALUES (?)').run(guestToken);
    cart = db.prepare('SELECT * FROM carts WHERE id = ?').get(result.lastInsertRowid);
    res.cookie('guest_cart', guestToken, GUEST_COOKIE_OPTS);
  }
  return cart;
}

// Returns the cart with its items joined against live product data (so
// price/name always reflect the current catalog, not what was true when
// the item was added) plus computed totals.
function serializeCart(cart) {
  const rows = db
    .prepare(
      `SELECT ci.id, ci.size, ci.color, ci.quantity,
              p.id AS product_id, p.slug, p.brand, p.name, p.price_cents, p.image_url, p.in_stock
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       WHERE ci.cart_id = ?
       ORDER BY ci.id ASC`
    )
    .all(cart.id);

  const items = rows.map((r) => ({
    itemId: r.id,
    productId: r.product_id,
    slug: r.slug,
    brand: r.brand,
    name: r.name,
    priceCents: r.price_cents,
    imageUrl: r.image_url,
    inStock: !!r.in_stock,
    size: r.size,
    color: r.color,
    quantity: r.quantity,
    lineTotalCents: r.price_cents * r.quantity,
  }));

  const subtotalCents = items.reduce((sum, i) => sum + i.lineTotalCents, 0);

  return { cartId: cart.id, items, subtotalCents, itemCount: items.reduce((n, i) => n + i.quantity, 0) };
}

module.exports = { resolveCart, serializeCart };
