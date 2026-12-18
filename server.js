require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");

const app = express();
const db = new Database("alesa-post.db");
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 invoice TEXT UNIQUE NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING',
 amount INTEGER NOT NULL,
 listing_json TEXT NOT NULL,
 doku_payment_url TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS listings (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 invoice TEXT UNIQUE NOT NULL,
 nickname TEXT NOT NULL,
 rank TEXT NOT NULL,
 price INTEGER NOT NULL,
 description TEXT NOT NULL,
 image_url TEXT,
 seller_name TEXT NOT NULL,
 seller_whatsapp TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const POST_FEE = Math.max(1000, Number(process.env.POST_FEE || 3000));
const DOKU_BASE = process.env.DOKU_ENV === "production"
  ? "https://api.doku.com"
  : "https://api-sandbox.doku.com";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({
  verify: (req, res, buf) => { req.rawBody = buf; }
}));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  name: "alesapost.sid",
  secret: process.env.SESSION_SECRET || "development-only-change-this-session-secret",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/", rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));

function cleanText(v, max = 500) {
  return String(v ?? "").trim().slice(0, max);
}
function validWhatsApp(v) {
  return /^62\d{8,13}$/.test(String(v || "").replace(/\D/g, ""));
}
function signatureFor(clientId, requestId, timestamp, target, digest, secret) {
  const component = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${timestamp}`,
    `Request-Target:${target}`,
    `Digest:${digest}`
  ].join("\n");
  return "HMACSHA256=" + crypto.createHmac("sha256", secret).update(component, "utf8").digest("base64");
}
function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}
function requireAdmin(req, res, next) {
  if (!req.session.admin) return res.status(401).json({ error: "Silakan login admin." });
  next();
}
function makeInvoice() {
  return "AP" + Date.now().toString() + crypto.randomBytes(3).toString("hex").toUpperCase();
}

app.get("/api/config", (req, res) => {
  res.json({ postFee: POST_FEE, adminWhatsApp: process.env.ADMIN_WHATSAPP || "" });
});

app.get("/api/listings", (req, res) => {
  const rows = db.prepare("SELECT id,nickname,rank,price,description,image_url,seller_name,seller_whatsapp,created_at FROM listings ORDER BY id DESC").all();
  res.json(rows);
});

app.post("/api/orders", async (req, res) => {
  try {
    const listing = {
      nickname: cleanText(req.body.nickname, 80),
      rank: cleanText(req.body.rank, 50),
      price: Number(req.body.price),
      description: cleanText(req.body.description, 1000),
      image_url: cleanText(req.body.image_url, 500),
      seller_name: cleanText(req.body.seller_name, 80),
      seller_whatsapp: String(req.body.seller_whatsapp || "").replace(/\D/g, "")
    };
    if (!listing.nickname || !listing.rank || !listing.description || !listing.seller_name ||
        !Number.isInteger(listing.price) || listing.price < 1000 || listing.price > 100000000 ||
        !validWhatsApp(listing.seller_whatsapp)) {
      return res.status(400).json({ error: "Periksa kembali data akun, harga, dan nomor WhatsApp penjual. Gunakan format WhatsApp 62xxxxxxxxxx." });
    }
    if (listing.image_url && !/^https:\/\/.+/i.test(listing.image_url)) {
      return res.status(400).json({ error: "Link gambar harus menggunakan https:// atau dikosongkan." });
    }
    const clientId = process.env.DOKU_CLIENT_ID;
    const secret = process.env.DOKU_SECRET_KEY;
    if (!clientId || !secret || clientId.startsWith("ISI_")) {
      return res.status(503).json({ error: "DOKU belum dikonfigurasi. Isi DOKU_CLIENT_ID dan DOKU_SECRET_KEY di file .env." });
    }

    const invoice = makeInvoice();
    const body = {
      order: { amount: POST_FEE, invoice_number: invoice },
      payment: { payment_due_date: 60 },
      customer: {
        name: listing.seller_name,
        phone: listing.seller_whatsapp
      },
      additional_info: {
        override_notification_url: `${BASE_URL}/api/doku/notification`
      }
    };
    const rawBody = JSON.stringify(body);
    const requestId = crypto.randomUUID();
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    const target = "/checkout/v1/payment";
    const digest = crypto.createHash("sha256").update(rawBody, "utf8").digest("base64");
    const signature = signatureFor(clientId, requestId, timestamp, target, digest, secret);

    db.prepare("INSERT INTO orders (invoice,status,amount,listing_json) VALUES (?,?,?,?)")
      .run(invoice, "PENDING", POST_FEE, JSON.stringify(listing));

    const dokuRes = await fetch(`${DOKU_BASE}${target}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Client-Id": clientId,
        "Request-Id": requestId,
        "Request-Timestamp": timestamp,
        "Signature": signature
      },
      body: rawBody
    });
    const dokuData = await dokuRes.json().catch(() => ({}));
    if (!dokuRes.ok || !dokuData.response || !dokuData.response.payment || !dokuData.response.payment.url) {
      console.error("DOKU create payment error:", dokuRes.status, dokuData);
      return res.status(502).json({ error: "DOKU gagal membuat pembayaran. Periksa Client ID, Secret Key, jam komputer/server, dan log server." });
    }
    const paymentUrl = dokuData.response.payment.url;
    db.prepare("UPDATE orders SET doku_payment_url=? WHERE invoice=?").run(paymentUrl, invoice);
    res.json({ invoice, paymentUrl, amount: POST_FEE });
  } catch (err) {
    console.error("Create order error:", err);
    res.status(500).json({ error: "Terjadi kesalahan server saat membuat pesanan." });
  }
});

