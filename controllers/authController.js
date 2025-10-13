const pool = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');

// In-memory storage for reset codes (for demo; use Redis in production)
const resetCodes = new Map();

// Email transporter configuration
const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// Function to send 6-digit code via email
const sendResetCode = async (to, code) => {
  const mailOptions = {
    from: process.env.EMAIL_USER,
    to,
    subject: 'Your AgriLink Password Reset Code',
    html: `
      <h2>Password Reset Code</h2>
      <p>Your 6-digit reset code is: <strong>${code}</strong></p>
      <p>This code will expire in 30 minutes. Please do not share it with anyone.</p>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log('Reset code sent successfully to', to);
  } catch (error) {
    console.error('Error sending email:', error);
    throw new Error('Failed to send reset code');
  }
};

exports.register = async (req, res) => {
  const { name, phone, email, location, password, role } = req.body;

  try {
    const hashedPassword = await bcrypt.hash(password, 10);

    let table, idField, insertData;
    if (role === 'Buyer') {
      const [existingBuyer] = await pool.execute('SELECT * FROM Buyers WHERE email = ? OR phoneNumber = ?', [email, phone]);
      if (existingBuyer.length > 0) {
        return res.status(400).json({ message: 'A buyer with this email or phone number already exists. Please use different credentials or log in.' });
      }

      const buyerId = `BYR${Date.now()}`;
      insertData = { buyerId, buyerName: name, email, phoneNumber: phone, address: location, password: hashedPassword, createdAt: new Date(), accountStatus: 'active' };
      table = 'Buyers';
      idField = 'buyerId';
    } else if (role === 'Farmer') {
      const [existingFarmer] = await pool.execute('SELECT * FROM Farmers WHERE phoneNumber = ?', [phone]);
      if (existingFarmer.length > 0) {
        return res.status(400).json({ message: 'A farmer with this phone number already exists. Please use a different phone number or log in.' });
      }

      const farmerId = `FRM${Date.now()}`;
      insertData = { farmersId: farmerId, farmerName: name, phoneNumber: phone, location: location || '', password: hashedPassword, createdAt: new Date(), accountStatus: 'active' };
      table = 'Farmers';
      idField = 'farmersId';
    } else {
      return res.status(400).json({ message: 'Invalid role' });
    }

    const [result] = await pool.execute(
      `INSERT INTO ${table} (${Object.keys(insertData).join(', ')}) VALUES (${Object.keys(insertData).map(() => '?').join(', ')})`,
      Object.values(insertData)
    );

    const token = jwt.sign({ id: insertData[idField], role }, process.env.JWT_SECRET, { expiresIn: '1h' });
    res.status(201).json({ message: 'Registration successful', token, user: { id: insertData[idField], role } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.login = async (req, res) => {
  const { identifier, password, role } = req.body;

  try {
    let user;
    if (role === 'Buyer') {
      if (!identifier) return res.status(400).json({ message: 'Email or phone number is required for buyers' });
      const [users] = await pool.execute(
        'SELECT * FROM Buyers WHERE email = ? OR phoneNumber = ?',
        [identifier, identifier]
      );
      if (users.length === 0) return res.status(400).json({ message: 'Invalid credentials' });
      user = users[0];
      if (!await bcrypt.compare(password, user.password)) return res.status(400).json({ message: 'Invalid credentials' });
      // Check account status
      if (user.accountStatus && user.accountStatus.toLowerCase() !== 'active') {
        return res.status(403).json({ message: 'Your account is blocked. Contact AgriLink support.' });
      }
    } else if (role === 'Farmer') {
      if (!identifier) return res.status(400).json({ message: 'Phone number is required for farmers' });
      const [users] = await pool.execute('SELECT * FROM Farmers WHERE phoneNumber = ?', [identifier]);
      if (users.length === 0) return res.status(400).json({ message: 'Invalid credentials' });
      user = users[0];
      if (!await bcrypt.compare(password, user.password)) return res.status(400).json({ message: 'Invalid credentials' });
      // Check account status
      if (user.accountStatus && user.accountStatus.toLowerCase() !== 'active') {
        return res.status(403).json({ message: 'Your account is blocked. Contact AgriLink support.' });
      }
    } else {
      return res.status(400).json({ message: 'Invalid role' });
    }

    const idField = role === 'Buyer' ? 'buyerId' : 'farmersId';
    const nameField = role === 'Buyer' ? 'buyerName' : 'farmerName';
    const token = jwt.sign({ id: user[idField], role }, process.env.JWT_SECRET, { expiresIn: '1h' });
    res.json({ message: 'Login successful', token, user: { id: user[idField], role, name: user[nameField] } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.forgotPassword = async (req, res) => {
  const { identifier, role } = req.body;
  try {
    let user;
    let contactField;
    if (role === "Buyer") {
      const [users] = await pool.execute(
        "SELECT * FROM Buyers WHERE email = ? OR phoneNumber = ?",
        [identifier, identifier]
      );
      user = users[0];
      contactField = user?.email || user?.phoneNumber; // Prefer email if exists, else phone
    } else if (role === "Farmer") {
      const [users] = await pool.execute(
        "SELECT * FROM Farmers WHERE phoneNumber = ?",
        [identifier]
      );
      user = users[0];
      contactField = user?.phoneNumber;
    }
    if (!user) return res.status(400).json({ message: "User not found" });

    // Generate 6-digit code
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const resetCodeExpires = Date.now() + 30 * 60 * 1000; // 30 minutes expiry

    // Store temporarily in memory with identifier and role as key
    const key = `${role}:${identifier}`;
    resetCodes.set(key, { code: resetCode, expires: resetCodeExpires });

    // Send code via email
    await sendResetCode(contactField, resetCode);

    res.json({ message: "6-digit code sent to your email/phone. Expires in 30 minutes." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

exports.verifyResetCode = async (req, res) => {
  const { identifier, role, code } = req.body;
  try {
    const key = `${role}:${identifier}`;
    const stored = resetCodes.get(key);

    if (!stored || stored.code !== code || Date.now() > stored.expires) {
      return res.status(400).json({ message: "Invalid or expired code" });
    }

    res.json({ message: "Code verified successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

exports.resetPassword = async (req, res) => {
  const { identifier, role, code, newPassword } = req.body;
  try {
    const key = `${role}:${identifier}`;
    const stored = resetCodes.get(key);

    if (!stored || stored.code !== code || Date.now() > stored.expires) {
      return res.status(400).json({ message: "Invalid or expired code" });
    }

    let user;
    if (role === "Buyer") {
      const [users] = await pool.execute(
        "SELECT * FROM Buyers WHERE email = ? OR phoneNumber = ?",
        [identifier, identifier]
      );
      user = users[0];
    } else if (role === "Farmer") {
      const [users] = await pool.execute(
        "SELECT * FROM Farmers WHERE phoneNumber = ?",
        [identifier]
      );
      user = users[0];
    }
    if (!user) return res.status(400).json({ message: "User not found" });

    const idField = role === "Buyer" ? "buyerId" : "farmersId";
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.execute(
      `UPDATE ${role === "Buyer" ? "Buyers" : "Farmers"} SET password = ? WHERE ${idField} = ?`,
      [hashedPassword, user[idField]]
    );

    // Clean up the code after successful reset
    resetCodes.delete(key);

    res.json({ message: "Password reset successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};