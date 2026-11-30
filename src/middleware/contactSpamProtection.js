const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 5;
const requestsByIp = new Map();

function contactSpamProtection(req, res, next) {
  const honeypot = typeof req.body.website === 'string' ? req.body.website.trim() : '';
  if (honeypot) return res.status(400).json({ error: 'Unable to send your message' });

  const now = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const current = requestsByIp.get(ip);

  if (!current || now - current.startedAt >= WINDOW_MS) {
    requestsByIp.set(ip, { startedAt: now, count: 1 });
  } else {
    current.count += 1;
    if (current.count > MAX_REQUESTS) {
      return res.status(429).json({ error: 'Too many messages. Please try again later.' });
    }
  }

  if (requestsByIp.size > 1000) {
    for (const [key, entry] of requestsByIp) {
      if (now - entry.startedAt >= WINDOW_MS) requestsByIp.delete(key);
    }
  }

  return next();
}

module.exports = { contactSpamProtection };
