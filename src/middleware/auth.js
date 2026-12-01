const jwt = require('jsonwebtoken');
const db = require('../config/db');

function getToken(req) {
  const header = req.get('authorization');
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return req.cookies.denzo_token;
}

async function getAuthenticatedUser(req, res) {
  const token = getToken(req);
  if (!token) return { status: 401, error: 'Authentication required' };

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET || 'development-only-secret');
  } catch {
    return { status: 401, error: 'Invalid or expired token' };
  }

  try {
    const [rows] = await db.execute('SELECT userID, username, email, role, status FROM users WHERE userID = ?', [payload.userID]);
    const user = rows[0];
    if (!user) return { status: 401, error: 'Account not found' };
    if (user.status === 'deactivated') {
      res.clearCookie('denzo_token');
      return { status: 403, error: 'Account is deactivated' };
    }
    return { user: { userID: user.userID, username: user.username, email: user.email, role: user.role, status: user.status || 'active' } };
  } catch (error) {
    if (error.code === 'ER_BAD_FIELD_ERROR') {
      return { user: payload };
    }
    throw error;
  }
}

async function authenticate(req, res, next) {
  try {
    const result = await getAuthenticatedUser(req, res);
    if (!result.user) return res.status(result.status).json({ error: result.error });
    req.user = result.user;
    return next();
  } catch (error) {
    return next(error);
  }
}

function allowRoles(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}

module.exports = { authenticate, allowRoles, getAuthenticatedUser };
