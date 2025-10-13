const pool = require('../../config/db');
const jwt = require('jsonwebtoken');

// Get analytics summary: total users, active users, engagement rate, buyer satisfaction, and percentage changes
exports.getFarmersSummary = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const currentDate = new Date(); // 06:17 PM EAT, September 28, 2025
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1; // JS months are 0-based
    const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const lastYear = currentMonth === 1 ? currentYear - 1 : currentYear;

    // Current and last month date ranges
    const currentStart = `${currentYear}-${currentMonth.toString().padStart(2, '0')}-01`;
    const currentEnd = `${currentYear}-${currentMonth.toString().padStart(2, '0')}-${currentDate.getDate().toString().padStart(2, '0')}`;
    const lastStart = `${lastYear}-${lastMonth.toString().padStart(2, '0')}-01`;
    const lastEnd = `${lastYear}-${lastMonth.toString().padStart(2, '0')}-${new Date(lastYear, lastMonth, 0).getDate().toString().padStart(2, '0')}`;

    // Total registered users (all statuses)
    const [userCounts] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM farmers) + (SELECT COUNT(*) FROM buyers) as totalUsers,
        (SELECT COUNT(*) FROM farmers WHERE DATE(createdAt) BETWEEN ? AND ?) +
        (SELECT COUNT(*) FROM buyers WHERE DATE(createdAt) BETWEEN ? AND ?) as currentMonthUsers,
        (SELECT COUNT(*) FROM farmers WHERE DATE(createdAt) BETWEEN ? AND ?) +
        (SELECT COUNT(*) FROM buyers WHERE DATE(createdAt) BETWEEN ? AND ?) as lastMonthUsers
    `, [currentStart, currentEnd, currentStart, currentEnd, lastStart, lastEnd, lastStart, lastEnd]);

    const { totalUsers, currentMonthUsers, lastMonthUsers } = userCounts[0];

    // Active users (only 'Active' status for summary card)
    const [activeCounts] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM farmers WHERE UPPER(accountStatus) = 'ACTIVE') +
        (SELECT COUNT(*) FROM buyers WHERE UPPER(accountStatus) = 'ACTIVE') as activeUsers,
        (SELECT COUNT(*) FROM farmers WHERE UPPER(accountStatus) = 'ACTIVE' AND DATE(createdAt) BETWEEN ? AND ?) +
        (SELECT COUNT(*) FROM buyers WHERE UPPER(accountStatus) = 'ACTIVE' AND DATE(createdAt) BETWEEN ? AND ?) as currentMonthActive,
        (SELECT COUNT(*) FROM farmers WHERE UPPER(accountStatus) = 'ACTIVE' AND DATE(createdAt) BETWEEN ? AND ?) +
        (SELECT COUNT(*) FROM buyers WHERE UPPER(accountStatus) = 'ACTIVE' AND DATE(createdAt) BETWEEN ? AND ?) as lastMonthActive
    `, [currentStart, currentEnd, currentStart, currentEnd, lastStart, lastEnd, lastStart, lastEnd]);

    const { activeUsers, currentMonthActive, lastMonthActive } = activeCounts[0];

    // Engaged users (based on activity in products or orders, no double-counting)
    const [engagedCounts] = await pool.query(`
      SELECT
        COUNT(DISTINCT e.userId) as engagedUsers,
        COUNT(DISTINCT CASE WHEN DATE(e.createdAt) BETWEEN ? AND ? THEN e.userId END) as currentMonthEngaged,
        COUNT(DISTINCT CASE WHEN DATE(e.createdAt) BETWEEN ? AND ? THEN e.userId END) as lastMonthEngaged
      FROM (
        -- Farmers engaged: listed product or got an order
        SELECT p.createdAt, f.farmersId AS userId
        FROM farmers f
        LEFT JOIN products p ON f.farmersId = p.farmerId AND p.status = 'available'
        LEFT JOIN orders o ON f.farmersId = o.farmerId
        WHERE p.farmerId IS NOT NULL OR o.farmerId IS NOT NULL
        UNION
        -- Buyers engaged: placed an order
        SELECT o.orderDate AS createdAt, b.buyerId AS userId
        FROM buyers b
        JOIN orders o ON b.buyerId = o.buyerId
      ) e
    `, [currentStart, currentEnd, lastStart, lastEnd]);

    const { engagedUsers, currentMonthEngaged, lastMonthEngaged } = engagedCounts[0];

    // Buyer satisfaction (overall, current month, and last month)
    const [reviewStats] = await pool.query(`
      SELECT 
        SUM(stars) AS totalStars,
        COUNT(stars) AS reviewCount,
        SUM(CASE WHEN DATE(createdAt) BETWEEN ? AND ? THEN stars ELSE 0 END) AS currentMonthStars,
        COUNT(CASE WHEN DATE(createdAt) BETWEEN ? AND ? THEN stars END) AS currentMonthReviewCount,
        SUM(CASE WHEN DATE(createdAt) BETWEEN ? AND ? THEN stars ELSE 0 END) AS lastMonthStars,
        COUNT(CASE WHEN DATE(createdAt) BETWEEN ? AND ? THEN stars END) AS lastMonthReviewCount
      FROM userreviews
    `, [currentStart, currentEnd, currentStart, currentEnd, lastStart, lastEnd, lastStart, lastEnd]);

    const { totalStars, reviewCount, currentMonthStars, currentMonthReviewCount, lastMonthStars, lastMonthReviewCount } = reviewStats[0] || { totalStars: 0, reviewCount: 0, currentMonthStars: 0, currentMonthReviewCount: 0, lastMonthStars: 0, lastMonthReviewCount: 0 };
    const buyerSatisfaction = reviewCount > 0 ? parseFloat((totalStars / reviewCount).toFixed(1)) : 0;
    const currentMonthReview = currentMonthReviewCount > 0 ? parseFloat((currentMonthStars / currentMonthReviewCount).toFixed(1)) : 0;
    const lastMonthReview = lastMonthReviewCount > 0 ? parseFloat((lastMonthStars / lastMonthReviewCount).toFixed(1)) : 0;

    // Calculate percentage changes
    const userPercentageChange = lastMonthUsers > 0
      ? ((currentMonthUsers - lastMonthUsers) / lastMonthUsers) * 100
      : currentMonthUsers > 0 ? 100 : 0;

    const activePercentageChange = lastMonthActive > 0
      ? ((currentMonthActive - lastMonthActive) / lastMonthActive) * 100
      : currentMonthActive > 0 ? 100 : 0;

    // ----------------------------------------------------------------
    // 🎯 UPDATED ENGAGEMENT RATE CALCULATION: (Current Month Engaged / Total Users) * 100
    // ----------------------------------------------------------------
    const engagementRate = totalUsers > 0 
      ? parseFloat(((currentMonthEngaged / totalUsers) * 100).toFixed(2))
      : 0;

    const engagementPercentageChange = lastMonthEngaged > 0
      ? parseFloat(((currentMonthEngaged - lastMonthEngaged) / lastMonthEngaged) * 100).toFixed(2)
      : currentMonthEngaged > 0 ? 100.00 : 0.00;

    res.status(200).json({
      totalUsers,
      activeUsers,
      engagedUsers,
      currentMonthEngaged,
      lastMonthEngaged,
      engagementRate, // Now reflects (Current Month Engaged / Total Users) * 100
      buyerSatisfaction,
      currentMonthReview,
      lastMonthReview,
      userPercentageChange: parseFloat(userPercentageChange.toFixed(2)),
      activePercentageChange: parseFloat(activePercentageChange.toFixed(2)),
      engagementPercentageChange: parseFloat(engagementPercentageChange)
    });
  } catch (err) {
    console.error("Get analytics summary error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch analytics summary.", error: err.message });
  }
};

