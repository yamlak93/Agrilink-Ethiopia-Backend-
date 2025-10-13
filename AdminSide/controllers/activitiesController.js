const pool = require('../../config/db');
const jwt = require('jsonwebtoken');

exports.getRecentActivities = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [activities] = await pool.query(`
      SELECT 'farmer' AS type, farmerName AS name, location AS detail, createdAt AS activityDate FROM farmers
      WHERE createdAt >= NOW() - INTERVAL 24 HOUR
      
      UNION ALL
      
      SELECT 'buyer' AS type, buyerName AS name, NULL AS detail, createdAt AS activityDate FROM buyers
      WHERE createdAt >= NOW() - INTERVAL 24 HOUR

      UNION ALL

      SELECT 'product' AS type, productName AS name, quantity AS detail, createdAt AS activityDate FROM products
      WHERE createdAt >= NOW() - INTERVAL 24 HOUR

      UNION ALL
      
      SELECT 'order' AS type, orderId AS name, status AS detail, orderDate AS activityDate FROM orders
      WHERE orderDate >= NOW() - INTERVAL 24 HOUR

      UNION ALL
      
      SELECT 'delivery' AS type, deliveryId AS name, status AS detail, deliveryDate AS activityDate FROM delivery
      WHERE deliveryDate >= NOW() - INTERVAL 24 HOUR
      
      ORDER BY activityDate DESC
      LIMIT 5;
    `);

    // Map database results to a more readable format for the frontend
    const formattedActivities = activities.map(activity => {
      let title = "";
      let description = "";

      switch (activity.type) {
        case 'farmer':
          title = "New farmer registered";
          description = `${activity.name} from ${activity.detail} joined the platform`;
          break;
        case 'buyer':
          title = "New buyer registered";
          description = `${activity.name} joined the platform`;
          break;
        case 'product':
          title = "New product listed";
          description = `A new product, ${activity.name}, was added`;
          break;
        case 'order':
          title = "New order placed";
          description = `An order with ID ${activity.name} was placed`;
          break;
        case 'delivery':
          title = "Delivery completed";
          description = `Delivery for order ${activity.name} is now ${activity.detail}`;
          break;
        default:
          title = "New Activity";
          description = "An event occurred on the platform";
      }

      return {
        title,
        description,
        timestamp: activity.activityDate,
        type: activity.type
      };
    });

    res.status(200).json({ activities: formattedActivities });
  } catch (err) {
    console.error("Get recent activities error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch recent activities.", error: err.message });
  }
};