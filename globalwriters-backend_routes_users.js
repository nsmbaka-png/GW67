// ============================================================
//  GLOBAL WRITERS — Users Routes
//  GET  /api/users/me              - Get own profile
//  PUT  /api/users/me              - Update own profile
//  GET  /api/users/me/tasks        - Writer's assigned tasks
//  GET  /api/users/me/notifications - Writer's notifications
//  PUT  /api/users/me/notifications/read - Mark all read
// ============================================================

const router = require('express').Router();
const bcrypt = require('bcrypt');
const db     = require('../config/db');
const { protect } = require('../middleware/auth');

// ── GET OWN PROFILE ──────────────────────────────────────────
router.get('/me', protect, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT id, first_name, last_name, username, email, phone,
              subject, role, status, balance, created_at
       FROM users WHERE id = ?`,
      [req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ success: false, message: 'User not found.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch profile.' });
  }
});

// ── UPDATE PROFILE ────────────────────────────────────────────
router.put('/me', protect, async (req, res) => {
  try {
    const { first_name, last_name, phone, subject, current_password, new_password } = req.body;

    // If changing password, verify current one first
    if (new_password) {
      if (!current_password) {
        return res.status(400).json({ success: false, message: 'Current password is required to set a new password.' });
      }
      const [rows] = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
      const valid  = await bcrypt.compare(current_password, rows[0].password_hash);
      if (!valid) return res.status(401).json({ success: false, message: 'Current password is incorrect.' });

      const hash = await bcrypt.hash(new_password, 10);
      await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    }

    await db.query(
      `UPDATE users SET
        first_name = COALESCE(?, first_name),
        last_name  = COALESCE(?, last_name),
        phone      = COALESCE(?, phone),
        subject    = COALESCE(?, subject)
       WHERE id = ?`,
      [first_name || null, last_name || null, phone || null, subject || null, req.user.id]
    );

    res.json({ success: true, message: 'Profile updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update profile.' });
  }
});

// ── WRITER DASHBOARD SUMMARY ──────────────────────────────────
router.get('/me/dashboard', protect, async (req, res) => {
  try {
    const id = req.user.id;

    const [[user]]           = await db.query('SELECT balance FROM users WHERE id = ?', [id]);
    const [[taskStats]]      = await db.query(
      `SELECT
        COUNT(CASE WHEN status='assigned'  THEN 1 END) AS active_tasks,
        COUNT(CASE WHEN status='submitted' THEN 1 END) AS pending_review,
        COUNT(CASE WHEN status='approved'  THEN 1 END) AS completed_tasks
       FROM tasks WHERE assigned_to = ?`, [id]
    );
    const [[earningsTotal]]  = await db.query(
      `SELECT COALESCE(SUM(amount),0) AS total_earned
       FROM payments WHERE user_id = ? AND type='earning' AND status='completed'`, [id]
    );
    const [recentPayments]   = await db.query(
      `SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`, [id]
    );
    const [notifications]    = await db.query(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`, [id]
    );

    res.json({
      success: true,
      data: {
        balance:        user.balance,
        total_earned:   earningsTotal.total_earned,
        active_tasks:   taskStats.active_tasks,
        pending_review: taskStats.pending_review,
        completed:      taskStats.completed_tasks,
        recent_payments: recentPayments,
        notifications
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load dashboard.' });
  }
});

// ── MY TASKS ─────────────────────────────────────────────────
router.get('/me/tasks', protect, async (req, res) => {
  try {
    const [tasks] = await db.query(
      `SELECT * FROM tasks WHERE assigned_to = ? ORDER BY created_at DESC`, [req.user.id]
    );
    res.json({ success: true, data: tasks });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch tasks.' });
  }
});

// ── NOTIFICATIONS ─────────────────────────────────────────────
router.get('/me/notifications', protect, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch notifications.' });
  }
});

// ── MARK NOTIFICATIONS READ ───────────────────────────────────
router.put('/me/notifications/read', protect, async (req, res) => {
  try {
    await db.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update notifications.' });
  }
});

module.exports = router;
