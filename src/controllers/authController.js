const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const db = require('../config/db');

function issueToken(user) {
  return jwt.sign(
    { userID: user.userID, username: user.username, email: user.email, role: user.role },
    process.env.JWT_SECRET || 'development-only-secret',
    { expiresIn: '2h' },
  );
}

function setTokenCookie(res, token) {
  res.cookie('denzo_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 2 * 60 * 60 * 1000,
  });
}

async function register(req, res, next) {
  try {
    const { fname, lname, email, password, pass, passwordConfirmation, passConf } = req.body;
    const chosenPassword = password ?? pass;
    if (!fname || !lname || !email || !chosenPassword || (passwordConfirmation ?? passConf) !== chosenPassword) {
      return res.status(400).json({ error: 'First name, last name, email, and matching passwords are required' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Invalid email' });

    const [existing] = await db.execute('SELECT userID FROM users WHERE email = ?', [email]);
    if (existing.length) return res.status(409).json({ error: 'Email already registered' });

    const passwordHash = await bcrypt.hash(chosenPassword, 12);
    const [result] = await db.execute(
      'INSERT INTO users (username, email, password, role, profile_pic_originalName, profile_pic_id) VALUES (?, ?, ?, ?, ?, ?)',
      [`${fname.trim()} ${lname.trim()}`, email.trim().toLowerCase(), passwordHash, 'patient', 'default_pfp.jpg', 'default_pfp.jpg'],
    );
    return res.status(201).json({ userID: result.insertId, message: 'Account created' });
  } catch (error) {
    return next(error);
  }
}

async function login(req, res, next) {
  try {
    const email = req.body.email ?? req.body.emailLogin;
    const password = req.body.password ?? req.body.passLogin;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

    const [rows] = await db.execute('SELECT * FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    const user = rows[0];
    let valid = false;
    if (user) {
      if (user.password.startsWith('$2y$') || user.password.startsWith('$2a$') || user.password.startsWith('$2b$')) {
        valid = await bcrypt.compare(password, user.password.replace(/^\$2y\$/, '$2a$'));
      } else {
        valid = password === user.password;
      }
    }
    if (!valid) return res.status(401).json({ error: 'Incorrect login information' });
    if (user.status === 'deactivated') {
      return res.status(403).json({ error: 'Your account has been deactivated. Please contact the clinic doctor.' });
    }

    const token = issueToken(user);
    setTokenCookie(res, token);
    return res.json({
      token,
      user: { userID: user.userID, username: user.username, email: user.email, role: user.role, status: user.status || 'active' },
    });
  } catch (error) {
    return next(error);
  }
}

// ---------- Google sign-in ----------

let googleClient;
function getGoogleClient(clientId) {
  if (!googleClient) googleClient = new OAuth2Client(clientId);
  return googleClient;
}

function googleConfig(_req, res) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return res.status(503).json({ error: 'Google sign-in is not configured' });
  return res.json({ clientId });
}

// Google users have no password of their own, but `users.password` is NOT NULL.
// A random bcrypt hash that nobody knows keeps the column filled and blocks password login.
function randomPasswordHash() {
  return bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
}

async function googleLogin(req, res, next) {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ error: 'Google sign-in is not configured' });

    const { credential } = req.body ?? {};
    console.log('[google] 1/3 request received, credential length:', typeof credential === 'string' ? credential.length : 'missing');
    if (typeof credential !== 'string' || !credential) {
      return res.status(400).json({ error: 'Google credential is required' });
    }

    // 1) Verify the ID token with Google (signature, audience, expiry, issuer).
    let payload;
    try {
      const ticket = await getGoogleClient(clientId).verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      return res.status(401).json({ error: 'Google sign-in failed' });
    }
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      return res.status(401).json({ error: 'Google sign-in failed' });
    }
    console.log('[google] 2/3 token verified for', payload.email);
    const sub = payload.sub;
    const email = payload.email.trim().toLowerCase();
    if (email.length > 100) return res.status(400).json({ error: 'Email is too long' });

    let user;
    let isNewUser = false;

    // 2a) Already linked to this Google account -> just log in.
    const [byGoogle] = await db.execute('SELECT * FROM users WHERE google_id = ?', [sub]);
    user = byGoogle[0];

    if (!user) {
      const [byEmail] = await db.execute('SELECT * FROM users WHERE email = ?', [email]);
      const existing = byEmail[0];

      if (existing) {
        // 2b) Email already registered.
        if (existing.role !== 'patient') {
          return res.status(403).json({ error: 'Staff accounts must log in with email and password' });
        }
        if (existing.google_id && existing.google_id !== sub) {
          return res.status(409).json({ error: 'This email is linked to a different Google account' });
        }
        // The app has no email verification, so replace the old password: this stops anyone who
        // pre-registered this email with their own password from keeping access after the link.
        await db.execute('UPDATE users SET google_id = ?, password = ? WHERE userID = ?', [
          sub,
          await randomPasswordHash(),
          existing.userID,
        ]);
        user = { ...existing, google_id: sub };
      } else {
        // 2c) Brand-new person -> register them as a patient.
        const username = (payload.name || email.split('@')[0]).trim().slice(0, 100);
        try {
          const [result] = await db.execute(
            'INSERT INTO users (username, email, google_id, password, role, profile_pic_originalName, profile_pic_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [username, email, sub, await randomPasswordHash(), 'patient', 'default_pfp.jpg', 'default_pfp.jpg'],
          );
          user = { userID: result.insertId, username, email, role: 'patient' };
          isNewUser = true;
        } catch (error) {
          if (error.code !== 'ER_DUP_ENTRY') throw error;
          // Two requests raced (e.g. double click). Use the row the other request created.
          const [again] = await db.execute('SELECT * FROM users WHERE google_id = ?', [sub]);
          user = again[0];
          if (!user) return res.status(409).json({ error: 'Please try again' });
        }
      }
    }
    console.log('[google] 3/3 database step done, userID', user.userID, 'isNewUser', isNewUser);
    if (user.status === 'deactivated') {
      return res.status(403).json({ error: 'Your account has been deactivated. Please contact the clinic doctor.' });
    }
    // 3) Same session as a normal login.
    const token = issueToken(user);
    setTokenCookie(res, token);
    return res.json({
      token,
      user: { userID: user.userID, username: user.username, email: user.email, role: user.role, status: user.status || 'active' },
      isNewUser,
    });
  } catch (error) {
    return next(error);
  }
}

function logout(_req, res) {
  res.clearCookie('denzo_token');
  res.status(204).end();
}

function status(req, res) {
  res.json({ authenticated: true, user: req.user });
}

module.exports = { register, login, logout, status, googleConfig, googleLogin };
