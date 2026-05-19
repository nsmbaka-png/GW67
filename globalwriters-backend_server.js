// ============================================================
//  GLOBAL WRITERS — Main Server
//  Stack: Node.js + Express + MySQL
//  Author: Global Writers
// ============================================================

const express       = require('express');
const cors          = require('cors');
const helmet        = require('helmet');
const morgan        = require('morgan');
const rateLimit     = require('express-rate-limit');
const path          = require('path');
require('dotenv').config();

const app = express();

// ── MIDDLEWARE ──────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || '*' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Rate limiter — max 100 requests per 15 min per IP
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { success: false, message: 'Too many requests. Please try again later.' }
});
app.use('/api/', limiter);

// Stricter limiter for auth routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many login attempts. Please try again in 15 minutes.' }
});

// ── SERVE FRONTEND ──────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── ROUTES ──────────────────────────────────────────────────
const authRoutes    = require('./routes/auth');
const taskRoutes    = require('./routes/tasks');
const userRoutes    = require('./routes/users');
const paymentRoutes = require('./routes/payments');
const adminRoutes   = require('./routes/admin');

app.use('/api/auth',     authLimiter, authRoutes);
app.use('/api/tasks',    taskRoutes);
app.use('/api/users',    userRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin',    adminRoutes);

// ── HEALTH CHECK ────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'Global Writers API is running',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// ── CATCH-ALL — serve frontend for any unmatched route ──────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── GLOBAL ERROR HANDLER ────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('❌ Error:', err.message);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error'
  });
});

// ── START SERVER ────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Global Writers server running on port ${PORT}`);
  console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;
