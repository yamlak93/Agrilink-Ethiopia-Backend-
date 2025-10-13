const pool = require('../../config/db');
const jwt = require('jsonwebtoken');

// Fetch all tips with market status details for Market Updates
exports.getAllTips = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [tips] = await pool.query(`
      SELECT 
        tipId AS id,
        category AS type,
        title,
        content AS description,
        DATE_FORMAT(postedAt, '%Y-%m-%d') AS date,
        NULL AS productName,
        NULL AS price,
        NULL AS unit
      FROM 
        tips
      WHERE
        category IN ('farmingTips', 'alert', 'resources')
      UNION
      SELECT 
        marketStatusId AS id,
        'market updates' AS type,
        CONCAT('Market Update for ', COALESCE(productName, 'Unknown')) AS title,
        COALESCE(
          CONCAT('Current price for ', COALESCE(productName, 'Unknown'), ' is ', COALESCE(price, 'N/A'), ' ETB per ', COALESCE(unit, 'N/A'), '.'),
          'No description available.'
        ) AS description,
        DATE_FORMAT(date, '%Y-%m-%d') AS date,
        COALESCE(productName, 'N/A') AS productName,
        COALESCE(CONCAT(price, ' ETB/', unit), 'N/A') AS price,
        COALESCE(unit, 'N/A') AS unit
      FROM 
        marketstatus
      ORDER BY 
        date DESC
    `);

    res.status(200).json({ tips });
  } catch (err) {
    console.error("Get all tips error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch tips.", error: err.message });
  }
};

// Create a new tip
exports.createTip = async (req, res) => {
  try {
    let { title, content, category, productName, price, unit } = req.body;
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    if (!category) {
      return res.status(400).json({ message: "Category is required." });
    }

    const tipId = `TIP-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    if (category === 'market updates') {
      if (!productName || !price || !unit) {
        return res.status(400).json({ message: "Product name, price, and unit are required for Market Updates." });
      }
      // Insert into marketstatus table (no title column)
      await pool.query(
        "INSERT INTO marketstatus (marketStatusId, productName, price, unit, date) VALUES (?, ?, ?, ?, CURDATE())",
        [tipId, productName, price, unit]
      );
    } else {
      if (!title || !content) {
        return res.status(400).json({ message: "Title and content are required for non-Market Updates tips." });
      }
      // Insert into tips table
      await pool.query(
        "INSERT INTO tips (tipId, title, content, category) VALUES (?, ?, ?, ?)",
        [tipId, title, content, category]
      );
    }

    res.status(201).json({ message: "Tip created successfully.", tipId });
  } catch (err) {
    console.error("Create tip error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to create tip.", error: err.message });
  }
};

// Update a tip
exports.updateTip = async (req, res) => {
  try {
    const { tipId } = req.params;
    let { title, content, category, productName, price, unit } = req.body;
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    if (!category) {
      return res.status(400).json({ message: "Category is required." });
    }

    if (category === 'market updates') {
      if (!productName || !price || !unit) {
        return res.status(400).json({ message: "Product name, price, and unit are required for Market Updates." });
      }
      // Check if tip exists in marketstatus
      const [marketStatus] = await pool.query(
        "SELECT 1 FROM marketstatus WHERE marketStatusId = ?",
        [tipId]
      );
      if (marketStatus.length > 0) {
        // Update marketstatus (no title column)
        await pool.query(
          "UPDATE marketstatus SET productName = ?, price = ?, unit = ?, date = CURDATE() WHERE marketStatusId = ?",
          [productName, price, unit, tipId]
        );
      } else {
        // Delete from tips if exists
        await pool.query(
          "DELETE FROM tips WHERE tipId = ?",
          [tipId]
        );
        // Insert into marketstatus
        await pool.query(
          "INSERT INTO marketstatus (marketStatusId, productName, price, unit, date) VALUES (?, ?, ?, ?, CURDATE())",
          [tipId, productName, price, unit]
        );
      }
    } else {
      if (!title || !content) {
        return res.status(400).json({ message: "Title and content are required for non-Market Updates tips." });
      }
      // Check if tip exists in tips
      const [existingTip] = await pool.query(
        "SELECT 1 FROM tips WHERE tipId = ?",
        [tipId]
      );
      if (existingTip.length > 0) {
        // Update tips
        await pool.query(
          "UPDATE tips SET title = ?, content = ?, category = ? WHERE tipId = ?",
          [title, content, category, tipId]
        );
      } else {
        // Delete from marketstatus if exists
        await pool.query(
          "DELETE FROM marketstatus WHERE marketStatusId = ?",
          [tipId]
        );
        // Insert into tips
        await pool.query(
          "INSERT INTO tips (tipId, title, content, category) VALUES (?, ?, ?, ?)",
          [tipId, title, content, category]
        );
      }
    }

    res.status(200).json({ message: `Tip ${tipId} updated successfully.` });
  } catch (err) {
    console.error("Update tip error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to update tip.", error: err.message });
  }
};

// Delete a tip
exports.deleteTip = async (req, res) => {
  try {
    const { tipId } = req.params;
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    if (!tipId) {
      return res.status(400).json({ message: "Tip ID is required." });
    }

    // Delete from both tables to ensure consistency
    await pool.query(
      "DELETE FROM marketstatus WHERE marketStatusId = ?",
      [tipId]
    );
    await pool.query(
      "DELETE FROM tips WHERE tipId = ?",
      [tipId]
    );

    res.status(200).json({ message: `Tip ${tipId} deleted successfully.` });
  } catch (err) {
    console.error("Delete tip error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to delete tip.", error: err.message });
  }
};