// ============================================================
//  GLOBAL WRITERS — M-PESA Daraja API Integration
//  POST /api/payments/withdraw     - Writer requests withdrawal
//  POST /api/payments/mpesa/callback - Daraja callback (webhook)
//  GET  /api/payments/history      - Writer's payment history
//  GET  /api/payments/balance      - Writer's current balance
// ============================================================

const router = require('express').Router();
const axios  = require('axios');
const db     = require('../config/db');
const { protect, restrict } = require('../middleware/auth');

// ── HELPER: Get M-PESA OAuth Token ───────────────────────────
const getMpesaToken = async () => {
  const key    = process.env.MPESA_CONSUMER_KEY;
  const secret = process.env.MPESA_CONSUMER_SECRET;
  const auth   = Buffer.from(`${key}:${secret}`).toString('base64');

  const url = process.env.MPESA_ENV === 'production'
    ? 'https://api.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials'
    : 'https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials';

  const response = await axios.get(url, {
    headers: { Authorization: `Basic ${auth}` }
  });

  return response.data.access_token;
};

// ── HELPER: Format phone to 254XXXXXXXXX ─────────────────────
const formatPhone = (phone) => {
  phone = phone.replace(/\s+/g, '').replace(/\+/g, '');
  if (phone.startsWith('0')) phone = '254' + phone.slice(1);
  if (!phone.startsWith('254')) phone = '254' + phone;
  return phone;
};

// ── HELPER: Timestamp for M-PESA ─────────────────────────────
const getTimestamp = () => {
  const now = new Date();
  return now.getFullYear().toString() +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0') +
    String(now.getHours()).padStart(2, '0') +
    String(now.getMinutes()).padStart(2, '0') +
    String(now.getSeconds()).padStart(2, '0');
};

