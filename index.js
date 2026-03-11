


const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const bcrypt = require('bcrypt');
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

// Serve uploaded images
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Multer: for pet images (no change if you already had it)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, 'uploads')),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// ---------------- Routes ----------------

// Register (expects JSON: full_name, email, phone, address, password, aadhar_id)
app.post("/api/register", async (req, res) => {
  try {
    const { full_name, email, phone, address, password, aadhar_id } = req.body;
    if (!full_name || !email || !password) {
      return res.status(400).json({ error: "Full name, email, and password are required." });
    }
    const hashed = await bcrypt.hash(password, 10);

    const sql = "INSERT INTO users (full_name, email, phone, address, password, aadhar_id) VALUES (?, ?, ?, ?, ?, ?)";
    db.query(sql, [full_name, email, phone, address, hashed, aadhar_id], (err, result) => {
      if (err) {
        console.error("Register DB error:", err);
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({ message: "Account created successfully", user_id: result.insertId });
    });
  } catch (err) {
    console.error("Register error:", err);
    res.status(500).json({ error: err.message });
  }
});

// Login (expects JSON: email, password)
app.post("/api/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Email and password required" });

  db.query("SELECT * FROM users WHERE email = ?", [email], async (err, results) => {
    if (err) {
      console.error("Login DB error:", err);
      return res.status(500).json({ error: err.message });
    }
    if (results.length === 0) return res.status(400).json({ error: "No user found with this email." });

    const user = results[0];
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ error: "Incorrect password." });

    // return safe user info (id, full_name, email, phone)
    res.json({
      message: "Login successful!",
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        address: user.address
      }
    });
  });
});




// -------------------- Forgot Password & Reset Password --------------------
const crypto = require('crypto');
const nodemailer = require('nodemailer');

// Configure SMTP transporter (use env vars in production)
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.SMTP_USER || "yourgmail@gmail.com",       // <-- replace or set env var
    pass: process.env.SMTP_PASS || "your-app-password"         // <-- Gmail App Password or smtp pass
  }
});

// 1) Send reset email
app.post('/api/forgot-password', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: "Email is required" });

  // Generate a secure token
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 1000 * 60 * 60); // 1 hour

  // Save token and expiry in DB
  db.query('UPDATE users SET reset_token = ?, reset_expires = ? WHERE email = ?', [token, expires, email], (err, result) => {
    if (err) {
      console.error('DB error', err);
      return res.status(500).json({ error: 'Database error' });
    }
    if (result.affectedRows === 0) {
      // Don't reveal that user doesn't exist — but you can return friendly message
      return res.status(200).json({ message: 'If that email exists, a reset link has been sent.' });
    }

    // Send email with reset link pointing to frontend reset page
    const resetLink = `http://localhost:5500/reset.html?token=${token}`; // adjust host/port to your frontend server
    const mailOptions = {
      from: process.env.SMTP_USER || "yourgmail@gmail.com",
      to: email,
      subject: "Paw Match — Password reset",
      html: `
        <h3>Paw Match — Password Reset</h3>
        <p>Click the link below to reset your password (valid for 1 hour):</p>
        <p><a href="${resetLink}">${resetLink}</a></p>
        <p>If you didn't request this, ignore this message.</p>
      `
    };

    transporter.sendMail(mailOptions, (mailErr, info) => {
      if (mailErr) {
        console.error('Email error:', mailErr);
        return res.status(500).json({ error: 'Failed to send email' });
      }
      console.log('Reset email sent:', info.response);
      res.json({ message: 'If that email exists, a reset link has been sent.' });
    });
  });
});

// 2) Accept token + new password and update DB
app.post('/api/reset-password', async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) return res.status(400).json({ error: 'Token and newPassword required' });

  // Find user by token and ensure not expired
  db.query('SELECT * FROM users WHERE reset_token = ?', [token], async (err, results) => {
    if (err) return res.status(500).json({ error: 'DB error' });
    if (!results || results.length === 0) return res.status(400).json({ error: 'Invalid or expired token' });

    const user = results[0];
    const expires = new Date(user.reset_expires);
    if (!user.reset_expires || expires < new Date()) {
      return res.status(400).json({ error: 'Token expired' });
    }

    // Hash new password and save, clear token fields
    try {
      const hash = await bcrypt.hash(newPassword, 10);
      db.query('UPDATE users SET password = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?', [hash, user.id], (uErr) => {
        if (uErr) return res.status(500).json({ error: 'DB error saving password' });
        res.json({ message: 'Password has been reset successfully' });
      });
    } catch (hashErr) {
      console.error(hashErr);
      res.status(500).json({ error: 'Server error' });
    }
  });
});







