const pool = require('../../config/db');
const jwt = require('jsonwebtoken');

exports.getTotalFarmers = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [counts] = await pool.query(`
      SELECT
        COUNT(*) as totalFarmers,
        COUNT(CASE WHEN YEAR(createdAt) = YEAR(CURDATE() - INTERVAL 1 MONTH) AND MONTH(createdAt) = MONTH(CURDATE() - INTERVAL 1 MONTH) THEN 1 END) as lastMonthFarmers,
        COUNT(CASE WHEN YEAR(createdAt) = YEAR(CURDATE()) AND MONTH(createdAt) = MONTH(CURDATE()) THEN 1 END) as currentMonthFarmers
      FROM farmers
      WHERE accountStatus = 'active';
    `);

    const { totalFarmers, lastMonthFarmers, currentMonthFarmers } = counts[0];

    let percentageChange = 0;
    if (lastMonthFarmers > 0) {
      percentageChange = ((currentMonthFarmers - lastMonthFarmers) / lastMonthFarmers) * 100;
    } else if (currentMonthFarmers > 0) {
      percentageChange = 100;
    }

    res.status(200).json({
      totalFarmers,
      percentageChange: parseFloat(percentageChange.toFixed(2))
    });
  } catch (err) {
    console.error("Get total farmers error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch total farmers.", error: err.message });
  }
};

exports.getTotalBuyers = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [counts] = await pool.query(`
      SELECT
        COUNT(*) as totalBuyers,
        COUNT(CASE WHEN YEAR(createdAt) = YEAR(CURDATE() - INTERVAL 1 MONTH) AND MONTH(createdAt) = MONTH(CURDATE() - INTERVAL 1 MONTH) THEN 1 END) as lastMonthBuyers,
        COUNT(CASE WHEN YEAR(createdAt) = YEAR(CURDATE()) AND MONTH(createdAt) = MONTH(CURDATE()) THEN 1 END) as currentMonthBuyers
      FROM buyers
      WHERE accountStatus = 'active';
    `);

    const { totalBuyers, lastMonthBuyers, currentMonthBuyers } = counts[0];

    let percentageChange = 0;
    if (lastMonthBuyers > 0) {
      percentageChange = ((currentMonthBuyers - lastMonthBuyers) / lastMonthBuyers) * 100;
    } else if (currentMonthBuyers > 0) {
      percentageChange = 100;
    }

    res.status(200).json({
      totalBuyers,
      percentageChange: parseFloat(percentageChange.toFixed(2))
    });
  } catch (err) {
    console.error("Get total buyers error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch total buyers.", error: err.message });
  }
};

// Updated endpoints to fetch all farmers and buyers without pagination
exports.getAllFarmers = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [countResult] = await pool.query(
      "SELECT COUNT(*) as total FROM farmers WHERE accountStatus IN ('active', 'blocked')"
    );
    const total = countResult[0].total;

    const [rows] = await pool.query(
      "SELECT farmersId AS id, farmerName AS name, phoneNumber AS phone, location AS region, accountStatus AS status, createdAt AS joinDate FROM farmers WHERE accountStatus IN ('active', 'blocked')"
    );

    res.status(200).json({ users: rows, total });
  } catch (err) {
    console.error("Get all farmers error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch farmers.", error: err.message });
  }
};

exports.getAllBuyers = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [countResult] = await pool.query(
      "SELECT COUNT(*) as total FROM buyers WHERE accountStatus IN ('active', 'blocked')"
    );
    const total = countResult[0].total;

    const [rows] = await pool.query(
      "SELECT buyerId AS id, buyerName AS name, email, phoneNumber AS phone, address AS region, accountStatus AS status, createdAt AS joinDate FROM buyers WHERE accountStatus IN ('active', 'blocked')"
    );

    res.status(200).json({ users: rows, total });
  } catch (err) {
    console.error("Get all buyers error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch buyers.", error: err.message });
  }
};

// Existing endpoint to update a user
exports.updateUser = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const { id } = req.params;
    const { name, email, phone, role, region, status } = req.body;

    console.log("Update request for ID:", id, "with body:", req.body); // Debug log

    // Determine table based on role, fallback to ID prefix
    const table = role === 'Farmer' ? 'farmers' : role === 'Buyer' ? 'buyers' : id.startsWith('F') ? 'farmers' : id.startsWith('B') ? 'buyers' : null;
    const idColumn = table === 'farmers' ? 'farmersId' : 'buyerId';

    if (!table) {
      return res.status(400).json({ message: "Invalid user ID or role format" });
    }

    // Prepare the update fields, excluding email for farmers
    const updateFields = [];
    const values = [];
    let index = 1;

    if (name) {
      updateFields.push(`${table === 'farmers' ? 'farmerName' : 'buyerName'} = ?`);
      values.push(name);
      index++;
    }
    if (table !== 'farmers' && email) {
      updateFields.push('email = ?');
      values.push(email);
      index++;
    }
    if (phone) {
      updateFields.push('phoneNumber = ?');
      values.push(phone);
      index++;
    }
    if (region) {
      updateFields.push(`${table === 'farmers' ? 'location' : 'address'} = ?`);
      values.push(region);
      index++;
    }
    if (status) {
      updateFields.push('accountStatus = ?');
      values.push(status);
      index++;
    }

    if (updateFields.length === 0) {
      return res.status(400).json({ message: "No fields to update" });
    }

    values.push(id); // Add the ID for the WHERE clause

    const query = `UPDATE ${table} SET ${updateFields.join(', ')} WHERE ${idColumn} = ?`;
    console.log("Executing update query:", query, "with values:", values); // Debug log
    const [result] = await pool.query(query, values);

    if (result.affectedRows === 0) {
      console.log("No rows affected, user not found with ID:", id); // Debug log
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({ message: "User updated successfully" });
  } catch (err) {
    console.error("Update user error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to update user.", error: err.message });
  }
};

// Existing endpoint to delete a user
exports.deleteUser = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const { id } = req.params;

    console.log("Delete request for ID:", id); // Debug log

    // Check both tables to find the user
    const [farmersResult] = await pool.query(
      "SELECT farmersId AS id FROM farmers WHERE farmersId = ?",
      [id]
    );
    const [buyersResult] = await pool.query(
      "SELECT buyerId AS id FROM buyers WHERE buyerId = ?",
      [id]
    );

    if (farmersResult.length === 0 && buyersResult.length === 0) {
      console.log("User not found in either table for ID:", id); // Debug log
      return res.status(404).json({ message: "User not found" });
    }

    const table = farmersResult.length > 0 ? 'farmers' : 'buyers';
    const idColumn = farmersResult.length > 0 ? 'farmersId' : 'buyerId';

    console.log("Deleting from table:", table, "with ID column:", idColumn); // Debug log
    const [result] = await pool.query(
      `DELETE FROM ${table} WHERE ${idColumn} = ?`,
      [id]
    );

    if (result.affectedRows === 0) {
      console.log("No rows deleted, user not found with ID:", id); // Debug log
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({ message: "User deleted successfully" });
  } catch (err) {
    console.error("Delete user error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to delete user.", error: err.message });
  }
};