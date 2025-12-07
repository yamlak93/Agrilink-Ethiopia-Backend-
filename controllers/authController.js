const pool = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const axios = require('axios');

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

// ──────────────────────  REGISTER  ──────────────────────
// ──────────────────────  REGISTER  ──────────────────────
exports.register = async (req, res) => {
  const {
    name, phone, email, location, password, role,
    farmName, farmLocation,
    chapaBankId, accountNumber, accountName
  } = req.body;

  // === 1. VALIDATION ===
  if (!name || !phone || !password || !role) {
    return res.status(400).json({
      message: "Name, phone, password, and role are required.",
      missing: { name: !name, phone: !phone, password: !password, role: !role }
    });
  }

  if (!['Buyer', 'Farmer'].includes(role)) {
    return res.status(400).json({ message: "Role must be 'Buyer' or 'Farmer'." });
  }

  if (role === 'Farmer' && (!farmName || !farmLocation)) {
    return res.status(400).json({ message: "Farm name and location are required for farmers." });
  }

  if (role === 'Farmer' && chapaBankId && accountNumber && accountName) {
    if (!/^\d+$/.test(chapaBankId) || !/^\d{10,16}$/.test(accountNumber)) {
      return res.status(400).json({ message: "Invalid Chapa bank ID or account number format." });
    }
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const hashedPassword = await bcrypt.hash(password, 10);
    let userId, table, idField;

    // === 2. BUYER REGISTRATION ===
    if (role === 'Buyer') {
      const [existingPhone] = await connection.execute(
        'SELECT buyerId FROM Buyers WHERE phoneNumber = ?', [phone]
      );
      if (existingPhone.length > 0) {
        return res.status(400).json({
          message: "Phone number already in use by a buyer.",
          field: "phone"
        });
      }

      if (email?.trim()) {
        const [existingEmail] = await connection.execute(
          'SELECT buyerId FROM Buyers WHERE email = ?', [email.trim()]
        );
        if (existingEmail.length > 0) {
          return res.status(400).json({
            message: "Email already in use by a buyer.",
            field: "email"
          });
        }
      }

      userId = `BYR${Date.now()}`;
      const buyerData = {
        buyerId: userId,
        buyerName: name.trim(),
        email: email?.trim() || null,
        phoneNumber: phone,
        address: location || null,
        password: hashedPassword,
        createdAt: new Date(),
        accountStatus: 'active'
      };

      await connection.execute(
        `INSERT INTO Buyers (${Object.keys(buyerData).join(', ')}) VALUES (${Object.keys(buyerData).map(() => '?').join(', ')})`,
        Object.values(buyerData)
      );

      table = 'Buyers';
      idField = 'buyerId';
    }

    // === 3. FARMER REGISTRATION ===
    else if (role === 'Farmer') {
      const [existingFarmer] = await connection.execute(
        'SELECT farmersId FROM Farmers WHERE phoneNumber = ?', [phone]
      );
      if (existingFarmer.length > 0) {
        return res.status(400).json({
          message: "Phone number already in use by a farmer.",
          field: "phone"
        });
      }

      userId = `FRM${Date.now()}`;

      // Insert Farmer
      const farmerData = {
        farmersId: userId,
        farmerName: name.trim(),
        phoneNumber: phone,
        location: location || '',
        password: hashedPassword,
        createdAt: new Date(),
        accountStatus: 'active'
      };

      await connection.execute(
        `INSERT INTO Farmers (${Object.keys(farmerData).join(', ')}) VALUES (${Object.keys(farmerData).map(() => '?').join(', ')})`,
        Object.values(farmerData)
      );

      // Insert Farm Location
      const farmerLocationId = `FLOC${Date.now()}`;
      const locData = {
        farmerLocationId,
        farmerId: userId,
        farmName: farmName.trim(),
        farmLocation: farmLocation.trim(),
      };

      await connection.execute(
        `INSERT INTO farmerlocations (farmerLocationId, farmerId, farmName, farmLocation) VALUES (?, ?, ?, ?)`,
        Object.values(locData)
      );

      // Insert Chapa Bank Details (REQUIRED IF PROVIDED)
      if (chapaBankId && accountNumber && accountName) {
        const bankData = {
          farmer_id: userId,
          chapa_bank_id: parseInt(chapaBankId),
          account_number: accountNumber.trim(),
          account_name: accountName.trim(),
          is_verified: true,
          is_default: true,
          created_at: new Date(),
          updated_at: new Date()
        };

        try {
          await connection.execute(
            `INSERT INTO farmer_bank_details 
             (farmer_id, chapa_bank_id, account_number, account_name, is_verified, is_default, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            Object.values(bankData)
          );
        } catch (bankErr) {
          await connection.rollback();
          console.error('Bank insert failed:', bankErr);
          return res.status(500).json({
            message: "Failed to save bank details. Registration rolled back.",
            error: bankErr.message,
            field: "chapaBank"
          });
        }
      }
    }

    // === 4. COMMIT & JWT ===
    await connection.commit();

    const token = jwt.sign(
      { id: userId, role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    return res.status(201).json({
      message: "Registration successful!",
      token,
      user: { id: userId, role }
    });

  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Registration failed:', err);

    // === CLASSIFY ERROR ===
    const isDbError = err.code?.startsWith('ER_');
    const isValidation = err.message?.includes('required') || err.message?.includes('format');

    return res.status(isValidation ? 400 : 500).json({
      message: isValidation
        ? err.message
        : isDbError
        ? "Database error. Please try again later."
        : "Server error during registration.",
      error: process.env.NODE_ENV === 'development' ? err.message : undefined,
      code: err.code || null
    });
  } finally {
    if (connection) connection.release();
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
    const token = jwt.sign({ id: user[idField], role }, process.env.JWT_SECRET, { expiresIn: '24h' });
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
    if (!user) return res.status(400).json({ message: 'User not found' });

    // Generate 6-digit code
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const resetCodeExpires = Date.now() + 30 * 60 * 1000; // 30 minutes expiry

    // Store temporarily in memory with identifier and role as key
    const key = `${role}:${identifier}`;
    resetCodes.set(key, { code: resetCode, expires: resetCodeExpires });

    // Send code via email
    await sendResetCode(contactField, resetCode);

    res.json({ message: '6-digit code sent to your email/phone. Expires in 30 minutes.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.verifyResetCode = async (req, res) => {
  const { identifier, role, code } = req.body;
  try {
    const key = `${role}:${identifier}`;
    const stored = resetCodes.get(key);

    if (!stored || stored.code !== code || Date.now() > stored.expires) {
      return res.status(400).json({ message: 'Invalid or expired code' });
    }

    res.json({ message: 'Code verified successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.resetPassword = async (req, res) => {
  const { identifier, role, code, newPassword } = req.body;
  try {
    const key = `${role}:${identifier}`;
    const stored = resetCodes.get(key);

    if (!stored || stored.code !== code || Date.now() > stored.expires) {
      return res.status(400).json({ message: 'Invalid or expired code' });
    }

    let user;
    if (role === 'Buyer') {
      const [users] = await pool.execute(
        'SELECT * FROM Buyers WHERE email = ? OR phoneNumber = ?',
        [identifier, identifier]
      );
      user = users[0];
    } else if (role === 'Farmer') {
      const [users] = await pool.execute(
        'SELECT * FROM Farmers WHERE phoneNumber = ?',
        [identifier]
      );
      user = users[0];
    }
    if (!user) return res.status(400).json({ message: 'User not found' });

    const idField = role === 'Buyer' ? 'buyerId' : 'farmersId';
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.execute(
      `UPDATE ${role === 'Buyer' ? 'Buyers' : 'Farmers'} SET password = ? WHERE ${idField} = ?`,
      [hashedPassword, user[idField]]
    );

    // Clean up the code after successful reset
    resetCodes.delete(key);

    res.json({ message: 'Password reset successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
};

exports.getChapaBanks = async (req, res) => {
  try {
    const response = await axios.get('https://api.chapa.co/v1/banks', {
      headers: {
        Authorization: `Bearer ${process.env.CHAPA_SECRET_KEY}`
      }
    });

    res.json(response.data);
  } catch (error) {
    console.error('Chapa banks error:', error.response?.data || error.message);
    res.status(500).json({ message: 'Failed to fetch banks from Chapa' });
  }
};