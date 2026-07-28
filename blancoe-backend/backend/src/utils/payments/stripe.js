const Stripe = require('stripe');

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

// Creates a Stripe Checkout Session for the given order and returns the
// URL to redirect the shopper to. Stripe hosts the actual card entry form —
// this backend never sees or stores card numbers.
async function createStripeCheckout(order, items) {
  if (!stripe) {
    throw new Error('Stripe is not configured. Set STRIPE_SECRET_KEY in .env.');
  }

  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: items.map((item) => ({
      quantity: item.quantity,
      price_data: {
        currency: 'usd',
        unit_amount: item.priceCentsSnapshot,
        product_data: { name: item.nameSnapshot },
      },
    })),
    shipping_options: order.shippingCents
      ? [
          {
            shipping_rate_data: {
              type: 'fixed_amount',
              fixed_amount: { amount: order.shippingCents, currency: 'usd' },
              display_name: 'Shipping',
            },
          },
        ]
      : undefined,
    customer_email: order.contactEmail,
    metadata: { orderId: String(order.id) },
    success_url: `${frontendUrl}/order-confirmation.html?order=${order.id}`,
    cancel_url: `${frontendUrl}/checkout.html?order=${order.id}&cancelled=1`,
  });

  return { url: session.url, reference: session.id };
}

// Verifies a Stripe webhook signature and parses the event.
// Throws if the signature doesn't check out — never trust a webhook body
// without verifying it came from Stripe.
function constructStripeEvent(rawBody, signature) {
  if (!stripe) throw new Error('Stripe is not configured.');
  return stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
}

module.exports = { createStripeCheckout, constructStripeEvent };
