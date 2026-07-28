# Blancoe Backend

A Node.js + Express API for the Blancoe site: products, cart, checkout,
authentication, order history, and an admin layer. Payments support both
card (via Stripe Checkout) and cryptocurrency (via Coinbase Commerce).

Data is stored in a local SQLite file (`./data/blancoe.db`), created
automatically on first run — there's no separate database server to set up.

## 1. Install & run

```bash
cd backend
npm install
cp .env.example .env
# open .env and fill in real values — see "Configuration" below
npm run seed     # creates an admin account + a few sample products
npm start        # or: npm run dev  (auto-restarts on file changes)
```

The API listens on `http://localhost:4000` by default (`PORT` in `.env`).
Check it's alive:

```bash
curl http://localhost:4000/api/health
```

The seed script creates an admin login:
**admin@blancoe.com / ChangeMe123!** — change that password immediately
in any real deployment (there's no "change password" route yet; update it
directly in the database or re-hash and UPDATE the row).

## 2. Configuration

All config lives in `.env` (copy it from `.env.example`). The important ones:

| Variable | What it's for |
|---|---|
| `JWT_SECRET` | Signs login sessions. Generate a real random value — don't ship the example. |
| `CORS_ORIGIN` | Comma-separated list of frontend origins allowed to call this API from a browser. |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | From your Stripe dashboard — needed for card payments. |
| `COINBASE_COMMERCE_API_KEY` / `COINBASE_COMMERCE_WEBHOOK_SECRET` | From your Coinbase Commerce dashboard — needed for crypto payments. |
| `FRONTEND_URL` | Where shoppers get redirected after paying (success/cancel pages). |

### Why Coinbase Commerce for crypto instead of a wallet integration?

Coinbase Commerce hosts the actual crypto checkout: it generates the
receiving address, shows the shopper a wallet/QR code, watches the
blockchain for confirmations, and converts the order total into whichever
coin they pay with (BTC, ETH, USDC, etc.) at the live rate. This backend
never touches a private key or holds crypto directly — it just creates a
"charge" via their API and waits for a webhook telling it the charge
confirmed. That's deliberately the boring, safe way to do this: rolling
your own wallet-connect / on-chain settlement flow means directly handling
private keys, gas fees, chain reorgs, and price volatility yourselves,
which is a lot of surface area for a first version. If you outgrow Coinbase
Commerce later, `src/utils/payments/coinbase.js` is the one file to replace.

### Webhooks

Both payment providers need to reach your server directly (not through the
frontend) to confirm a payment succeeded — that's what actually flips an
order from `pending_payment` to `paid`. In local development, use the
Stripe CLI (`stripe listen --forward-to localhost:4000/api/webhooks/stripe`)
and [ngrok](https://ngrok.com) or similar for Coinbase Commerce, which
doesn't have a local-forwarding CLI. In production, point each provider's
dashboard at:

- `https://your-api-domain.com/api/webhooks/stripe`
- `https://your-api-domain.com/api/webhooks/coinbase`

## 3. API reference

All request/response bodies are JSON. Auth uses an httpOnly cookie set on
login/register — the frontend just needs to send requests with
`credentials: 'include'` so the browser attaches it.

### Auth
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | — | `{ name, email, password }` |
| POST | `/api/auth/login` | — | `{ email, password }` |
| POST | `/api/auth/logout` | — | clears the session cookie |
| GET | `/api/auth/me` | required | current user |

### Products
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/products` | — | query: `category`, `search`, `sort` (`price_asc`\|`price_desc`\|`newest`), `page`, `limit` |
| GET | `/api/products/:slug` | — | single product |
| POST | `/api/products` | admin | create |
| PUT | `/api/products/:id` | admin | partial update |
| DELETE | `/api/products/:id` | admin | delete |

### Cart
Works for guests too (tracked via a `guest_cart` cookie) — items carry over
automatically into the user's account cart on login/register.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/cart` | current cart + computed totals |
| POST | `/api/cart/items` | `{ productId, size?, color?, quantity? }` |
| PATCH | `/api/cart/items/:itemId` | `{ quantity }` |
| DELETE | `/api/cart/items/:itemId` | remove one line item |
| DELETE | `/api/cart` | empty the cart |

### Checkout
| Method | Path | Notes |
|---|---|---|
| POST | `/api/checkout` | `{ paymentMethod: "card"\|"crypto", shipping: {...}, contactEmail }` → creates an order in `pending_payment` and returns `{ orderId, paymentUrl }`. Redirect the shopper to `paymentUrl`. |

Order status only becomes `paid` once the relevant webhook confirms it —
don't treat checkout's response as "payment succeeded."

### Orders (customer)
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/orders` | required | current user's order history |
| GET | `/api/orders/:id` | required | single order (must belong to requester) |

### Admin
| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/orders?status=paid` | all orders, optional status filter |
| GET | `/api/admin/orders/:id` | any single order |
| PATCH | `/api/admin/orders/:id` | `{ status }` — one of `pending_payment`, `paid`, `fulfilled`, `cancelled`, `refunded` |
| GET | `/api/admin/users` | list users |
| GET | `/api/admin/stats` | revenue, order/user/product counts |

## 4. Project structure

```
backend/
  server.js                    entry point — wires everything together
  src/
    db/
      schema.sql                table definitions
      index.js                  connection + auto-migrate on boot
      seed.js                   sample data (npm run seed)
    middleware/
      auth.js                   attachUser / requireAuth / requireAdmin
    routes/
      auth.routes.js
      products.routes.js
      cart.routes.js
      cart.helpers.js           shared guest/user cart resolution
      checkout.routes.js
      orders.routes.js
      admin.routes.js
      webhooks.routes.js        Stripe + Coinbase Commerce webhook handlers
    utils/
      jwt.js
      payments/
        stripe.js
        coinbase.js
```

## 5. The frontend is served from this same app

All of the site's HTML pages live in `public/` right next to this
`server.js` — `index.html`, `designers.html`, `cart.html`, `checkout.html`,
every category page, all 23 pages total. `server.js` serves them directly
(via `express.static`), so **one deploy of this backend gives you the
whole site** — no second static-hosting service needed.

If you add or change a page later, just drop the updated `.html` file into
`public/` and redeploy. If a specific page ever 404s in production, the
first thing to check is whether its file actually made it into `public/`
in whatever you deployed — that's the most common cause (this is exactly
what happened with `designers.html` in testing: the file was correct, it
just wasn't being served because the server had no static-file handling
at all yet).

Every page already talks to this backend via `window.BLANCOE_API_BASE`,
which defaults to `http://localhost:4000/api`. Once deployed, either:
- set `window.BLANCOE_API_BASE = 'https://your-domain.com/api'` in each
  page (since frontend and backend now share a domain, you can actually
  just use a relative path: `window.BLANCOE_API_BASE = '/api'`), or
- leave it as-is if you're testing locally.

## 6. Known limitations to know about before going live

- No rate limiting on auth routes — add something like `express-rate-limit`
  before this is public.
- No email sending (order confirmations, password resets) — hook in a
  provider like Resend or Postmark when you're ready.
- No password-reset flow yet.
- Shipping is a flat `$0` placeholder (`FLAT_SHIPPING_CENTS` in
  `checkout.routes.js`) — wire in real rates when you have them.
- SQLite is great for getting started and even for many small-to-medium
  stores, but if you expect heavy concurrent write traffic, plan a move to
  Postgres — the `better-sqlite3` calls are the only thing that would need
  swapping out.
