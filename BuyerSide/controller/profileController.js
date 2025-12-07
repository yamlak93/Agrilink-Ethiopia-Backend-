const pool = require('../../config/db');

// GET BUYER PROFILE DATA
exports.getBuyerProfile = async (req, res) => {
  const buyerId = req.user.id;
  try {
    const [buyers] = await pool.execute(
      `SELECT 
         buyerId,
         buyerName,
         email,
         phoneNumber,
         address,
         createdAt,
         accountStatus
       FROM buyers
       WHERE buyerId = ?`,
      [buyerId]
    );

    if (buyers.length === 0) {
      return res.status(404).json({ message: "Buyer not found" });
    }

    const buyer = buyers[0];
    // Remove sensitive data if needed
    res.json(buyer);
  } catch (err) {
    console.error("Error fetching buyer profile:", err);
    res.status(500).json({ message: "Failed to fetch profile" });
  }
};

// UPDATE BUYER PROFILE
exports.updateBuyerProfile = async (req, res) => {
  const buyerId = req.user.id;
  const { buyerName, email, phoneNumber, address } = req.body;
  
  try {
    // Validate input
    if (!buyerName || !phoneNumber) {
      return res.status(400).json({ message: "Name and phone number are required" });
    }

    // Check if phone number is being changed and if it's already taken by another buyer
    if (phoneNumber) {
      const [existingPhone] = await pool.execute(
        'SELECT buyerId FROM buyers WHERE phoneNumber = ? AND buyerId != ?',
        [phoneNumber, buyerId]
      );
      if (existingPhone.length > 0) {
        return res.status(400).json({ message: "Phone number already in use by another account" });
      }
    }

    // Check if email is being changed and if it's already taken by another buyer
    if (email && email.trim()) {
      const [existingEmail] = await pool.execute(
        'SELECT buyerId FROM buyers WHERE email = ? AND buyerId != ?',
        [email, buyerId]
      );
      if (existingEmail.length > 0) {
        return res.status(400).json({ message: "Email already in use by another account" });
      }
    }

    // Update buyer profile
    await pool.execute(
      `UPDATE buyers 
       SET buyerName = ?, 
           email = ?, 
           phoneNumber = ?, 
           address = ?
       WHERE buyerId = ?`,
      [buyerName, email || null, phoneNumber, address || null, buyerId]
    );

    // Fetch updated profile
    const [updatedBuyer] = await pool.execute(
      `SELECT buyerId, buyerName, email, phoneNumber, address, createdAt, accountStatus
       FROM buyers WHERE buyerId = ?`,
      [buyerId]
    );

    res.json({ 
      message: "Profile updated successfully",
      buyer: updatedBuyer[0]
    });
  } catch (err) {
    console.error("Error updating buyer profile:", err);
    res.status(500).json({ message: "Failed to update profile" });
  }
};

// DELETE BUYER ACCOUNT
exports.deleteBuyerAccount = async (req, res) => {
  const buyerId = req.user.id;
  const conn = await pool.getConnection();
  
  try {
    await conn.beginTransaction();

    // Check if buyer has pending orders
    const [pendingOrders] = await conn.execute(
      `SELECT COUNT(*) as count FROM orders 
       WHERE buyerId = ? AND status IN ('pending', 'processing', 'in transit')`,
      [buyerId]
    );

    if (pendingOrders[0].count > 0) {
      await conn.rollback();
      return res.status(400).json({ 
        message: "Cannot delete account with pending orders. Please wait for all orders to be completed or cancelled."
      });
    }

    // Delete related data
    // 1. Delete user reviews
    await conn.execute('DELETE FROM userreviews WHERE userId = ?', [buyerId]);

    // 2. Delete order details for completed orders
    await conn.execute(
      `DELETE FROM orderdetails WHERE orderId IN 
       (SELECT orderId FROM orders WHERE buyerId = ?)`,
      [buyerId]
    );

    // 3. Delete orders
    await conn.execute('DELETE FROM orders WHERE buyerId = ?', [buyerId]);

    // 4. Finally, delete the buyer account
    const [result] = await conn.execute(
      'DELETE FROM buyers WHERE buyerId = ?',
      [buyerId]
    );

    if (result.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ message: "Buyer account not found" });
    }

    await conn.commit();
    res.json({ message: "Account deleted successfully" });
  } catch (err) {
    await conn.rollback();
    console.error("Error deleting buyer account:", err);
    res.status(500).json({ message: "Failed to delete account" });
  } finally {
    conn.release();
  }
};

// ADD THIS FUNCTION
// CHANGE BUYER PASSWORD - FARMER STYLE
exports.changeBuyerPassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const buyerId = req.user.id; // From JWT middleware

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ message: "Both passwords are required" });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ message: "New password must be at least 6 characters" });
  }

  try {
    const [rows] = await pool.execute(
      "SELECT password FROM buyers WHERE buyerId = ?",
      [buyerId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "Buyer not found" });
    }

    const bcrypt = require("bcryptjs");
    const isMatch = await bcrypt.compare(currentPassword, rows[0].password);
    if (!isMatch) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await pool.execute(
      "UPDATE buyers SET password = ? WHERE buyerId = ?",
      [hashedPassword, buyerId]
    );

    res.json({ message: "Password updated successfully" });
  } catch (err) {
    console.error("Password change error:", err);
    res.status(500).json({ message: "Server error" });
  }
};