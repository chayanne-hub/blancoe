const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET;
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

if (!SECRET || SECRET === 'change-this-to-a-long-random-string') {
  console.warn(
    '[warning] JWT_SECRET is missing or still set to the example value. ' +
    'Set a real random secret in your .env before deploying this anywhere real.'
  );
}

function signToken(payload) {
  return jwt.sign(payload, SECRET || 'dev-only-insecure-secret', { expiresIn: EXPIRES_IN });
}

function verifyToken(token) {
  return jwt.verify(token, SECRET || 'dev-only-insecure-secret');
}

module.exports = { signToken, verifyToken };
