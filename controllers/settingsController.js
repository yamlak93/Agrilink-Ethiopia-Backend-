const pool = require("../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

// Fetch farmer profile
exports.getFarmer = async (req, res) => {
  try {
    const farmerId = req.params.farmerId;
    if (req.user.id !== farmerId) {
      return res.status(403).json({ message: "Unauthorized" });
    }

    const [farmer] = await pool.execute(
      "SELECT farmerName, phoneNumber, location FROM Farmers WHERE farmersId = ?",
      [farmerId]
    );

    if (farmer.length === 0) {
      return res.status(404).json({ message: "Farmer not found" });
    }

    res.status(200).json(farmer[0]);
  } catch (err) {
    console.error("Error fetching farmer:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// Update farmer profile
exports.updateFarmer = async (req, res) => {
  const { farmerName, phoneNumber, location } = req.body;
  try {
    const farmerId = req.params.farmerId;
    if (req.user.id !== farmerId) {
      return res.status(403).json({ message: "Unauthorized" });
    }

    await pool.execute(
      "UPDATE Farmers SET farmerName = ?, phoneNumber = ?, location = ? WHERE farmersId = ?",
      [farmerName, phoneNumber, location, farmerId]
    );

    res.status(200).json({ message: "Profile updated successfully" });
  } catch (err) {
    console.error("Error updating farmer:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// Update password
exports.updatePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  try {
    const farmerId = req.params.farmerId;
    if (req.user.id !== farmerId) {
      return res.status(403).json({ message: "Unauthorized" });
    }

    const [farmer] = await pool.execute(
      "SELECT password FROM Farmers WHERE farmersId = ?",
      [farmerId]
    );

    if (farmer.length === 0) {
      return res.status(404).json({ message: "Farmer not found" });
    }

    const isMatch = await bcrypt.compare(currentPassword, farmer[0].password);
    if (!isMatch) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.execute(
      "UPDATE Farmers SET password = ? WHERE farmersId = ?",
      [hashedPassword, farmerId]
    );

    res.status(200).json({ message: "Password updated successfully" });
  } catch (err) {
    console.error("Error updating password:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// Delete farmer account
exports.deleteFarmer = async (req, res) => {
  try {
    const farmerId = req.params.farmerId;
    if (req.user.id !== farmerId) {
      return res.status(403).json({ message: "Unauthorized" });
    }

    // Check if farmer exists before deletion
    const [farmer] = await pool.execute(
      "SELECT farmersId FROM Farmers WHERE farmersId = ?",
      [farmerId]
    );

    if (farmer.length === 0) {
      return res.status(404).json({ message: "Farmer not found" });
    }

    // Perform the deletion
    await pool.execute("DELETE FROM Farmers WHERE farmersId = ?", [farmerId]);

    res.status(200).json({ message: "Account deleted successfully" });
  } catch (err) {
    console.error("Error deleting farmer:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};