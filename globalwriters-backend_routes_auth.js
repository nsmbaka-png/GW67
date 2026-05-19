// ============================================================
//  GLOBAL WRITERS — Auth Routes
//  POST /api/auth/register
//  POST /api/auth/login
//  POST /api/auth/forgot-password
//  POST /api/auth/reset-password
// ============================================================

const router  = require('express').Router();
const bcrypt  = require('bcrypt');
const jwt     = require('jsonwebtoken');
const crypto  = require('crypto');
const db      = require('../config/db');
const mailer  = require('../config/mailer');

// ── REGISTER ─────────────────────────────────────────────────
router.post('/register', async (req, res) => {
  try {
    const { first_name, last_name, username, email, phone, password, subject } = req.body;

    // Validate required fields
    if (!first_name || !last_name || !username || !email || !phone || !password) {
      return res.status(400).json({ success: false, message: 'All fields are required.' });
    }

    // Check if username or email already exists
    const [existing] = await db.query(
      'SELECT id FROM users WHERE username = ? OR email = ?', [username, email]
    );
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: 'Username or email already in use.' });
    }

    // Hash password
    const password_hash = await bcrypt.hash(password, 10);

    // Insert user
    const [result] = await db.query(
      `INSERT INTO users (first_name, last_name, username, email, phone, password_hash, subject, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [first_name, last_name, username, email.toLowerCase(), phone, password_hash, subject || null]
    );

    // Send welcome email
    await mailer.sendWelcome({ first_name, email });

    // Notify admin
    await mailer.notifyAdmin({
      subject: 'New Writer Registration',
      message: `${first_name} ${last_name} (${email}) just registered on Global Writers.`
    });

    res.status(201).json({
      success: true,
      message: 'Account created! An admin will activate your account shortly. Check your email.'
    });

  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, message: 'Registration failed. Please try again.' });
  }
});

// ── LOGIN ─────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username and password are required.' });
    }

    // Find user by username or email
    const [rows] = await db.query(
      'SELECT * FROM users WHERE username = ? OR email = ?',
      [username, username.toLowerCase()]
    );

    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }

    const user = rows[0];

    // Check password
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }

    // Check account status
    if (user.status === 'pending') {
      return res.status(403).json({ success: false, message: 'Your account is pending activation. Please wait for admin approval.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ success: false, message: 'Your account has been suspended. Contact support.' });
    }

    // Generate JWT
    const token = jwt.sign(
      { id: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        id:         user.id,
        first_name: user.first_name,
        last_name:  user.last_name,
        username:   user.username,
        email:      user.email,
        role:       user.role,
        balance:    user.balance
      }
    });

  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'Login failed. Please try again.' });
  }
});

// ── FORGOT PASSWORD ──────────────────────────────────────────
router.post('/forgot-password', async (req, res) => {
  try {
    const { identifier } = req.body; // email or username

    if (!identifier) {
      return res.status(400).json({ success: false, message: 'Please provide your email or username.' });
    }

    const [rows] = await db.query(
      'SELECT * FROM users WHERE email = ? OR username = ?',
      [identifier.toLowerCase(), identifier]
    );

    // Always return success to prevent user enumeration
    if (rows.length === 0) {
      return res.json({ success: true, message: 'If that account exists, reset instructions have been sent.' });
    }

    const user = rows[0];
    const token   = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours

    await db.query(
      'UPDATE users SET reset_token = ?, reset_expires = ? WHERE id = ?',
      [token, expires, user.id]
    );

    const resetLink = `${process.env.FRONTEND_URL}/reset-password?token=${token}`;
    await mailer.sendPasswordReset({ email: user.email, first_name: user.first_name, resetLink });

    res.json({ success: true, message: 'Reset instructions sent to your email and WhatsApp.' });

  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
});

// ── RESET PASSWORD ───────────────────────────────────────────
router.post('/reset-password', async (req, res) => {
  try {
    const { token, password } = req.body;

    if (!token || !password) {
      return res.status(400).json({ success: false, message: 'Token and new password are required.' });
    }

    const [rows] = await db.query(
      'SELECT * FROM users WHERE reset_token = ? AND reset_expires > NOW()',
      [token]
    );

    if (rows.length === 0) {
      return res.status(400).json({ success: false, message: 'Reset link is invalid or has expired.' });
    }

    const password_hash = await bcrypt.hash(password, 10);
    await db.query(
      'UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?',
      [password_hash, rows[0].id]
    );

    res.json({ success: true, message: 'Password reset successfully. You can now log in.' });

  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
});

module.exports = router;
