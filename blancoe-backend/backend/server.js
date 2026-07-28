require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');

const { attachUser } = require('./src/middleware/auth');

const authRoutes = require('./src/routes/auth.routes');
const productsRoutes = require('./src/routes/products.routes');
const cartRoutes = require('./src/routes/cart.routes');
const checkoutRoutes = require('./src/routes/checkout.routes');
const ordersRoutes = require('./src/routes/orders.routes');
const adminRoutes = require('./src/routes/admin.routes');
const webhookRoutes = require('./src/routes/webhooks.routes');

const app = express();

const allowedOrigins = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
app.use(
  cors({
    origin: allowedOrigins.length ? allowedOrigins : true,
    credentials: true, // required so the browser will send/receive the auth cookie
  })
);

// Stripe and Coinbase Commerce both verify webhook signatures against the
// EXACT raw request bytes, so those two routes must skip JSON body-parsing.
// They're wired up here, before express.json(), so they receive the raw
// buffer instead of a parsed object. Every other route gets JSON as normal.
app.use('/api/webhooks/stripe', express.raw({ type: 'application/json' }));
app.use('/api/webhooks/coinbase', express.raw({ type: 'application/json' }));
app.use('/api/webhooks', webhookRoutes);

app.use(express.json());
app.use(cookieParser());
app.use(attachUser);

app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.use('/api/auth', authRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/admin', adminRoutes);

// 404 for anything under /api that didn't match a route above
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

// Centralized error handler — keeps stack traces out of API responses
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our end.' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Blancoe API listening on http://localhost:${PORT}`);
});