// ── WITHDRAW (B2C — Send money to writer's M-PESA) ───────────
router.post('/withdraw', protect, restrict('writer'), async (req, res) => {
  try {
    const { amount } = req.body;

    if (!amount || amount < 10) {
      return res.status(400).json({ success: false, message: 'Minimum withdrawal is Ksh 10.' });
    }

    // Get writer's balance and phone
    const [users] = await db.query(
      'SELECT balance, phone FROM users WHERE id = ?', [req.user.id]
    );
    const user = users[0];

    if (parseFloat(user.balance) < parseFloat(amount)) {
      return res.status(400).json({ success: false, message: `Insufficient balance. Your balance is Ksh ${user.balance}.` });
    }

    const phone = formatPhone(user.phone);
    const token = await getMpesaToken();

    const b2cUrl = process.env.MPESA_ENV === 'production'
      ? 'https://api.safaricom.co.ke/mpesa/b2c/v1/paymentrequest'
      : 'https://sandbox.safaricom.co.ke/mpesa/b2c/v1/paymentrequest';

    // Record pending withdrawal first
    const [payRecord] = await db.query(
      `INSERT INTO payments (user_id, type, amount, phone, status)
       VALUES (?, 'withdrawal', ?, ?, 'pending')`,
      [req.user.id, amount, phone]
    );

    const b2cPayload = {
      InitiatorName:      process.env.MPESA_INITIATOR_NAME,
      SecurityCredential: process.env.MPESA_SECURITY_CREDENTIAL,
      CommandID:          'BusinessPayment',
      Amount:             parseInt(amount),
      PartyA:             process.env.MPESA_SHORTCODE,
      PartyB:             phone,
      Remarks:            'Global Writers Earnings Withdrawal',
      QueueTimeOutURL:    `${process.env.MPESA_CALLBACK_URL}/timeout`,
      ResultURL:          `${process.env.MPESA_CALLBACK_URL}/b2c`,
      Occasion:           `Withdrawal-${payRecord.insertId}`
    };

    const response = await axios.post(b2cUrl, b2cPayload, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (response.data.ResponseCode === '0') {
      // Deduct balance immediately
      await db.query(
        'UPDATE users SET balance = balance - ? WHERE id = ?',
        [amount, req.user.id]
      );

      await db.query(
        'INSERT INTO notifications (user_id, message) VALUES (?, ?)',
        [req.user.id, `Withdrawal of Ksh ${amount} initiated. You will receive an M-PESA message shortly.`]
      );

      res.json({
        success: true,
        message: `Ksh ${amount} is being sent to ${phone}. You will receive an M-PESA confirmation SMS shortly.`,
        conversation_id: response.data.ConversationID
      });
    } else {
      // Mark failed
      await db.query(
        'UPDATE payments SET status = "failed" WHERE id = ?', [payRecord.insertId]
      );
      res.status(400).json({ success: false, message: 'M-PESA payment failed. Please try again.' });
    }

  } catch (err) {
    console.error('Withdrawal error:', err.response?.data || err.message);
    res.status(500).json({ success: false, message: 'Withdrawal failed. Please try again later.' });
  }
});

// ── STK PUSH (for activation fee if needed in future) ────────
router.post('/stk-push', protect, async (req, res) => {
  try {
    const { amount, phone: rawPhone, description } = req.body;

    if (!amount || !rawPhone) {
      return res.status(400).json({ success: false, message: 'Amount and phone are required.' });
    }

    const phone     = formatPhone(rawPhone);
    const token     = await getMpesaToken();
    const timestamp = getTimestamp();
    const shortcode = process.env.MPESA_SHORTCODE;
    const passkey   = process.env.MPESA_PASSKEY;
    const password  = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');

    const stkUrl = process.env.MPESA_ENV === 'production'
      ? 'https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest'
      : 'https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest';

    const payload = {
      BusinessShortCode: shortcode,
      Password:          password,
      Timestamp:         timestamp,
      TransactionType:   'CustomerPayBillOnline',
      Amount:            parseInt(amount),
      PartyA:            phone,
      PartyB:            shortcode,
      PhoneNumber:       phone,
      CallBackURL:       `${process.env.MPESA_CALLBACK_URL}/stk`,
      AccountReference:  'GlobalWriters',
      TransactionDesc:   description || 'Global Writers Payment'
    };

    const response = await axios.post(stkUrl, payload, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (response.data.ResponseCode === '0') {
      res.json({
        success: true,
        message: 'M-PESA prompt sent to your phone. Enter your PIN to complete.',
        checkout_request_id: response.data.CheckoutRequestID
      });
    } else {
      res.status(400).json({ success: false, message: 'Failed to initiate M-PESA payment.' });
    }

  } catch (err) {
    console.error('STK Push error:', err.response?.data || err.message);
    res.status(500).json({ success: false, message: 'STK Push failed. Please try again.' });
  }
});

// ── M-PESA B2C CALLBACK (Daraja calls this) ──────────────────
router.post('/mpesa/callback/b2c', async (req, res) => {
  try {
    const result = req.body.Result;

    if (!result) return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });

    const occasion     = result.Occasion || '';
    const paymentId    = occasion.split('-')[1];
    const resultCode   = result.ResultCode;
    const receipt      = result.ResultParameters?.ResultParameter
      ?.find(p => p.Key === 'TransactionReceipt')?.Value || null;

    if (resultCode === 0) {
      // Success
      await db.query(
        'UPDATE payments SET status = "completed", mpesa_receipt = ? WHERE id = ?',
        [receipt, paymentId]
      );
    } else {
      // Failed — refund balance
      const [pay] = await db.query('SELECT * FROM payments WHERE id = ?', [paymentId]);
      if (pay.length > 0) {
        await db.query('UPDATE users SET balance = balance + ? WHERE id = ?', [pay[0].amount, pay[0].user_id]);
        await db.query('UPDATE payments SET status = "failed" WHERE id = ?', [paymentId]);
        await db.query(
          'INSERT INTO notifications (user_id, message) VALUES (?, ?)',
          [pay[0].user_id, `Your withdrawal of Ksh ${pay[0].amount} failed. Your balance has been restored.`]
        );
      }
    }

    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    console.error('B2C callback error:', err);
    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
});

// ── STK PUSH CALLBACK ────────────────────────────────────────
router.post('/mpesa/callback/stk', async (req, res) => {
  try {
    const { Body } = req.body;
    const callback = Body?.stkCallback;

    if (callback?.ResultCode === 0) {
      const items    = callback.CallbackMetadata?.Item || [];
      const receipt  = items.find(i => i.Name === 'MpesaReceiptNumber')?.Value;
      const amount   = items.find(i => i.Name === 'Amount')?.Value;
      const phone    = items.find(i => i.Name === 'PhoneNumber')?.Value;
      const checkId  = callback.CheckoutRequestID;

      await db.query(
        `UPDATE payments SET status = 'completed', mpesa_receipt = ?
         WHERE mpesa_checkout_id = ?`,
        [receipt, checkId]
      );

      console.log(`✅ STK Payment confirmed: ${receipt} | Ksh ${amount} from ${phone}`);
    }

    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    console.error('STK callback error:', err);
    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
});

// ── B2C TIMEOUT CALLBACK ─────────────────────────────────────
router.post('/mpesa/callback/timeout', async (req, res) => {
  console.log('⏳ B2C Timeout callback received:', req.body);
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

// ── PAYMENT HISTORY ──────────────────────────────────────────
router.get('/history', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const [payments] = await db.query(
      `SELECT p.*, t.title AS task_title
       FROM payments p
       LEFT JOIN tasks t ON p.task_id = t.id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC
       LIMIT 50`,
      [userId]
    );
    res.json({ success: true, data: payments });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch payment history.' });
  }
});

// ── BALANCE CHECK ────────────────────────────────────────────
router.get('/balance', protect, async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT balance FROM users WHERE id = ?', [req.user.id]
    );
    res.json({ success: true, balance: rows[0].balance });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch balance.' });
  }
});

module.exports = router;
