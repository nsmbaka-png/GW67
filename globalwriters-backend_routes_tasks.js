// ============================================================
//  GLOBAL WRITERS — Tasks Routes
//  GET    /api/tasks          - List open tasks
//  GET    /api/tasks/:id      - Get single task
//  POST   /api/tasks          - Admin: post new task
//  POST   /api/tasks/:id/bid  - Writer: place bid
//  PUT    /api/tasks/:id      - Admin: update task
//  DELETE /api/tasks/:id      - Admin: delete task
// ============================================================

const router = require('express').Router();
const db     = require('../config/db');
const { protect, restrict } = require('../middleware/auth');

// ── LIST OPEN TASKS ──────────────────────────────────────────
router.get('/', protect, async (req, res) => {
  try {
    const { subject, status } = req.query;
    let query = `
      SELECT t.*, u.username AS posted_by_username
      FROM tasks t
      JOIN users u ON t.posted_by = u.id
      WHERE 1=1
    `;
    const params = [];

    if (subject) { query += ' AND t.subject = ?'; params.push(subject); }

    // Writers only see open tasks; admins see all
    if (req.user.role === 'writer') {
      query += ' AND t.status = "open"';
    } else if (status) {
      query += ' AND t.status = ?'; params.push(status);
    }

    query += ' ORDER BY t.created_at DESC';

    const [tasks] = await db.query(query, params);
    res.json({ success: true, count: tasks.length, data: tasks });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch tasks.' });
  }
});

// ── GET SINGLE TASK ──────────────────────────────────────────
router.get('/:id', protect, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT t.*, u.username AS posted_by_username,
              a.username AS assigned_to_username
       FROM tasks t
       JOIN users u ON t.posted_by = u.id
       LEFT JOIN users a ON t.assigned_to = a.id
       WHERE t.id = ?`, [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ success: false, message: 'Task not found.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch task.' });
  }
});

// ── POST NEW TASK (admin only) ───────────────────────────────
router.post('/', protect, restrict('admin'), async (req, res) => {
  try {
    const { title, description, subject, pages, amount, deadline, instructions } = req.body;
    if (!title || !description || !subject || !amount || !deadline) {
      return res.status(400).json({ success: false, message: 'All required fields must be filled.' });
    }
    const [result] = await db.query(
      `INSERT INTO tasks (title, description, subject, pages, amount, deadline, instructions, posted_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [title, description, subject, pages || 1, amount, deadline, instructions || null, req.user.id]
    );
    res.status(201).json({ success: true, message: 'Task posted.', task_id: result.insertId });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to post task.' });
  }
});

// ── PLACE BID ────────────────────────────────────────────────
router.post('/:id/bid', protect, restrict('writer'), async (req, res) => {
  try {
    const taskId = req.params.id;
    const writerId = req.user.id;

    // Check task is open
    const [tasks] = await db.query('SELECT * FROM tasks WHERE id = ? AND status = "open"', [taskId]);
    if (tasks.length === 0) return res.status(404).json({ success: false, message: 'Task is not available for bidding.' });

    // Check writer hasn't already bid on another task today
    const [todayBids] = await db.query(
      `SELECT b.id FROM bids b
       JOIN tasks t ON b.task_id = t.id
       WHERE b.writer_id = ? AND DATE(b.created_at) = CURDATE() AND b.status = 'accepted'`,
      [writerId]
    );
    if (todayBids.length > 0) {
      return res.status(400).json({ success: false, message: 'You already have an assigned task today. Complete it first.' });
    }

    // Insert bid
    await db.query(
      'INSERT INTO bids (task_id, writer_id, message) VALUES (?, ?, ?)',
      [taskId, writerId, req.body.message || null]
    );

    res.status(201).json({ success: true, message: 'Bid placed successfully. Wait for admin assignment.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, message: 'You have already bid on this task.' });
    }
    res.status(500).json({ success: false, message: 'Failed to place bid.' });
  }
});

// ── ASSIGN TASK (admin only) ─────────────────────────────────
router.put('/:id/assign', protect, restrict('admin'), async (req, res) => {
  try {
    const { writer_id } = req.body;
    await db.query(
      'UPDATE tasks SET status = "assigned", assigned_to = ? WHERE id = ?',
      [writer_id, req.params.id]
    );
    await db.query(
      'UPDATE bids SET status = "accepted" WHERE task_id = ? AND writer_id = ?',
      [req.params.id, writer_id]
    );
    // Notify writer
    await db.query(
      'INSERT INTO notifications (user_id, message) VALUES (?, ?)',
      [writer_id, `You have been assigned a new task. Login to view and start working.`]
    );
    res.json({ success: true, message: 'Task assigned successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to assign task.' });
  }
});

// ── SUBMIT TASK (writer) ─────────────────────────────────────
router.post('/:id/submit', protect, restrict('writer'), async (req, res) => {
  try {
    const { file_url, notes } = req.body;
    if (!file_url) return res.status(400).json({ success: false, message: 'File URL is required.' });

    await db.query(
      'INSERT INTO submissions (task_id, writer_id, file_url, notes) VALUES (?, ?, ?, ?)',
      [req.params.id, req.user.id, file_url, notes || null]
    );
    await db.query('UPDATE tasks SET status = "submitted" WHERE id = ?', [req.params.id]);

    res.json({ success: true, message: 'Task submitted successfully. Awaiting review.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to submit task.' });
  }
});

// ── APPROVE SUBMISSION (admin only) ─────────────────────────
router.put('/:id/approve', protect, restrict('admin'), async (req, res) => {
  try {
    const [tasks] = await db.query('SELECT * FROM tasks WHERE id = ?', [req.params.id]);
    if (tasks.length === 0) return res.status(404).json({ success: false, message: 'Task not found.' });

    const task = tasks[0];

    // Update submission and task
    await db.query(
      'UPDATE submissions SET status = "approved", reviewed_at = NOW() WHERE task_id = ?',
      [task.id]
    );
    await db.query('UPDATE tasks SET status = "approved" WHERE id = ?', [task.id]);

    // Credit writer's balance
    await db.query(
      'UPDATE users SET balance = balance + ? WHERE id = ?',
      [task.amount, task.assigned_to]
    );

    // Record earning
    await db.query(
      `INSERT INTO payments (user_id, task_id, type, amount, phone, status)
       SELECT ?, ?, 'earning', ?, phone, 'completed' FROM users WHERE id = ?`,
      [task.assigned_to, task.id, task.amount, task.assigned_to]
    );

    // Notify writer
    await db.query(
      'INSERT INTO notifications (user_id, message) VALUES (?, ?)',
      [task.assigned_to, `Your submission has been approved! Ksh ${task.amount} has been added to your balance.`]
    );

    res.json({ success: true, message: `Task approved. Ksh ${task.amount} credited to writer.` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to approve task.' });
  }
});

module.exports = router;
