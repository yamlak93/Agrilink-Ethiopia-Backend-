// controllers/settingsController.js
const pool = require('../config/db');

exports.getFarmerProfile = async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT farmerName, phoneNumber, location FROM Farmers WHERE farmersId = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: 'Farmer not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

exports.updateFarmerProfile = async (req, res) => {
  const { farmerName, phoneNumber, location } = req.body;
  try {
    await pool.execute(
      'UPDATE Farmers SET farmerName = ?, phoneNumber = ?, location = ? WHERE farmersId = ?',
      [farmerName, phoneNumber, location, req.params.id]
    );
    res.json({ message: 'Profile updated' });
  } catch (err) {
    res.status(500).json({ message: 'Update failed' });
  }
};

exports.changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  try {
    const [rows] = await pool.execute('SELECT password FROM Farmers WHERE farmersId = ?', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: 'User not found' });

    const match = await require('bcryptjs').compare(currentPassword, rows[0].password);
    if (!match) return res.status(400).json({ message: 'Current password incorrect' });

    const hashed = await require('bcryptjs').hash(newPassword, 10);
    await pool.execute('UPDATE Farmers SET password = ? WHERE farmersId = ?', [hashed, req.params.id]);
    res.json({ message: 'Password updated' });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

exports.getBankDetails = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, chapa_bank_id as bankId, account_number as accountNumber, account_name as accountName, is_verified as isVerified, is_default as isDefault FROM farmer_bank_details WHERE farmer_id = ?',
      [req.params.id]
    );
    res.json({ bankDetails: rows });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch bank details' });
  }
};

exports.addBankDetail = async (req, res) => {
  const { bankId, accountNumber, accountName, isDefault } = req.body;
  try {
    if (isDefault) {
      await pool.execute('UPDATE farmer_bank_details SET is_default = 0 WHERE farmer_id = ?', [req.params.id]);
    }

    const [result] = await pool.execute(
      `INSERT INTO farmer_bank_details 
       (farmer_id, chapa_bank_id, account_number, account_name, is_verified, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, NOW(), NOW())`,
      [req.params.id, bankId, accountNumber, accountName, isDefault ? 1 : 0]
    );

    const [newRow] = await pool.execute('SELECT * FROM farmer_bank_details WHERE id = ?', [result.insertId]);
    res.status(201).json({ bankDetail: newRow[0] });
  } catch (err) {
    res.status(500).json({ message: 'Failed to add bank' });
  }
};

exports.updateBankDetail = async (req, res) => {
  const { bankId, accountNumber, accountName, isDefault } = req.body;
  try {
    if (isDefault) {
      await pool.execute('UPDATE farmer_bank_details SET is_default = 0 WHERE farmer_id = ?', [req.params.id]);
    }

    await pool.execute(
      `UPDATE farmer_bank_details 
       SET chapa_bank_id = ?, account_number = ?, account_name = ?, is_default = ?, updated_at = NOW()
       WHERE id = ? AND farmer_id = ?`,
      [bankId, accountNumber, accountName, isDefault ? 1 : 0, req.params.bankId, req.params.id]
    );

    const [updated] = await pool.execute('SELECT * FROM farmer_bank_details WHERE id = ?', [req.params.bankId]);
    res.json({ bankDetail: updated[0] });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update bank' });
  }
};

exports.deleteFarmer = async (req, res) => {
  try {
    await pool.execute('DELETE FROM Farmers WHERE farmersId = ?', [req.params.id]);
    res.json({ message: 'Account deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Deletion failed' });
  }
};