// Add Pet - expects multipart form with image and owner_id
app.post('/api/pets', upload.single('image'), (req, res) => {
  const { name, age, type, breed, description, phone, health, location, owner_id } = req.body;
  const image_url = req.file ? `/uploads/${req.file.filename}` : null;

  const sql = `INSERT INTO pets (name, age, type, breed, description, phone, health, location, image_url, owner_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  db.query(sql, [name, age, type, breed, description, phone, health, location, image_url, owner_id || null], (err) => {
    if (err) {
      console.error("Add pet DB error:", err);
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'Pet added successfully!' });
  });
});

// Get Pets (optional ?owner_id=ID)
app.get('/api/pets', (req, res) => {
  const { owner_id } = req.query;
  let sql = 'SELECT * FROM pets ORDER BY created_at DESC';
  const params = [];
  if (owner_id) {
    sql = 'SELECT * FROM pets WHERE owner_id = ? ORDER BY created_at DESC';
    params.push(owner_id);
  }
  db.query(sql, params, (err, results) => {
    if (err) {
      console.error("Get pets DB error:", err);
      return res.status(500).json({ error: err.message });
    }
    res.json(results);
  });
});

// Adopt (application) - stores applicant info and links to pet_id
app.post('/api/adopt', (req, res) => {
  const { pet_id, reason, experience, location, phone, agreed, applicant_name } = req.body;
  const sql = `INSERT INTO adoption_applications (pet_id, applicant_name, applicant_phone, reason, experience, location, agreed)
               VALUES (?, ?, ?, ?, ?, ?, ?)`;
  db.query(sql, [pet_id, applicant_name || null, phone, reason, experience, location, agreed ? 1 : 0], (err) => {
    if (err) {
      console.error("Adopt DB error:", err);
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'Adoption application submitted successfully!' });
  });
});

// Get all adoption applications (owner profile uses this and filters by pet ids)
app.get('/api/adoptions', (req, res) => {
  db.query('SELECT * FROM adoption_applications ORDER BY created_at DESC', (err, results) => {
    if (err) {
      console.error("Get adoptions DB error:", err);
      return res.status(500).json({ error: err.message });
    }
    res.json(results);
  });
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));



























/*===========================
const nodemailer = require("nodemailer");
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const bcrypt = require('bcrypt');
const db = require('./db');

const app = express();

// ---------- Middlewares ----------
app.use(cors());
app.use(express.json());

// Serve uploaded images
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ---------- Multer Setup ----------
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, 'uploads')),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({
  storage: storage,
  fileFilter: (req, file, cb) => {
    if (path.extname(file.originalname) === ".png") {
      cb(null, true);
    } else {
      cb(new Error("Only .png files allowed"));
    }
  }
});

// ---------- Routes ----------

// ✅ Register User API
app.post("/api/register", async (req, res) => {
  try {
    const { full_name, email, phone, address, password, aadhar_id } = req.body;

    if (!full_name || !email || !password) {
      return res.status(400).json({ error: "Full name, email, and password are required." });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    db.query(
      "INSERT INTO users (full_name, email, phone, address, password, aadhar_id) VALUES (?, ?, ?, ?, ?, ?)",
      [full_name, email, phone, address, hashedPassword, aadhar_id],
      (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: "✅ Account created successfully", user_id: result.insertId });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ✅ Login API
app.post("/api/login", (req, res) => {
  const { email, password } = req.body;

  db.query("SELECT * FROM users WHERE email = ?", [email], async (err, results) => {
    if (err) return res.status(500).json({ error: err.message });

    if (results.length === 0) {
      return res.status(400).json({ error: "No user found with this email." });
    }

    const user = results[0];
    const passwordMatch = await bcrypt.compare(password, user.password);

    if (!passwordMatch) {
      return res.status(400).json({ error: "Incorrect password." });
    }

    res.json({ message: "Login successful!", user: { id: user.id, full_name: user.full_name } });
  });
});


// ✅ Forgot Password API with Email
app.post("/api/forgot-password", async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: "Email is required." });
  }

  // Generate reset token (simple random string)
  const resetToken = Math.random().toString(36).substring(2, 15);

  // Save token in DB (optional: for now, skip and just send email)
  // Example: db.query("UPDATE users SET reset_token=? WHERE email=?", [resetToken, email])

  // Configure transporter (using Gmail here)
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: "yourgmail@gmail.com",        // 🔑 replace with your Gmail
      pass: "your-app-password"           // ⚠️ Gmail app password, not your normal password
    }
  });

  const resetLink = `http://localhost:3000/reset-password/${resetToken}`;

  const mailOptions = {
    from: "yourgmail@gmail.com",
    to: email,
    subject: "Password Reset - Pet Adoption",
    html: `
      <h2>Password Reset Request</h2>
      <p>Click below link to reset your password:</p>
      <a href="${resetLink}">${resetLink}</a>
      <p>If you didn’t request this, ignore the email.</p>
    `
  };

  transporter.sendMail(mailOptions, (err, info) => {
    if (err) {
      console.error("❌ Email error:", err);
      return res.status(500).json({ error: "Failed to send email." });
    }
    console.log("✅ Email sent:", info.response);
    res.json({ message: "Password reset email sent!" });
  });
});

