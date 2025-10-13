const pool = require("../config/db");
const jwt = require("jsonwebtoken");

exports.getFarmingTips = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      console.log("No token provided in request headers");
      return res.status(401).json({ message: "No token" });
    }

    jwt.verify(token, process.env.JWT_SECRET);
    console.log("Token verified successfully");
    const [tips] = await pool.execute(
      `SELECT tipId, title, category, postedAt AS date, content 
       FROM tips 
       WHERE category = 'farmingTips'
       ORDER BY postedAt DESC`
    );
    console.log("Fetched farming tips from database:", tips);

    if (!tips.length) {
      console.log("No farming tips found in the database");
      return res.status(200).json({ tips: [], message: "No farming tips available" });
    }

    res.status(200).json({ tips });
  } catch (err) {
    console.error("Error fetching farming tips:", {
      message: err.message,
      stack: err.stack,
      response: err.response?.data,
    });
    res.status(500).json({ message: "Failed to fetch farming tips", error: err.message });
  }
};

exports.getAlerts = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "No token" });

    jwt.verify(token, process.env.JWT_SECRET);
    const [alerts] = await pool.execute(
      `SELECT tipId AS alertId, title, category, postedAt AS date, content 
       FROM tips 
       WHERE category = 'alert'
       ORDER BY postedAt DESC`
    );

    res.status(200).json({ alerts });
  } catch (err) {
    console.error("Error fetching alerts:", err);
    res.status(500).json({ message: "Failed to fetch alerts", error: err.message });
  }
};

exports.getMarketStatus = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "No token" });

    jwt.verify(token, process.env.JWT_SECRET);
    const [marketData] = await pool.execute(
      `SELECT marketStatusId, productName, price, unit, date 
       FROM marketstatus 
       ORDER BY date DESC`
    );
    console.log("Fetched market status from database:", marketData);

    res.status(200).json({ marketData });
  } catch (err) {
    console.error("Error fetching market status:", err);
    res.status(500).json({ message: "Failed to fetch market status", error: err.message });
  }
};

exports.getResources = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      console.log("No token provided in request headers");
      return res.status(401).json({ message: "No token" });
    }

    jwt.verify(token, process.env.JWT_SECRET);
    console.log("Token verified successfully");
    const [resources] = await pool.execute(
      `SELECT tipId, title, category, postedAt AS date, content 
       FROM tips 
       WHERE category = 'resources'
       ORDER BY postedAt DESC`
    );
    console.log("Fetched resources from database:", resources);

    if (!resources.length) {
      console.log("No resources found in the database");
      return res.status(200).json({ resources: [], message: "No resources available" });
    }

    res.status(200).json({ resources });
  } catch (err) {
    console.error("Error fetching resources:", {
      message: err.message,
      stack: err.stack,
      response: err.response?.data,
    });
    res.status(500).json({ message: "Failed to fetch resources", error: err.message });
  }
};