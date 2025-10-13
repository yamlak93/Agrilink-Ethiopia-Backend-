const pool = require("../config/db");
const jwt = require("jsonwebtoken");

exports.getFarmLocations = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id; // Get from token, not params for security

    const [locations] = await pool.execute(
      `SELECT farmerLocationId, farmName, farmLocation 
       FROM farmerlocations 
       WHERE farmerId = ? 
       ORDER BY farmerLocationId DESC`,
      [farmerId]
    );

    res.status(200).json({ locations });
  } catch (err) {
    console.error("Error fetching farm locations:", err);
    res.status(500).json({ message: "Failed to fetch farm locations", error: err.message });
  }
};

exports.addFarmLocation = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id; // Use from token for security

    const { farmName, farmLocation } = req.body;
    const farmerLocationId = `LOC${Date.now()}`;

    await pool.execute(
      `INSERT INTO farmerlocations (farmerLocationId, farmerId, farmName, farmLocation) 
       VALUES (?, ?, ?, ?)`,
      [farmerLocationId, farmerId, farmName, farmLocation]
    );

    const [newLocation] = await pool.execute(
      `SELECT farmerLocationId, farmName, farmLocation 
       FROM farmerlocations 
       WHERE farmerLocationId = ?`,
      [farmerLocationId]
    );

    res.status(201).json({ location: newLocation[0] });
  } catch (err) {
    console.error("Error adding farm location:", err);
    res.status(500).json({ message: "Failed to add farm location", error: err.message });
  }
};

exports.updateFarmLocation = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id; // Verify ownership

    const { farmName, farmLocation } = req.body;
    const farmerLocationId = req.params.farmerLocationId;

    // Verify ownership
    const [ownership] = await pool.execute(
      `SELECT * FROM farmerlocations WHERE farmerLocationId = ? AND farmerId = ?`,
      [farmerLocationId, farmerId]
    );
    if (!ownership.length) return res.status(403).json({ message: "Unauthorized" });

    await pool.execute(
      `UPDATE farmerlocations 
       SET farmName = ?, farmLocation = ? 
       WHERE farmerLocationId = ?`,
      [farmName, farmLocation, farmerLocationId]
    );

    const [updatedLocation] = await pool.execute(
      `SELECT farmerLocationId, farmName, farmLocation 
       FROM farmerlocations 
       WHERE farmerLocationId = ?`,
      [farmerLocationId]
    );

    res.status(200).json({ location: updatedLocation[0] });
  } catch (err) {
    console.error("Error updating farm location:", err);
    res.status(500).json({ message: "Failed to update farm location", error: err.message });
  }
};

exports.deleteFarmLocation = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "No token" });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const farmerId = decoded.id; // Verify ownership

    const farmerLocationId = req.params.farmerLocationId;

    // Verify ownership
    const [ownership] = await pool.execute(
      `SELECT * FROM farmerlocations WHERE farmerLocationId = ? AND farmerId = ?`,
      [farmerLocationId, farmerId]
    );
    if (!ownership.length) return res.status(403).json({ message: "Unauthorized" });

    await pool.execute(
      `DELETE FROM farmerlocations WHERE farmerLocationId = ?`,
      [farmerLocationId]
    );

    res.status(200).json({ message: "Farm location deleted" });
  } catch (err) {
    console.error("Error deleting farm location:", err);
    res.status(500).json({ message: "Failed to delete farm location", error: err.message });
  }
};