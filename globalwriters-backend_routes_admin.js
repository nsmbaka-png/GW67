// ============================================================
//  GLOBAL WRITERS — Admin Routes
//  GET  /api/admin/dashboard        - Admin overview stats
//  GET  /api/admin/users            - List all users
//  PUT  /api/admin/users/:id/status - Activate/suspend user
//  GET  /api/admin/tasks            - All tasks
//  GET  /api/admin/payments         - All payments
//  GET  /api/admin/bids/:taskId     - Bids on a task
// ============================================================

const router = require('express').Router();
const db     = require('../config/db');
const mailer = require('../config/mailer');
const { protect, restrict } = require('../middleware/auth');

// All admin routes require login + admin role
router.use(protect, restrict('admin'));

// ── ADMIN DASHBOARD ──────────────────────────────────────────
router.get('/dashboard', async (req, res) => {
  try {
    const [[userStats]] = await db.query(`
      SELECT
        COUNT(*)                                          AS total_users,
        COUNT(CASE WHEN status='active'    THEN 1 END)   AS active_users,
        COUNT(CASE WHEN status='pending'   THEN 1 END)   AS pending_users,
        COUNT(CASE WHEN status='suspended' THEN 1 END)   AS suspended_users
      FROM users WHERE role = 'writer'
    `);

    const [[taskStats]] = await db.query(`
      SELECT
        COUNT(*)                                             AS total_tasks,
        COUNT(CASE WHEN status='open'       THEN 1 END)     AS open_tasks,
        COUNT(CASE WHEN status='assigned'   THEN 1 END)     AS assigned_tasks,
        COUNT(CASE WHEN status='submitted'  THEN 1 END)     AS pending_review,
        COUNT(CASE WHEN status='approved'   THEN 1 END)     AS approved_tasks
      FROM tasks
    `);

    const [[payStats]] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN type='earning'    AND status='completed' THEN amount END), 0) AS total_paid_out,
        COALESCE(SUM(CASE WHEN type='withdrawal' AND status='pending'   THEN amount END), 0) AS pending_withdrawals,
        COUNT(CASE WHEN type='withdrawal' AND status='pending' THEN 1 END)                   AS withdrawal_requests
      FROM payments
    `);

    const [recentUsers] = await db.query(`
      SELECT id, first_name, last_name, email, phone, status, created_at
      FROM users WHERE role = 'writer'
      ORDER BY created_at DESC LIMIT 5
    `);

    const [pendingSubmissions] = await db.query(`
      SELECT t.id, t.title, t.amount, u.username AS writer,
             s.submitted_at, s.file_url
      FROM submissions s
      JOIN tasks t ON s.task_id = t.id
      JOIN users u ON s.writer_id = u.id
      WHERE s.status = 'pending'
      ORDER BY s.submitted_at ASC
    `);

    res.json({
      success: true,
      data: {
        users:               userStats,
        tasks:               taskStats,
        payments:            payStats,
        recent_users:        recentUsers,
        pending_submissions: pendingSubmissions
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to load admin dashboard.' });
  }
});

// ── LIST ALL USERS ────────────────────────────────────────────
router.get('/users', async (req, res) => {
  try {
    const { status, role, search } = req.query;
    let query = `
      SELECT id, first_name, last_name, username, email, phone,
             subject, role, status, balance, created_at
      FROM users WHERE 1=1
    `;
    const params = [];

    if (status) { query += ' AND status = ?'; params.push(status); }
    if (role)   { query += ' AND role = ?';   params.push(role); }
    if (search) {
      query += ' AND (username LIKE ? OR email LIKE ? OR first_name LIKE ? OR last_name LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s);
    }

    query += ' ORDER BY created_at DESC';
    const [users] = await db.query(query, params);
    res.json({ success: true, count: users.length, data: users });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch users.' });
  }
});

// ── ACTIVATE / SUSPEND USER ───────────────────────────────────
router.put('/users/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['active', 'suspended', 'pending'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status.' });
    }

    const [users] = await db.query('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (users.length === 0) return res.status(404).json({ success: false, message: 'User not found.' });

    await db.query('UPDATE users SET status = ? WHERE id = ?', [status, req.params.id]);

    // Send email on activation
    if (status === 'active') {
      await mailer.sendActivation({
        first_name: users[0].first_name,
        email:      users[0].email
      });
    }

    res.json({ success: true, message: `User ${status} successfully.` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to update user status.' });
  }
});

// ── ALL TASKS ─────────────────────────────────────────────────
router.get('/tasks', async (req, res) => {
  try {
    const { status } = req.query;
    let query = `
      SELECT t.*, u.username AS posted_by_name,
             a.username AS assigned_to_name
      FROM tasks t
      JOIN users u ON t.posted_by = u.id
      LEFT JOIN users a ON t.assigned_to = a.id
      WHERE 1=1
    `;
    const params = [];
    if (status) { query += ' AND t.status = ?'; params.push(status); }
    query += ' ORDER BY t.created_at DESC';

    const [tasks] = await db.query(query, params);
    res.json({ success: true, count: tasks.length, data: tasks });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch tasks.' });
  }
});

// ── BIDS ON A TASK ────────────────────────────────────────────
router.get('/bids/:taskId', async (req, res) => {
  try {
    const [bids] = await db.query(`
      SELECT b.*, u.first_name, u.last_name, u.username,
             u.subject, u.balance,
             COUNT(t2.id) AS completed_tasks
      FROM bids b
      JOIN users u ON b.writer_id = u.id
      LEFT JOIN tasks t2 ON t2.assigned_to = u.id AND t2.status = 'approved'
      WHERE b.task_id = ?
      GROUP BY b.id
      ORDER BY b.created_at ASC
    `, [req.params.taskId]);
    res.json({ success: true, data: bids });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch bids.' });
  }
});

// ── ALL PAYMENTS ──────────────────────────────────────────────
router.get('/payments', async (req, res) => {
  try {
    const { type, status } = req.query;
    let query = `
      SELECT p.*, u.username, u.first_name, u.last_name,
             t.title AS task_title
      FROM payments p
      JOIN users u ON p.user_id = u.id
      LEFT JOIN tasks t ON p.task_id = t.id
      WHERE 1=1
    `;
    const params = [];
    if (type)   { query += ' AND p.type = ?';   params.push(type); }
    if (status) { query += ' AND p.status = ?'; params.push(status); }
    query += ' ORDER BY p.created_at DESC LIMIT 100';

    const [payments] = await db.query(query, params);
    res.json({ success: true, count: payments.length, data: payments });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch payments.' });
  }
});

// ── SEND BULK NOTIFICATION ────────────────────────────────────
router.post('/notify', async (req, res) => {
  try {
    const { message, target } = req.body; // target: 'all' | 'active'
    if (!message) return res.status(400).json({ success: false, message: 'Message is required.' });

    let query = `SELECT id FROM users WHERE role = 'writer'`;
    if (target === 'active') query += ` AND status = 'active'`;

    const [users] = await db.query(query);

    const notifications = users.map(u => [u.id, message]);
    if (notifications.length > 0) {
      await db.query(
        'INSERT INTO notifications (user_id, message) VALUES ?',
        [notifications]
      );
    }

    res.json({ success: true, message: `Notification sent to ${notifications.length} writers.` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to send notifications.' });
  }
});

module.exports = router;
