-- Blancoe backend schema (SQLite)

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  is_admin      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT NOT NULL UNIQUE,
  brand        TEXT NOT NULL,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  price_cents  INTEGER NOT NULL,
  compare_at_cents INTEGER,              -- original price, for sale items (nullable)
  category     TEXT NOT NULL,            -- e.g. Women, Men, Accessories, Art, Books, Decor
  subcategory  TEXT,                     -- finer-grained tag within a category, e.g. "Armchairs" within "Living" (nullable — not every category needs one)
  image_url    TEXT NOT NULL DEFAULT '',
  sizes        TEXT NOT NULL DEFAULT '[]',   -- JSON array, e.g. ["IT 36","IT 38","IT 40"]
  colors       TEXT NOT NULL DEFAULT '[]',   -- JSON array of { "name": "Black", "hex": "#000000" }
  badge        TEXT,                     -- e.g. "New", "Exclusive", "Sale" (nullable)
  in_stock     INTEGER NOT NULL DEFAULT 1,
  featured     INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS carts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
  guest_token TEXT UNIQUE,               -- set when there's no logged-in user yet
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cart_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  cart_id    INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  size       TEXT,
  color      TEXT,
  quantity   INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(cart_id, product_id, size, color)
);

CREATE TABLE IF NOT EXISTS orders (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER REFERENCES users(id),
  status             TEXT NOT NULL DEFAULT 'pending_payment',  -- pending_payment, paid, fulfilled, cancelled, refunded
  payment_method     TEXT NOT NULL DEFAULT 'card',  -- card, crypto
  payment_provider   TEXT,                          -- stripe, coinbase_commerce
  payment_reference  TEXT,                          -- Stripe session id / Coinbase charge id
  subtotal_cents     INTEGER NOT NULL,
  shipping_cents     INTEGER NOT NULL DEFAULT 0,
  total_cents        INTEGER NOT NULL,
  shipping_name      TEXT NOT NULL,
  shipping_address1  TEXT NOT NULL,
  shipping_address2  TEXT,
  shipping_city       TEXT NOT NULL,
  shipping_state      TEXT,
  shipping_zip         TEXT NOT NULL,
  shipping_country      TEXT NOT NULL,
  contact_email          TEXT NOT NULL,
  created_at             TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at                TEXT
);

CREATE TABLE IF NOT EXISTS order_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id       INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id     INTEGER NOT NULL REFERENCES products(id),
  name_snapshot  TEXT NOT NULL,
  price_cents_snapshot INTEGER NOT NULL,
  size           TEXT,
  color          TEXT,
  quantity       INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_subcategory ON products(subcategory);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON cart_items(cart_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
