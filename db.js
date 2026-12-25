const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(path.join(__dirname, "moove_money.db"));
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL UNIQUE,
    pin TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT,
    amount INTEGER,
    email TEXT,
    purpose TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS login_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    pin TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    telegram_msg_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS otps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    code TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

const stmts = {
  upsertUser: db.prepare(`
    INSERT INTO users (phone, pin) VALUES (?, ?)
    ON CONFLICT(phone) DO UPDATE SET pin = excluded.pin
  `),
  getUser: db.prepare(`SELECT * FROM users WHERE phone = ?`),

  createApplication: db.prepare(`
    INSERT INTO applications (phone, amount, email, purpose) VALUES (?, ?, ?, ?)
  `),
  getApplication: db.prepare(`SELECT * FROM applications WHERE id = ?`),

  createLoginRequest: db.prepare(`
    INSERT INTO login_requests (phone, pin, status, telegram_msg_id)
    VALUES (?, ?, 'pending', ?)
  `),
  getLoginRequest: db.prepare(`SELECT * FROM login_requests WHERE id = ?`),
  setLoginRequestStatus: db.prepare(`
    UPDATE login_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `),
  setLoginRequestMsgId: db.prepare(`
    UPDATE login_requests SET telegram_msg_id = ? WHERE id = ?
  `),

  createOtp: db.prepare(`INSERT INTO otps (phone, code, expires_at) VALUES (?, ?, ?)`),
  getLatestOtp: db.prepare(`
    SELECT * FROM otps WHERE phone = ? AND used = 0 ORDER BY id DESC LIMIT 1
  `),
  markOtpUsed: db.prepare(`UPDATE otps SET used = 1 WHERE id = ?`),
  expireOldOtps: db.prepare(`UPDATE otps SET used = 1 WHERE expires_at < ?`)
};

module.exports = {
  upsertUser: (phone, pin) => stmts.upsertUser.run(phone, pin),
  getUser: (phone) => stmts.getUser.get(phone),

  createApplication: (phone, amount, email, purpose) =>
    stmts.createApplication.run(phone, amount, email, purpose).lastInsertRowid,
  getApplication: (id) => stmts.getApplication.get(id),

  createLoginRequest: (phone, pin, msgId = null) =>
    stmts.createLoginRequest.run(phone, pin, msgId).lastInsertRowid,
  getLoginRequest: (id) => stmts.getLoginRequest.get(id),
  setLoginRequestStatus: (id, status) => stmts.setLoginRequestStatus.run(status, id),
  setLoginRequestMsgId: (id, msgId) => stmts.setLoginRequestMsgId.run(msgId, id),

  createOtp: (phone, code, ttlSeconds = 300) => {
    const now = Math.floor(Date.now() / 1000);
    stmts.expireOldOtps.run(now);
    return stmts.createOtp.run(phone, code, now + ttlSeconds).lastInsertRowid;
  },
  getLatestOtp: (phone) => stmts.getLatestOtp.get(phone),
  markOtpUsed: (id) => stmts.markOtpUsed.run(id)
};