// New route to get activity trends by month
exports.getActivityTrends = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const currentDate = new Date(); // 06:17 PM EAT, September 28, 2025
    const currentYear = currentDate.getFullYear();

    // Count activities (product listings, orders, reviews) by month for the current year
    const [activityCounts] = await pool.query(`
      SELECT 
        MONTH(createdAt) AS month,
        COUNT(*) AS activityCount
      FROM (
        SELECT createdAt FROM products
        UNION ALL
        SELECT orderDate AS createdAt FROM orders
        UNION ALL
        SELECT createdAt FROM userreviews
      ) AS allActivities
      WHERE YEAR(createdAt) = ?
      GROUP BY MONTH(createdAt)
      ORDER BY month
    `, [currentYear]);

    // Prepare data for the chart
    const months = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
    ];
    const activityData = Array(12).fill(0);
    activityCounts.forEach(row => {
      activityData[row.month - 1] = row.activityCount;
    });

    res.status(200).json({
      labels: months,
      datasets: [{
        label: "Total Activities",
        data: activityData,
        borderColor: "rgba(54, 162, 235, 1)",
        backgroundColor: "rgba(54, 162, 235, 0.2)",
        fill: true,
        tension: 0.4
      }]
    });
  } catch (err) {
    console.error("Get activity trends error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch activity trends.", error: err.message });
  }
};

// New route to get yield by crop
exports.getYieldByCrop = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    // Calculate total yield in kg by crop type
    const [yieldData] = await pool.query(`
      SELECT 
        productName,
        SUM(CASE 
          WHEN unit = 'Quintal' THEN quantity * 100 
          WHEN unit = 'kg' THEN quantity 
          ELSE quantity END) AS totalYieldKg
      FROM products
      WHERE status = 'available'
      GROUP BY productName
      HAVING totalYieldKg > 0
      ORDER BY totalYieldKg DESC
    `);

    // Prepare data for the chart
    const labels = yieldData.map(row => row.productName);
    const data = yieldData.map(row => row.totalYieldKg);

    res.status(200).json({
      labels: labels,
      datasets: [{
        label: "Yield (kg)",
        data: data,
        backgroundColor: ["#ff6384", "#36a2eb", "#ffcd56", "#4bc0c0", "#9966ff"],
        borderColor: ["#ff6384", "#36a2eb", "#ffcd56", "#4bc0c0", "#9966ff"],
        borderWidth: 1
      }]
    });
  } catch (err) {
    console.error("Get yield by crop error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch yield by crop.", error: err.message });
  }
};