// DOKU sends payment notification here. Verify signature before changing order status.
app.post("/api/doku/notification", (req, res) => {
  try {
    const clientId = req.get("Client-Id") || "";
    const requestId = req.get("Request-Id") || "";
    const timestamp = req.get("Request-Timestamp") || "";
    const receivedSignature = req.get("Signature") || "";
    const expectedClientId = process.env.DOKU_CLIENT_ID || "";
    const secret = process.env.DOKU_SECRET_KEY || "";
    if (!secret || clientId !== expectedClientId || !req.rawBody) return res.sendStatus(401);

    const digest = crypto.createHash("sha256").update(req.rawBody).digest("base64");
    const target = "/api/doku/notification";
    const expectedSignature = signatureFor(clientId, requestId, timestamp, target, digest, secret);
    if (!safeEqual(receivedSignature, expectedSignature)) {
      console.warn("DOKU notification signature mismatch");
      return res.sendStatus(401);
    }

    const data = req.body || {};
    const invoice = data.order && data.order.invoice_number;
    const status = data.transaction && data.transaction.status;
    if (invoice && status === "SUCCESS") {
      const order = db.prepare("SELECT * FROM orders WHERE invoice=?").get(invoice);
      if (order && order.status !== "PAID") {
        const listing = JSON.parse(order.listing_json);
        const insert = db.prepare(`INSERT OR IGNORE INTO listings
          (invoice,nickname,rank,price,description,image_url,seller_name,seller_whatsapp)
          VALUES (?,?,?,?,?,?,?,?)`);
        insert.run(invoice, listing.nickname, listing.rank, listing.price, listing.description,
          listing.image_url || null, listing.seller_name, listing.seller_whatsapp);
        db.prepare("UPDATE orders SET status='PAID' WHERE invoice=?").run(invoice);
      }
    } else if (invoice && status === "FAILED") {
      db.prepare("UPDATE orders SET status='FAILED' WHERE invoice=? AND status='PENDING'").run(invoice);
    }
    return res.sendStatus(200);
  } catch (err) {
    console.error("DOKU notification error:", err);
    return res.sendStatus(500);
  }
});

app.get("/api/orders/:invoice", (req, res) => {
  const order = db.prepare("SELECT invoice,status,amount,created_at FROM orders WHERE invoice=?").get(req.params.invoice);
  if (!order) return res.status(404).json({ error: "Pesanan tidak ditemukan." });
  res.json(order);
});

app.post("/api/admin/login", (req, res) => {
  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "";
  if (!password || password === "GANTI_PASSWORD_ADMIN") {
    return res.status(503).json({ error: "Atur ADMIN_PASSWORD di file .env terlebih dahulu." });
  }
  if (req.body.username === username && req.body.password === password) {
    req.session.admin = true;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: "Username atau password salah." });
});
app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});
app.get("/api/admin/orders", requireAdmin, (req, res) => {
  res.json(db.prepare("SELECT invoice,status,amount,created_at FROM orders ORDER BY id DESC LIMIT 200").all());
});
app.get("/api/admin/listings", requireAdmin, (req, res) => {
  res.json(db.prepare("SELECT * FROM listings ORDER BY id DESC").all());
});
app.delete("/api/admin/listings/:id", requireAdmin, (req, res) => {
  db.prepare("DELETE FROM listings WHERE id=?").run(Number(req.params.id));
  res.json({ ok: true });
});

app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`ALESA POST berjalan di ${BASE_URL}`));
