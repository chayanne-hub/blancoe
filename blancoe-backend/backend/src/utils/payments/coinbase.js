const crypto = require('crypto');

const API_BASE = 'https://api.commerce.coinbase.com';

// Creates a Coinbase Commerce "charge" for the given order and returns the
// hosted checkout URL. Coinbase Commerce handles everything crypto-specific:
// generating the receiving address, showing the wallet/QR code, watching
// the blockchain for confirmations, and converting the USD order total into
// whichever coin the shopper chooses (BTC, ETH, USDC, etc.) at the live rate.
// This backend never holds a wallet, a private key, or any crypto directly —
// funds settle to whatever payout method is configured in the Coinbase
// Commerce dashboard.
async function createCoinbaseCharge(order, items) {
  const apiKey = process.env.COINBASE_COMMERCE_API_KEY;
  if (!apiKey) {
    throw new Error('Coinbase Commerce is not configured. Set COINBASE_COMMERCE_API_KEY in .env.');
  }

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const totalUsd = (order.totalCents / 100).toFixed(2);

  const response = await fetch(`${API_BASE}/charges`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CC-Api-Key': apiKey,
      'X-CC-Version': '2018-03-22',
    },
    body: JSON.stringify({
      name: `Blancoe order #${order.id}`,
      description: items.map((i) => `${i.quantity}x ${i.nameSnapshot}`).join(', '),
      pricing_type: 'fixed_price',
      local_price: { amount: totalUsd, currency: 'USD' },
      metadata: { orderId: String(order.id) },
      redirect_url: `${frontendUrl}/order-confirmation.html?order=${order.id}`,
      cancel_url: `${frontendUrl}/checkout.html?order=${order.id}&cancelled=1`,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Coinbase Commerce error (${response.status}): ${detail}`);
  }

  const data = await response.json();
  return { url: data.data.hosted_url, reference: data.data.code };
}

// Verifies a Coinbase Commerce webhook signature (HMAC-SHA256 over the raw
// request body) before trusting anything in it.
function verifyCoinbaseSignature(rawBody, signatureHeader) {
  const secret = process.env.COINBASE_COMMERCE_WEBHOOK_SECRET;
  if (!secret) throw new Error('Coinbase Commerce webhook secret is not configured.');

  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = Buffer.from(signatureHeader || '', 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (provided.length !== expectedBuf.length || !crypto.timingSafeEqual(provided, expectedBuf)) {
    throw new Error('Invalid Coinbase Commerce webhook signature.');
  }
}

module.exports = { createCoinbaseCharge, verifyCoinbaseSignature };
