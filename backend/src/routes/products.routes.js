const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

function parseProduct(row) {
  return {
    id: row.id,
    slug: row.slug,
    brand: row.brand,
    name: row.name,
    description: row.description,
    priceCents: row.price_cents,
    compareAtCents: row.compare_at_cents,
    category: row.category,
    subcategory: row.subcategory,
    imageUrl: row.image_url,
    sizes: JSON.parse(row.sizes || '[]'),
    colors: JSON.parse(row.colors || '[]'),
    badge: row.badge,
    inStock: !!row.in_stock,
    featured: !!row.featured,
  };
}

// GET /api/products?category=Women&subcategory=Armchairs&search=dress&sort=price_asc&badge=Sale&page=1&limit=24
router.get('/', (req, res) => {
  const { category, subcategory, search, sort, badge } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 24));
  const offset = (page - 1) * limit;

  const where = [];
  const params = {};

  if (category) {
    where.push('category = @category');
    params.category = category;
  }
  if (subcategory) {
    where.push('subcategory = @subcategory');
    params.subcategory = subcategory;
  }
  if (search) {
    where.push('(name LIKE @search OR brand LIKE @search OR description LIKE @search)');
    params.search = `%${search}%`;
  }
  if (badge) {
    where.push('badge = @badge');
    params.badge = badge;
  }
  if (req.query.onSale === 'true') {
    where.push('compare_at_cents IS NOT NULL');
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const sortMap = {
    price_asc: 'price_cents ASC',
    price_desc: 'price_cents DESC',
    newest: 'created_at DESC',
  };
  const orderSql = sortMap[sort] || 'created_at DESC';

  const rows = db
    .prepare(`SELECT * FROM products ${whereSql} ORDER BY ${orderSql} LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit, offset });

  const total = db.prepare(`SELECT COUNT(*) AS count FROM products ${whereSql}`).get(params).count;

  res.json({
    products: rows.map(parseProduct),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});

// GET /api/products/:slug
router.get('/:slug', (req, res) => {
  const row = db.prepare('SELECT * FROM products WHERE slug = ?').get(req.params.slug);
  if (!row) return res.status(404).json({ error: 'Product not found.' });
  res.json({ product: parseProduct(row) });
});

// POST /api/products  (admin only)
router.post('/', requireAdmin, (req, res) => {
  const b = req.body || {};
  if (!b.slug || !b.brand || !b.name || !b.priceCents || !b.category) {
    return res.status(400).json({ error: 'slug, brand, name, priceCents, and category are required.' });
  }

  try {
    const result = db
      .prepare(
        `INSERT INTO products (slug, brand, name, description, price_cents, compare_at_cents, category, subcategory, image_url, sizes, colors, badge, in_stock, featured)
         VALUES (@slug, @brand, @name, @description, @priceCents, @compareAtCents, @category, @subcategory, @imageUrl, @sizes, @colors, @badge, @inStock, @featured)`
      )
      .run({
        slug: b.slug,
        brand: b.brand,
        name: b.name,
        description: b.description || '',
        priceCents: b.priceCents,
        compareAtCents: b.compareAtCents ?? null,
        category: b.category,
        subcategory: b.subcategory ?? null,
        imageUrl: b.imageUrl || '',
        sizes: JSON.stringify(b.sizes || []),
        colors: JSON.stringify(b.colors || []),
        badge: b.badge ?? null,
        inStock: b.inStock === false ? 0 : 1,
        featured: b.featured ? 1 : 0,
      });

    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ product: parseProduct(row) });
  } catch (err) {
    if (String(err).includes('UNIQUE')) {
      return res.status(409).json({ error: 'A product with that slug already exists.' });
    }
    throw err;
  }
});

// PUT /api/products/:id  (admin only) — partial update
router.put('/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const b = req.body || {};
  const merged = {
    slug: b.slug ?? existing.slug,
    brand: b.brand ?? existing.brand,
    name: b.name ?? existing.name,
    description: b.description ?? existing.description,
    price_cents: b.priceCents ?? existing.price_cents,
    compare_at_cents: b.compareAtCents !== undefined ? b.compareAtCents : existing.compare_at_cents,
    category: b.category ?? existing.category,
    subcategory: b.subcategory !== undefined ? b.subcategory : existing.subcategory,
    image_url: b.imageUrl ?? existing.image_url,
    sizes: b.sizes ? JSON.stringify(b.sizes) : existing.sizes,
    colors: b.colors ? JSON.stringify(b.colors) : existing.colors,
    badge: b.badge !== undefined ? b.badge : existing.badge,
    in_stock: b.inStock !== undefined ? (b.inStock ? 1 : 0) : existing.in_stock,
    featured: b.featured !== undefined ? (b.featured ? 1 : 0) : existing.featured,
  };

  db.prepare(
    `UPDATE products SET slug=@slug, brand=@brand, name=@name, description=@description,
     price_cents=@price_cents, compare_at_cents=@compare_at_cents, category=@category, subcategory=@subcategory,
     image_url=@image_url, sizes=@sizes, colors=@colors, badge=@badge, in_stock=@in_stock, featured=@featured
     WHERE id=@id`
  ).run({ ...merged, id: req.params.id });

  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  res.json({ product: parseProduct(row) });
});

// DELETE /api/products/:id  (admin only)
router.delete('/:id', requireAdmin, (req, res) => {
  const result = db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Product not found.' });
  res.json({ ok: true });
});

module.exports = router;
