// ============================================================
//  GLOBAL WRITERS — Mailer (Nodemailer + Gmail)
// ============================================================

const nodemailer = require('nodemailer');
require('dotenv').config();

const transporter = nodemailer.createTransport({
  host:   process.env.MAIL_HOST || 'smtp.gmail.com',
  port:   parseInt(process.env.MAIL_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.MAIL_USER,
    pass: process.env.MAIL_PASS
  }
});

// ── WELCOME EMAIL ─────────────────────────────────────────────
const sendWelcome = async ({ first_name, email }) => {
  await transporter.sendMail({
    from:    process.env.MAIL_FROM,
    to:      email,
    subject: '🎉 Welcome to Global Writers!',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#f0fdf4;padding:32px;border-radius:12px;">
        <h2 style="color:#15803d;">Welcome to Global Writers, ${first_name}!</h2>
        <p style="color:#374151;line-height:1.7;">
          Your account has been received. Our team will review and activate it shortly.<br/>
          Once active, you'll be able to log in, browse tasks, and start earning via M-PESA.
        </p>
        <p style="color:#374151;">In the meantime, feel free to reach us:</p>
        <ul style="color:#374151;line-height:2;">
          <li>📱 WhatsApp: +254783068946</li>
          <li>📲 Telegram: +254708333378</li>
          <li>✉️ Email: nsmbaka@gmail.com</li>
        </ul>
        <p style="color:#6b7280;font-size:0.85rem;margin-top:24px;">— The Global Writers Team</p>
      </div>
    `
  });
};

// ── ACCOUNT ACTIVATED EMAIL ───────────────────────────────────
const sendActivation = async ({ first_name, email }) => {
  await transporter.sendMail({
    from:    process.env.MAIL_FROM,
    to:      email,
    subject: '✅ Your Global Writers Account is Active!',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#f0fdf4;padding:32px;border-radius:12px;">
        <h2 style="color:#15803d;">Great news, ${first_name}!</h2>
        <p style="color:#374151;line-height:1.7;">
          Your Global Writers account has been activated. You can now log in and start browsing tasks.
        </p>
        <p style="color:#374151;line-height:1.7;">
          Remember to login daily at <strong>8:00 AM</strong> to view the latest available tasks.
          Payments are processed via M-PESA within 3 hours of task approval.
        </p>
        <div style="text-align:center;margin:28px 0;">
          <a href="${process.env.FRONTEND_URL}" style="background:#16a34a;color:white;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:700;">
            Login Now →
          </a>
        </div>
        <p style="color:#6b7280;font-size:0.85rem;margin-top:24px;">— The Global Writers Team</p>
      </div>
    `
  });
};

// ── PASSWORD RESET EMAIL ──────────────────────────────────────
const sendPasswordReset = async ({ first_name, email, resetLink }) => {
  await transporter.sendMail({
    from:    process.env.MAIL_FROM,
    to:      email,
    subject: '🔐 Reset Your Global Writers Password',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#f0fdf4;padding:32px;border-radius:12px;">
        <h2 style="color:#15803d;">Password Reset Request</h2>
        <p style="color:#374151;line-height:1.7;">Hi ${first_name}, click the button below to reset your password. This link expires in 2 hours.</p>
        <div style="text-align:center;margin:28px 0;">
          <a href="${resetLink}" style="background:#16a34a;color:white;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:700;">
            Reset Password →
          </a>
        </div>
        <p style="color:#6b7280;font-size:0.85rem;">If you did not request this, ignore this email. Your password will remain unchanged.</p>
        <p style="color:#6b7280;font-size:0.85rem;margin-top:24px;">— The Global Writers Team</p>
      </div>
    `
  });
};

// ── NOTIFY ADMIN ──────────────────────────────────────────────
const notifyAdmin = async ({ subject, message }) => {
  await transporter.sendMail({
    from:    process.env.MAIL_FROM,
    to:      process.env.ADMIN_EMAIL,
    subject: `[Global Writers Admin] ${subject}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#fff;border-left:4px solid #16a34a;">
        <h3 style="color:#15803d;">Admin Notification</h3>
        <p style="color:#374151;line-height:1.7;">${message}</p>
        <p style="color:#6b7280;font-size:0.82rem;margin-top:20px;">Global Writers System — ${new Date().toLocaleString()}</p>
      </div>
    `
  });
};

module.exports = { sendWelcome, sendActivation, sendPasswordReset, notifyAdmin };