// ✅ Add Pet API
app.post('/api/pets', upload.single('image'), (req, res) => {
  const { name, age, type, breed, description, phone, health, location } = req.body;
  const image_url = req.file ? `/uploads/${req.file.filename}` : null;

  db.query(
    'INSERT INTO pets (name, age, type, breed, description, phone, health, location, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [name, age, type, breed, description, phone, health, location, image_url],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Pet added successfully!' });
    }
  );
});

// ✅ Adopt Pet API
app.post('/api/adopt', (req, res) => {
  const { reason, experience, location, phone, agreed, pet_id } = req.body;

  db.query(
    'INSERT INTO adoption_applications (pet_id, reason, experience, location, phone, agreed) VALUES (?, ?, ?, ?, ?, ?)',
    [pet_id, reason, experience, location, phone, agreed],
    (err) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ message: 'Adoption application submitted successfully!' });
    }
  );
});

// ✅ Get Pets API
app.get('/api/pets', (req, res) => {
  db.query('SELECT * FROM pets ORDER BY created_at DESC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

// ---------- Server ----------
const PORT = 3000; // frontend expects backend on port 3000
app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
 

==================================*/




/*
// backend/index.js
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const db = require('./db'); // your existing db.js must export mysql connection
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ensure uploads directory exists
const fs = require('fs');
if (!fs.existsSync(path.join(__dirname, 'uploads'))) fs.mkdirSync(path.join(__dirname, 'uploads'));

// multer for file uploads (aadhar and pet images)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, 'uploads')),
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1e9) + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// ---------- Register (multipart form, Aadhar PNG required) ----------
app.post('/api/register', upload.single('aadhar'), async (req, res) => {
  try {
    const { full_name, email, phone, address, password } = req.body;
    if (!full_name || !email || !password) return res.status(400).json({ error: 'Full name, email and password required.' });

    // validate file
    const aadharFile = req.file;
    if (!aadharFile) return res.status(400).json({ error: 'Aadhar PNG file required (field name: aadhar).' });
    if (path.extname(aadharFile.filename).toLowerCase() !== '.png') {
      return res.status(400).json({ error: 'Aadhar must be a PNG file.' });
    }

    const hashed = await bcrypt.hash(password, 10);

    const sql = 'INSERT INTO users (full_name, email, phone, address, password, aadhar_file) VALUES (?, ?, ?, ?, ?, ?)';
    db.query(sql, [full_name, email, phone, address, hashed, aadharFile.filename], (err, result) => {
      if (err) {
        console.error('Register DB error', err);
        return res.status(500).json({ error: err.message });
      }
      res.status(201).json({ message: 'Account created successfully', user_id: result.insertId });
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// ---------- Login ----------
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required.' });

  db.query('SELECT * FROM users WHERE email = ?', [email], async (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!results || results.length === 0) return res.status(400).json({ error: 'No account found with this email.' });

    const user = results[0];
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json({ error: 'Incorrect password.' });

    // return user minimal info
    res.json({
      message: 'Login successful',
      user: { id: user.id, full_name: user.full_name, email: user.email, phone: user.phone, address: user.address, aadhar_file: user.aadhar_file }
    });
  });
});

// ---------- Forgot password (send email with token) ----------
app.post('/api/forgot-password', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email required.' });

  // generate simple token
  const token = Math.random().toString(36).substring(2, 15);

  db.query('UPDATE users SET reset_token = ? WHERE email = ?', [token, email], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    if (result.affectedRows === 0) return res.status(400).json({ error: 'No account with this email.' });

    // send email: requires EMAIL_USER and EMAIL_PASS env variables
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    });

    const resetLink = `${process.env.FRONTEND_ORIGIN || 'http://localhost:5500'}/reset.html?token=${token}&email=${encodeURIComponent(email)}`;
    const mail = {
      from: process.env.EMAIL_USER,
      to: email,
      subject: 'Paw Match - Password reset',
      html: `<p>Click to reset your password:</p><p><a href="${resetLink}">${resetLink}</a></p>`
    };

    transporter.sendMail(mail, (err, info) => {
      if (err) {
        console.error('Email send error', err);
        return res.status(500).json({ error: 'Failed to send reset email.' });
      }
      res.json({ message: 'Password reset email sent.' });
    });
  });
});

// ---------- Reset Password (frontend will POST token + newPassword) ----------
app.post('/api/reset-password', async (req, res) => {
  const { email, token, newPassword } = req.body;
  if (!email || !token || !newPassword) return res.status(400).json({ error: 'Email, token and newPassword required.' });

  db.query('SELECT * FROM users WHERE email = ? AND reset_token = ?', [email, token], async (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!results || results.length === 0) return res.status(400).json({ error: 'Invalid token.' });

    const hashed = await bcrypt.hash(newPassword, 10);
    db.query('UPDATE users SET password = ?, reset_token = NULL WHERE email = ?', [hashed, email], (err2) => {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ message: 'Password updated successfully.' });
    });
  });
});

// ---------- Add Pet (multipart, include owner_id) ----------
app.post('/api/pets', upload.single('image'), (req, res) => {
  try {
    const { name, age, type, breed, description, phone, health, location, owner_id } = req.body;
    const image = req.file ? req.file.filename : null;
    if (!owner_id || !name) return res.status(400).json({ error: 'owner_id and name are required.' });

    const sql = `INSERT INTO pets (owner_id, name, age, type, breed, description, phone, health, location, image_url)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    db.query(sql, [owner_id, name, age || null, type, breed, description, phone, health, location, image], (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Pet added successfully', pet_id: result.insertId });
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- Get all pets ----------
app.get('/api/pets', (req, res) => {
  db.query('SELECT * FROM pets ORDER BY created_at DESC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

// ---------- Apply to adopt ----------
app.post('/api/adopt', (req, res) => {
  const { pet_id, applicant_name, applicant_email, reason, experience, location, phone, agreed } = req.body;
  if (!pet_id || !applicant_name || !applicant_email) return res.status(400).json({ error: 'pet_id, applicant_name and applicant_email required.' });

  const sql = `INSERT INTO adoption_applications (pet_id, applicant_name, applicant_email, reason, experience, location, phone, agreed)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
  db.query(sql, [pet_id, applicant_name, applicant_email, reason, experience, location, phone, agreed ? 1 : 0], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Application submitted successfully', application_id: result.insertId });
  });
});

// ---------- Get profile for a user (their details, their pets, applications for their pets) ----------
app.get('/api/users/:id/profile', (req, res) => {
  const uid = req.params.id;
  const profile = {};

  db.query('SELECT id, full_name, email, phone, address, aadhar_file, created_at FROM users WHERE id = ?', [uid], (err, users) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!users || users.length === 0) return res.status(404).json({ error: 'User not found' });
    profile.user = users[0];

    db.query('SELECT * FROM pets WHERE owner_id = ? ORDER BY created_at DESC', [uid], (err2, pets) => {
      if (err2) return res.status(500).json({ error: err2.message });
      profile.pets = pets || [];

      // applications for those pets
      if (profile.pets.length === 0) {
        profile.applications = [];
        return res.json(profile);
      }
      const petIds = profile.pets.map(p => p.id);
      db.query('SELECT a.*, p.name as pet_name FROM adoption_applications a JOIN pets p ON a.pet_id = p.id WHERE a.pet_id IN (?) ORDER BY a.created_at DESC', [petIds], (err3, apps) => {
        if (err3) return res.status(500).json({ error: err3.message });
        profile.applications = apps || [];
        res.json(profile);
      });
    });
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));
*/
