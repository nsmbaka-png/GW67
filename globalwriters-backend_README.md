# Global Writers — Backend API

A Node.js + Express + MySQL backend for the Global Writers freelance writing platform.

---

## 📁 Project Structure

```
globalwriters-backend/
├── server.js               ← Main entry point
├── package.json
├── .env.example            ← Copy to .env and fill in your values
├── config/
│   ├── db.js               ← MySQL connection pool
│   ├── schema.sql          ← Database schema (run once)
│   └── mailer.js           ← Nodemailer email config
├── middleware/
│   └── auth.js             ← JWT protect + role restrict
└── routes/
    ├── auth.js             ← Register, Login, Forgot/Reset password
    ├── users.js            ← Profile, Dashboard, Notifications
    ├── tasks.js            ← Browse, Bid, Submit, Approve tasks
    ├── payments.js         ← M-PESA B2C withdrawals + STK Push
    └── admin.js            ← Admin panel — users, tasks, payments
```

---

## 🚀 Setup Instructions

### 1. Install Node.js
Download from https://nodejs.org (v18+ recommended)

### 2. Install dependencies
```bash
npm install
```

### 3. Set up environment variables
```bash
cp .env.example .env
```
Then open `.env` and fill in:
- Your MySQL database credentials
- A long random JWT secret
- Your Gmail app password (for emails)
- Your Safaricom Daraja API keys (for M-PESA)

### 4. Create the database
```bash
mysql -u root -p -e "CREATE DATABASE globalwriters;"
mysql -u root -p globalwriters < config/schema.sql
```

### 5. Start the server
```bash
# Development (auto-restarts on changes)
npm run dev

# Production
npm start
```

Server runs on http://localhost:3000

---

## 📡 API Endpoints

### Auth
| Method | Endpoint                     | Description            |
|--------|------------------------------|------------------------|
| POST   | /api/auth/register           | Register new writer    |
| POST   | /api/auth/login              | Login                  |
| POST   | /api/auth/forgot-password    | Request password reset |
| POST   | /api/auth/reset-password     | Reset with token       |

### Users (requires login)
| Method | Endpoint                          | Description           |
|--------|-----------------------------------|-----------------------|
| GET    | /api/users/me                     | Get own profile       |
| PUT    | /api/users/me                     | Update profile        |
| GET    | /api/users/me/dashboard           | Dashboard summary     |
| GET    | /api/users/me/tasks               | My tasks              |
| GET    | /api/users/me/notifications       | Notifications         |
| PUT    | /api/users/me/notifications/read  | Mark all read         |

### Tasks (requires login)
| Method | Endpoint                  | Description                     |
|--------|---------------------------|---------------------------------|
| GET    | /api/tasks                | List available tasks            |
| GET    | /api/tasks/:id            | Get single task                 |
| POST   | /api/tasks                | Post new task (admin only)      |
| POST   | /api/tasks/:id/bid        | Place bid (writer only)         |
| PUT    | /api/tasks/:id/assign     | Assign to writer (admin only)   |
| POST   | /api/tasks/:id/submit     | Submit completed task (writer)  |
| PUT    | /api/tasks/:id/approve    | Approve submission (admin only) |

### Payments (requires login)
| Method | Endpoint                       | Description                  |
|--------|--------------------------------|------------------------------|
| POST   | /api/payments/withdraw         | Request M-PESA withdrawal    |
| POST   | /api/payments/stk-push         | Initiate STK push            |
| GET    | /api/payments/history          | Payment history              |
| GET    | /api/payments/balance          | Current balance              |
| POST   | /api/payments/mpesa/callback/b2c  | M-PESA B2C callback (Daraja) |
| POST   | /api/payments/mpesa/callback/stk  | M-PESA STK callback (Daraja) |

### Admin (requires admin login)
| Method | Endpoint                      | Description                 |
|--------|-------------------------------|-----------------------------|
| GET    | /api/admin/dashboard          | Platform stats overview     |
| GET    | /api/admin/users              | All users                   |
| PUT    | /api/admin/users/:id/status   | Activate/suspend user       |
| GET    | /api/admin/tasks              | All tasks                   |
| GET    | /api/admin/bids/:taskId       | Bids on a task              |
| GET    | /api/admin/payments           | All payments                |
| POST   | /api/admin/notify             | Send bulk notification      |

---

## 💳 M-PESA Daraja Setup

1. Go to https://developer.safaricom.co.ke
2. Create an account and create a new app
3. Get your **Consumer Key** and **Consumer Secret**
4. For B2C (sending money to writers), apply for B2C production access
5. Set your callback URLs to your live server:
   - B2C Result URL: `https://yourdomain.com/api/payments/mpesa/callback/b2c`
   - STK Callback: `https://yourdomain.com/api/payments/mpesa/callback/stk`
6. Fill in all MPESA_ values in your `.env` file

---

## 📧 Gmail App Password Setup

1. Go to your Google Account → Security
2. Enable 2-Step Verification
3. Go to App Passwords → Generate one for "Mail"
4. Paste that 16-character password into `MAIL_PASS` in your `.env`

---

## 🔐 Default Admin Login

After running schema.sql, login with:
- **Email:** nsmbaka@gmail.com
- **Password:** Admin@2024

⚠️ Change this password immediately after first login!

---

## 🌍 Deployment (Recommended: Railway or Render)

1. Push code to GitHub
2. Connect repo to Railway (railway.app) or Render (render.com)
3. Add all environment variables from `.env`
4. Set up a MySQL database (Railway provides one free)
5. Deploy — you get a live HTTPS URL automatically

---

## Contact
- WhatsApp: +254783068946
- Telegram: +254708333378
- Email: nsmbaka@gmail.com
