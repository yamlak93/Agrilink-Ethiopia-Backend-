const pool = require('../../config/db');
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
    subject: 'Your AgriLink Admin Password Reset Code',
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
  const { adminName, email, phoneNumber, address, password } = req.body;

  try {
    const [existingAdmin] = await pool.execute(
      'SELECT * FROM Admin WHERE email = ? OR phoneNumber = ?',
      [email, phoneNumber]
    );
    if (existingAdmin.length > 0) {
      return res.status(400).json({
        message: 'An admin with this email or phone number already exists. Please use different credentials or log in.'
      });
    }

    // Generate a unique adminId
    let adminId;
    let isUnique = false;
    while (!isUnique) {
      adminId = `ADM${Date.now()}`;
      const [idCheck] = await pool.execute('SELECT adminId FROM Admin WHERE adminId = ?', [adminId]);
      if (idCheck.length === 0) isUnique = true;
      else await new Promise(resolve => setTimeout(resolve, 1)); // wait 1ms to avoid collision
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const insertData = {
      adminId,
      adminName,
      email,
      phoneNumber,
      address,
      password: hashedPassword,
      accountStatus: 'active',
      createdAt: new Date()
    };

    await pool.execute(
      `INSERT INTO Admin (${Object.keys(insertData).join(', ')}) VALUES (${Object.keys(insertData).map(() => '?').join(', ')})`,
      Object.values(insertData)
    );

    const token = jwt.sign({ id: adminId, role: 'Admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    res.status(201).json({
      message: 'Registration successful',
      token,
      user: { id: adminId, role: 'Admin', adminName }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.login = async (req, res) => {
  const { identifier, password, role } = req.body; // Added role to handle potential future expansion

  try {
    if (!identifier) return res.status(400).json({ message: 'Email or phone number is required' });
    if (!role || role !== 'Admin') return res.status(400).json({ message: 'Invalid role' }); // Validate role

    const [users] = await pool.execute(
      'SELECT * FROM Admin WHERE email = ? OR phoneNumber = ?', // Supports login with email or phone
      [identifier, identifier]
    );
    
    if (users.length === 0) return res.status(400).json({ message: 'Invalid email, phone number, or password' });
    
    const admin = users[0];
    if (!await bcrypt.compare(password, admin.password)) return res.status(400).json({ message: 'Invalid email, phone number, or password' });
    
    if (admin.accountStatus.toLowerCase() !== 'active') {
      return res.status(403).json({ message: 'Your account is blocked. Contact AgriLink support.' });
    }

    const token = jwt.sign({ id: admin.adminId, role: 'Admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    res.json({ 
      message: 'Login successful', 
      token, 
      user: { 
        id: admin.adminId, 
        role: 'Admin', 
        name: admin.adminName 
      } 
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.forgotPassword = async (req, res) => {
  const { identifier } = req.body;
  try {
    const [users] = await pool.execute(
      'SELECT * FROM Admin WHERE email = ? OR phoneNumber = ?',
      [identifier, identifier]
    );
    
    if (users.length === 0) return res.status(400).json({ message: 'User not found' });
    
    const admin = users[0];
    const contactField = admin.email || admin.phoneNumber; // Use email or phone for reset code delivery
    
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const resetCodeExpires = Date.now() + 30 * 60 * 1000; // 30 minutes expiry
    
    const key = `Admin:${identifier}`;
    resetCodes.set(key, { code: resetCode, expires: resetCodeExpires });

    await sendResetCode(contactField, resetCode);
    res.json({ message: `6-digit code sent to your ${contactField.includes('@') ? 'email' : 'phone'}. Expires in 30 minutes.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.verifyResetCode = async (req, res) => {
  const { identifier, code } = req.body;
  try {
    const key = `Admin:${identifier}`;
    const stored = resetCodes.get(key);

    if (!stored || stored.code !== code || Date.now() > stored.expires) {
      return res.status(400).json({ message: 'Invalid or expired code' });
    }

    res.json({ message: 'Code verified successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.resetPassword = async (req, res) => {
  const { identifier, code, newPassword } = req.body;
  try {
    const key = `Admin:${identifier}`;
    const stored = resetCodes.get(key);

    if (!stored || stored.code !== code || Date.now() > stored.expires) {
      return res.status(400).json({ message: 'Invalid or expired code' });
    }

    const [users] = await pool.execute(
      'SELECT * FROM Admin WHERE email = ? OR phoneNumber = ?',
      [identifier, identifier]
    );
    
    if (users.length === 0) return res.status(400).json({ message: 'User not found' });

    const admin = users[0];
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    
    await pool.execute(
      'UPDATE Admin SET password = ? WHERE adminId = ?',
      [hashedPassword, admin.adminId]
    );

    resetCodes.delete(key);
    res.json({ message: 'Password reset successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// Existing imports and code...

exports.getProfile = async (req, res) => {
  try {
    const token = req.headers.authorization.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const [admins] = await pool.execute(
      "SELECT adminId, adminName, email, phoneNumber, address FROM Admin WHERE adminId = ?",
      [decoded.id]
    );
    if (admins.length === 0) {
      return res.status(404).json({ message: "Admin not found" });
    }
    res.json(admins[0]);
  } catch (error) {
    console.error("Error fetching profile:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.updateProfile = async (req, res) => {
  const { fullName, email, phoneNumber, location } = req.body;
  try {
    const token = req.headers.authorization.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const [existingAdmin] = await pool.execute(
      "SELECT * FROM Admin WHERE (email = ? OR phoneNumber = ?) AND adminId != ?",
      [email, phoneNumber, decoded.id]
    );
    if (existingAdmin.length > 0) {
      return res.status(400).json({
        message: "An admin with this email or phone number already exists.",
      });
    }
    await pool.execute(
      "UPDATE Admin SET adminName = ?, email = ?, phoneNumber = ?, address = ? WHERE adminId = ?",
      [fullName, email, phoneNumber, location, decoded.id]
    );
    res.json({ message: "Profile updated successfully" });
  } catch (error) {
    console.error("Error updating profile:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.updatePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  try {
    const token = req.headers.authorization.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const [admins] = await pool.execute(
      "SELECT password FROM Admin WHERE adminId = ?",
      [decoded.id]
    );
    if (admins.length === 0) {
      return res.status(404).json({ message: "Admin not found" });
    }
    const isMatch = await bcrypt.compare(currentPassword, admins[0].password);
    if (!isMatch) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.execute(
      "UPDATE Admin SET password = ? WHERE adminId = ?",
      [hashedPassword, decoded.id]
    );
    res.json({ message: "Password updated successfully" });
  } catch (error) {
    console.error("Error updating password:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.deleteAccount = async (req, res) => {
  try {
    const token = req.headers.authorization.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    await pool.execute("DELETE FROM Admin WHERE adminId = ?", [decoded.id]);
    res.json({ message: "Account deleted successfully" });
  } catch (error) {
    console.error("Error deleting account:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};