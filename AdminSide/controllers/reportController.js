const db = require('../../config/db');

// Helper function to format date for SQL queries (date-only)
const formatDateForMySQL = (date) => {
  try {
    const formatted = new Date(date).toISOString().split('T')[0]; // Extracts 'YYYY-MM-DD'
    if (isNaN(new Date(formatted))) {
      throw new Error(`Invalid date format: ${date}`);
    }
    return formatted;
  } catch (error) {
    throw new Error(`Date formatting error: ${error.message}`);
  }
};

const reportController = {
  getOverviewReport: async (req, res) => {
    const { startDate, endDate } = req.query;
    try {
      if (!startDate || !endDate) {
        return res.status(400).json({ error: 'Start date and end date are required' });
      }

      const start = formatDateForMySQL(startDate);
      const end = formatDateForMySQL(endDate);
      console.log(`Fetching overview report for ${start} to ${end}`);

      // Total Users (Farmers + Buyers)
      const [totalUsersResult] = await db.query(`
        SELECT 
          (SELECT COUNT(*) FROM farmers WHERE DATE(createdAt) BETWEEN ? AND ?) +
          (SELECT COUNT(*) FROM buyers WHERE DATE(createdAt) BETWEEN ? AND ?) AS totalUsers
      `, [start, end, start, end]);

      // Total Farmers
      const [totalFarmersResult] = await db.query(`
        SELECT COUNT(*) AS totalFarmers 
        FROM farmers 
        WHERE DATE(createdAt) BETWEEN ? AND ?
      `, [start, end]);

      // Total Buyers
      const [totalBuyersResult] = await db.query(`
        SELECT COUNT(*) AS totalBuyers 
        FROM buyers 
        WHERE DATE(createdAt) BETWEEN ? AND ?
      `, [start, end]);

      // Total Products
      const [totalProductsResult] = await db.query(`
        SELECT COUNT(*) AS totalProducts 
        FROM products 
        WHERE DATE(createdAt) BETWEEN ? AND ?
      `, [start, end]);

      // TOTAL ORDERS - FIXED
      console.log('Querying total orders...');
      const [totalOrdersResult] = await db.query(`
        SELECT COUNT(*) AS totalOrders 
        FROM orders 
        WHERE DATE(orderDate) BETWEEN ? AND ?
      `, [start, end]);

      // Total Deliveries
      const [totalDeliveriesResult] = await db.query(`
        SELECT COUNT(*) AS totalDeliveries 
        FROM delivery 
        WHERE DATE(deliveryDate) BETWEEN ? AND ?
      `, [start, end]);

      // Total Revenue
      const [totalRevenueResult] = await db.query(`
        SELECT SUM(od.quantity * p.price) AS totalRevenue
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND DATE(o.orderDate) BETWEEN ? AND ?
      `, [start, end]);

      // Platform Revenue (2%)
      const [platformRevenueResult] = await db.query(`
        SELECT SUM(od.quantity * p.price * 0.02) AS platformRevenue
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND DATE(o.orderDate) BETWEEN ? AND ?
      `, [start, end]);

      // Delivery Success Rate
      const [deliverySuccessResult] = await db.query(`
        SELECT 
          (COUNT(CASE WHEN LOWER(TRIM(status)) = 'delivered' THEN 1 END) * 100.0 / 
           NULLIF(COUNT(*), 0)) AS deliverySuccess
        FROM delivery 
        WHERE DATE(deliveryDate) BETWEEN ? AND ? AND status IS NOT NULL
      `, [start, end]);

      // User Growth
      const dateDiff = new Date(end) - new Date(start);
      const prevStart = new Date(new Date(start) - dateDiff).toISOString().split('T')[0];
      const prevEnd = new Date(new Date(start) - 1).toISOString().split('T')[0];

      const [currentUsersResult] = await db.query(`
        SELECT COUNT(*) AS currentUsers
        FROM (
          SELECT farmersId FROM farmers WHERE DATE(createdAt) BETWEEN ? AND ?
          UNION
          SELECT buyerId FROM buyers WHERE DATE(createdAt) BETWEEN ? AND ?
        ) AS users
      `, [start, end, start, end]);

      const [prevUsersResult] = await db.query(`
        SELECT COUNT(*) AS prevUsers
        FROM (
          SELECT farmersId FROM farmers WHERE DATE(createdAt) BETWEEN ? AND ?
          UNION
          SELECT buyerId FROM buyers WHERE DATE(createdAt) BETWEEN ? AND ?
        ) AS users
      `, [prevStart, prevEnd, prevStart, prevEnd]);

      const currentUsers = currentUsersResult[0]?.currentUsers || 0;
      const prevUsers = prevUsersResult[0]?.prevUsers || 0;
      const userGrowth = prevUsers ? ((currentUsers - prevUsers) / prevUsers * 100).toFixed(1) : 0;

      // Top Products
      const [topProductsResult] = await db.query(`
        SELECT 
          p.productName AS name, 
          p.category, 
          COUNT(DISTINCT od.orderId) AS orders, 
          SUM(od.quantity * p.price) AS revenue
        FROM products p
        JOIN orderdetails od ON p.productId = od.productId
        JOIN orders o ON od.orderId = o.orderId
        JOIN delivery d ON o.orderId = d.orderId
        WHERE d.status = 'delivered' 
          AND DATE(o.orderDate) BETWEEN ? AND ?
        GROUP BY p.productId, p.productName, p.category
        ORDER BY orders DESC
        LIMIT 5
      `, [start, end]);

      // Regional Data - FIXED: Use farmerlocations.farmLocation
      const [regionalDataResult] = await db.query(`
        SELECT 
          region,
          SUM(farmers) AS farmers,
          SUM(buyers) AS buyers,
          SUM(orders) AS orders
        FROM (
          -- Farmers by farmLocation + Orders
          SELECT 
            fl.farmLocation AS region,
            COUNT(DISTINCT f.farmersId) AS farmers,
            0 AS buyers,
            COUNT(DISTINCT o.orderId) AS orders
          FROM farmers f
          LEFT JOIN farmerlocations fl ON f.farmersId = fl.farmerId
          LEFT JOIN orders o ON f.farmersId = o.farmerId
          WHERE (DATE(f.createdAt) BETWEEN ? AND ? OR DATE(o.orderDate) BETWEEN ? AND ?)
            AND fl.farmLocation IS NOT NULL
          GROUP BY fl.farmLocation

          UNION ALL

          -- Buyers by address
          SELECT 
            b.address AS region,
            0 AS farmers,
            COUNT(DISTINCT b.buyerId) AS buyers,
            0 AS orders
          FROM buyers b
          WHERE DATE(b.createdAt) BETWEEN ? AND ?
          GROUP BY b.address
        ) AS combined
        GROUP BY region
        ORDER BY (farmers + buyers + orders) DESC
        LIMIT 5
      `, [start, end, start, end, start, end]);

      const overviewData = {
        totalUsers: totalUsersResult[0]?.totalUsers || 0,
        totalFarmers: totalFarmersResult[0]?.totalFarmers || 0,
        totalBuyers: totalBuyersResult[0]?.totalBuyers || 0,
        totalProducts: totalProductsResult[0]?.totalProducts || 0,
        totalOrders: totalOrdersResult[0]?.totalOrders || 0, // FIXED
        totalDeliveries: totalDeliveriesResult[0]?.totalDeliveries || 0,
        totalRevenue: totalRevenueResult[0]?.totalRevenue || 0,
        platformRevenue: parseFloat(platformRevenueResult[0]?.platformRevenue || 0).toFixed(2),
        deliverySuccess: parseFloat(deliverySuccessResult[0]?.deliverySuccess || 0).toFixed(1),
        userGrowth: parseFloat(userGrowth || 0).toFixed(1),
        topProducts: topProductsResult || [],
        regionalData: regionalDataResult || [],
      };

      console.log('Overview data prepared:', overviewData);
      res.json(overviewData);
    } catch (error) {
      console.error('Error fetching overview report:', {
        message: error.message,
        stack: error.stack,
        queryParams: { startDate, endDate },
      });
      res.status(500).json({ error: 'Internal server error', details: error.message });
    }
  },

  getUserReport: async (req, res) => {
    const { startDate, endDate } = req.query;
    try {
      if (!startDate || !endDate) {
        return res.status(400).json({ error: 'Start date and end date are required' });
      }

      const start = formatDateForMySQL(startDate);
      const end = formatDateForMySQL(endDate);
      console.log(`Fetching user report for ${start} to ${end}`);

      const [newRegistrationsResult] = await db.query(`
        SELECT COUNT(*) AS newRegistrations
        FROM (
          SELECT farmersId FROM farmers WHERE DATE(createdAt) = ? OR DATE(createdAt) BETWEEN ? AND ?
          UNION
          SELECT buyerId FROM buyers WHERE DATE(createdAt) = ? OR DATE(createdAt) BETWEEN ? AND ?
        ) AS users
      `, [start, start, end, start, start, end]);

      const [activeUsersResult] = await db.query(`
        SELECT COUNT(DISTINCT buyerId) AS activeUsers
        FROM orders
        WHERE DATE(orderDate) BETWEEN ? AND ?
      `, [start, end]);

      const [topRegionsResult] = await db.query(`
        SELECT 
          region,
          COUNT(*) AS users,
          0 AS growth
        FROM (
          SELECT location AS region FROM farmers WHERE DATE(createdAt) BETWEEN ? AND ?
          UNION ALL
          SELECT address AS region FROM buyers WHERE DATE(createdAt) BETWEEN ? AND ?
        ) AS combined
        GROUP BY region
        ORDER BY users DESC
        LIMIT 5
      `, [start, end, start, end]);

      const userData = {
        newRegistrations: newRegistrationsResult[0]?.newRegistrations || 0,
        activeUsers: activeUsersResult[0]?.activeUsers || 0,
        topRegions: topRegionsResult || [],
      };

      res.json({ users: userData });
    } catch (error) {
      console.error('Error fetching user report:', {
        message: error.message,
        stack: error.stack,
      });
      res.status(500).json({ error: 'Internal server error', details: error.message });
    }
  },

  getProductReport: async (req, res) => {
    const { startDate, endDate } = req.query;
    try {
      if (!startDate || !endDate) {
        return res.status(400).json({ error: 'Start date and end date are required' });
      }

      const start = formatDateForMySQL(startDate);
      const end = formatDateForMySQL(endDate);
      console.log(`Fetching product report for ${start} to ${end}`);

      // Total Listings
      console.log('Querying total listings...');
      const [totalListingsResult] = await db.query(`
        SELECT COUNT(*) AS totalListings
        FROM products
        WHERE DATE(createdAt) BETWEEN ? AND ?
      `, [start, end]);

      // Active Listings
      console.log('Querying active listings...');
      const [activeListingsResult] = await db.query(`
        SELECT COUNT(*) AS activeListings
        FROM products
        WHERE status = 'available' AND DATE(createdAt) BETWEEN ? AND ?
      `, [start, end]);

      // Average Price
      console.log('Querying average price...');
      const [avgPriceResult] = await db.query(`
        SELECT AVG(price) AS avgPrice
        FROM products
        WHERE DATE(createdAt) BETWEEN ? AND ?
      `, [start, end]);

      // Top Categories
      console.log('Querying top categories...');
      const [topCategoriesResult] = await db.query(`
        SELECT 
          p.category,
          COUNT(*) AS listings,
          COUNT(DISTINCT od.orderId) AS orders,
          SUM(od.quantity * p.price) AS revenue
        FROM products p
        LEFT JOIN orderdetails od ON p.productId = od.productId
        LEFT JOIN orders o ON od.orderId = o.orderId
        WHERE DATE(p.createdAt) BETWEEN ? AND ? OR DATE(o.orderDate) BETWEEN ? AND ?
        GROUP BY p.category
        ORDER BY revenue DESC
        LIMIT 5
      `, [start, end, start, end]);

      // Product Performance
      console.log('Querying product performance...');
      const [productPerformanceResult] = await db.query(`
        SELECT 
          p.productName AS product,
          COUNT(DISTINCT od.orderId) AS orders,
          CASE 
            WHEN (SELECT COUNT(DISTINCT od2.orderId) FROM orderdetails od2 JOIN orders o2 ON od2.orderId = o2.orderId WHERE o2.status = 'delivered' AND DATE(o2.orderDate) BETWEEN ? AND ?) = 0 THEN 0
            ELSE (COUNT(DISTINCT od.orderId) / (SELECT COUNT(DISTINCT od2.orderId) FROM orderdetails od2 JOIN orders o2 ON od2.orderId = o2.orderId WHERE o2.status = 'delivered' AND DATE(o2.orderDate) BETWEEN ? AND ?) * 100)
          END AS salesPercentage
        FROM products p
        INNER JOIN orderdetails od ON p.productId = od.productId
        INNER JOIN orders o ON od.orderId = o.orderId
        WHERE o.status = 'delivered' AND DATE(o.orderDate) BETWEEN ? AND ?
        GROUP BY p.productId, p.productName
        ORDER BY salesPercentage DESC
        LIMIT 5
      `, [start, end, start, end, start, end]) || [[]];

      const productData = {
        totalListings: totalListingsResult[0]?.totalListings || 0,
        activeListings: activeListingsResult[0]?.activeListings || 0,
        avgPrice: parseFloat(avgPriceResult[0]?.avgPrice || 0).toFixed(2),
        topCategories: topCategoriesResult || [],
        productPerformance: productPerformanceResult || [],
      };

      res.json({ products: productData });
    } catch (error) {
      console.error('Error fetching product report:', {
        message: error.message,
        stack: error.stack,
      });
      res.status(500).json({ error: 'Internal server error', details: error.message });
    }
  },

  getOrderReport: async (req, res) => {
    const { startDate, endDate } = req.query;
    try {
      if (!startDate || !endDate) {
        return res.status(400).json({ error: 'Start date and end date are required' });
      }

      const start = formatDateForMySQL(startDate);
      const end = formatDateForMySQL(endDate);
      console.log(`Fetching order report for ${start} to ${end}`);

      // Total Orders
      console.log('Querying total orders...');
      const [totalOrdersResult] = await db.query(`
        SELECT COUNT(*) AS totalOrders
        FROM orders
        WHERE DATE(orderDate) BETWEEN ? AND ?
      `, [start, end]);

      // Completed Orders (now using 'delivered' status)
      console.log('Querying delivered orders...');
      const [completedOrdersResult] = await db.query(`
        SELECT COUNT(*) AS completedOrders
        FROM orders
        WHERE status = 'delivered' AND DATE(orderDate) BETWEEN ? AND ?
      `, [start, end]);

      // Pending Orders
      console.log('Querying pending orders...');
      const [pendingOrdersResult] = await db.query(`
        SELECT COUNT(*) AS pendingOrders
        FROM orders
        WHERE status = 'pending' AND DATE(orderDate) BETWEEN ? AND ?
      `, [start, end]);

      // Cancelled Orders
      console.log('Querying cancelled orders...');
      const [cancelledOrdersResult] = await db.query(`
        SELECT COUNT(*) AS cancelledOrders
        FROM orders
        WHERE status = 'cancelled' AND DATE(orderDate) BETWEEN ? AND ?
      `, [start, end]);

      // Average Order Value (for delivered orders only)
      console.log('Querying average order value...');
      const [avgOrderValueResult] = await db.query(`
        SELECT AVG(orderValue) AS avgOrderValue
        FROM (
          SELECT o.orderId, COALESCE(SUM(od.quantity * p.price), 0) AS orderValue
          FROM orders o
          LEFT JOIN orderdetails od ON o.orderId = od.orderId
          LEFT JOIN products p ON od.productId = p.productId
          WHERE o.status = 'delivered' AND DATE(o.orderDate) BETWEEN ? AND ?
          GROUP BY o.orderId
        ) AS orderValues
      `, [start, end]);

      // Order Trends (for delivered orders only)
      console.log('Querying order trends...');
      const [orderTrendsResult] = await db.query(`
        SELECT 
          DATE_FORMAT(o.orderDate, '%b') AS month,
          COUNT(*) AS orders,
          COALESCE(SUM(od.quantity * p.price), 0) AS value
        FROM orders o
        LEFT JOIN orderdetails od ON o.orderId = od.orderId
        LEFT JOIN products p ON od.productId = p.productId
        WHERE o.status = 'delivered' AND DATE(o.orderDate) BETWEEN ? AND ?
        GROUP BY DATE_FORMAT(o.orderDate, '%b')
        ORDER BY MIN(o.orderDate)
      `, [start, end]);

      // Payment Methods (for delivered orders with completed transactions)
      console.log('Querying payment methods...');
      const [paymentMethodsResult] = await db.query(`
        SELECT 
          t.method,
          COUNT(*) AS orders,
          COALESCE(SUM(od.quantity * p.price), 0) AS totalPayments
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        LEFT JOIN orderdetails od ON o.orderId = od.orderId
        LEFT JOIN products p ON od.productId = p.productId
        WHERE o.status = 'delivered' AND DATE(o.orderDate) BETWEEN ? AND ? AND t.status = 'completed'
        GROUP BY t.method
      `, [start, end]);

      const orderData = {
        totalOrders: totalOrdersResult[0]?.totalOrders || 0,
        completedOrders: completedOrdersResult[0]?.completedOrders || 0,
        pendingOrders: pendingOrdersResult[0]?.pendingOrders || 0,
        cancelledOrders: cancelledOrdersResult[0]?.cancelledOrders || 0,
        avgOrderValue: parseFloat(avgOrderValueResult[0]?.avgOrderValue || 0).toFixed(2),
        orderTrends: orderTrendsResult || [],
        paymentMethods: paymentMethodsResult || [],
      };

      res.json({ orders: orderData });
    } catch (error) {
      console.error('Error fetching order report:', {
        message: error.message,
        stack: error.stack,
        queryParams: { startDate, endDate },
      });
      res.status(500).json({ error: 'Internal server error', details: error.message });
    }
  },
  getDeliveryReport: async (req, res) => {
    const { startDate, endDate } = req.query;
    try {
      if (!startDate || !endDate) {
        return res.status(400).json({ error: 'Start date and end date are required' });
      }

      const start = formatDateForMySQL(startDate);
      const end = formatDateForMySQL(endDate);

      const [deliveryStatusResult] = await db.query(`
        SELECT 
          COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending,
          COUNT(CASE WHEN status = 'inTransit' THEN 1 END) AS inTransit,
          COUNT(CASE WHEN status = 'delivered' THEN 1 END) AS delivered,
          COUNT(CASE WHEN status = 'cancelled' THEN 1 END) AS cancelled
        FROM delivery
        WHERE DATE(deliveryDate) BETWEEN ? AND ?
      `, [start, end]);

      const [avgDeliveryTimeResult] = await db.query(`
        SELECT AVG(DATEDIFF(deliveryDate, o.orderDate)) AS averageDeliveryTime
        FROM delivery d
        JOIN orders o ON d.orderId = o.orderId
        WHERE d.status = 'delivered' AND DATE(d.deliveryDate) BETWEEN ? AND ?
      `, [start, end]);

      const [deliveryRegionsResult] = await db.query(`
        SELECT 
          d.deliveryAddress AS region,
          COUNT(*) AS deliveries,
          AVG(DATEDIFF(deliveryDate, o.orderDate)) AS avgTime
        FROM delivery d
        JOIN orders o ON d.orderId = o.orderId
        WHERE d.status = 'delivered' AND DATE(d.deliveryDate) BETWEEN ? AND ?
        GROUP BY d.deliveryAddress
        ORDER BY deliveries DESC
        LIMIT 5
      `, [start, end]);

      // Delivery Success Rate (Number of Deliveries with Status 'delivered' / Total Number of Deliveries * 100)
      const [deliverySuccessResult] = await db.query(`
        SELECT 
          (COUNT(CASE WHEN LOWER(TRIM(status)) = 'delivered' THEN 1 END) * 100.0 / 
           NULLIF(COUNT(*), 0)) AS deliverySuccess
        FROM delivery 
        WHERE DATE(deliveryDate) BETWEEN ? AND ? AND status IS NOT NULL
      `, [start, end]);

      const deliveryData = {
        pending: deliveryStatusResult[0]?.pending || 0,
        inTransit: deliveryStatusResult[0]?.inTransit || 0,
        delivered: deliveryStatusResult[0]?.delivered || 0,
        cancelled: deliveryStatusResult[0]?.cancelled || 0,
        averageDeliveryTime: parseFloat(avgDeliveryTimeResult[0]?.averageDeliveryTime || 0).toFixed(1),
        deliveryRegions: deliveryRegionsResult || [],
        deliverySuccess: parseFloat(deliverySuccessResult[0]?.deliverySuccess || 0).toFixed(1),
      };

      res.json({ delivery: deliveryData });
    } catch (error) {
      console.error('Error fetching delivery report:', {
        message: error.message,
        stack: error.stack,
      });
      res.status(500).json({ error: 'Internal server error', details: error.message });
    }
  },

 getFinancialReport: async (req, res) => {
  const { startDate, endDate } = req.query;
  try {
    if (!startDate || !endDate) {
      return res.status(400).json({ error: 'Start date and end date are required' });
    }

    const start = formatDateForMySQL(startDate);
    const end = formatDateForMySQL(endDate);

    // === 1. CORE FINANCIAL METRICS ===
    const [coreResult] = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN t.type = 'payment' AND t.status = 'completed' THEN t.amount ELSE 0 END), 0) AS totalIncome,
        COALESCE(SUM(CASE WHEN t.type = 'paymentToFarmer' AND t.status = 'completed' THEN t.amount ELSE 0 END), 0) AS farmersEarning,
        COALESCE(SUM(CASE WHEN t.type = 'refund' AND t.status = 'approved' THEN t.amount ELSE 0 END), 0) AS totalRefund,

        -- netProfit = (payment - paymentToFarmer) - (paymentToFarmer * 0.15)
        COALESCE(SUM(
          CASE 
            WHEN t.type = 'payment' AND t2.type = 'paymentToFarmer' 
             AND t.status = 'completed' AND t2.status = 'completed'
             AND t.orderId = t2.orderId
            THEN GREATEST(t.amount - t2.amount, 0) - (t2.amount * 0.15)
            ELSE 0 
          END
        ), 0) AS netProfit,

        -- Platform Fee = 20% of netProfit
        COALESCE(SUM(
          CASE 
            WHEN t.type = 'payment' AND t2.type = 'paymentToFarmer' 
             AND t.status = 'completed' AND t2.status = 'completed'
             AND t.orderId = t2.orderId
            THEN (GREATEST(t.amount - t2.amount, 0) - (t2.amount * 0.15)) * 0.20
            ELSE 0 
          END
        ), 0) AS platformFee,

        -- Delivery Fee = 80% of netProfit
        COALESCE(SUM(
          CASE 
            WHEN t.type = 'payment' AND t2.type = 'paymentToFarmer' 
             AND t.status = 'completed' AND t2.status = 'completed'
             AND t.orderId = t2.orderId
            THEN (GREATEST(t.amount - t2.amount, 0) - (t2.amount * 0.15)) * 0.80
            ELSE 0 
          END
        ), 0) AS deliveryFee,

        -- Average Platform Fee per transaction
        COALESCE(AVG(
          CASE 
            WHEN t.type = 'payment' AND t2.type = 'paymentToFarmer' 
             AND t.status = 'completed' AND t2.status = 'completed'
             AND t.orderId = t2.orderId
            THEN (GREATEST(t.amount - t2.amount, 0) - (t2.amount * 0.15)) * 0.20
            ELSE NULL 
          END
        ), 0) AS averageTransactionFee

      FROM transactions t
      LEFT JOIN transactions t2 
        ON t.orderId = t2.orderId AND t2.type = 'paymentToFarmer'
      WHERE 
        t.type IN ('payment', 'paymentToFarmer', 'refund')
        AND (
          (t.type = 'payment' AND t.status = 'completed') OR
          (t.type = 'paymentToFarmer' AND t.status = 'completed') OR
          (t.type = 'refund' AND t.status = 'approved')
        )
        AND DATE(t.createdAt) BETWEEN ? AND ?
    `, [start, end]);

    // === 2. TOP EARNING FARMERS ===
    // === 2. TOP EARNING FARMERS (from transactions → orders → farmers) ===
const [topEarningFarmersResult] = await db.query(`
  SELECT 
    f.farmerName AS name,
    COALESCE(SUM(t.amount), 0) AS earnings,
    COUNT(DISTINCT t.orderId) AS orders
  FROM transactions t
  JOIN orders o ON t.orderId = o.orderId
  JOIN farmers f ON o.farmerId = f.farmersId
  WHERE 
    t.type = 'paymentToFarmer' 
    AND t.status = 'completed'
    AND DATE(t.createdAt) BETWEEN ? AND ?
  GROUP BY f.farmersId, f.farmerName
  ORDER BY earnings DESC
  LIMIT 5
`, [start, end]);

    // === 3. MONTHLY BREAKDOWN ===
    const [monthlyRevenueResult] = await db.query(`
      SELECT 
        DATE_FORMAT(t.createdAt, '%b') AS month,
        COALESCE(SUM(CASE WHEN t.type = 'payment' AND t.status = 'completed' THEN t.amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(
          CASE 
            WHEN t.type = 'payment' AND t2.type = 'paymentToFarmer' 
             AND t.status = 'completed' AND t2.status = 'completed'
             AND t.orderId = t2.orderId
            THEN (GREATEST(t.amount - t2.amount, 0) - (t2.amount * 0.15))
            ELSE 0 
          END
        ), 0) AS netProfit
      FROM transactions t
      LEFT JOIN transactions t2 ON t.orderId = t2.orderId AND t2.type = 'paymentToFarmer'
      WHERE t.type = 'payment' AND t.status = 'completed'
        AND DATE(t.createdAt) BETWEEN ? AND ?
      GROUP BY DATE_FORMAT(t.createdAt, '%b')
      ORDER BY MIN(t.createdAt)
    `, [start, end]);

    const data = coreResult[0];

    const financialData = {
      totalIncome: parseFloat(data.totalIncome || 0).toFixed(2),
      farmersEarning: parseFloat(data.farmersEarning || 0).toFixed(2),
      totalRefund: parseFloat(data.totalRefund || 0).toFixed(2),
      platformFee: parseFloat(data.platformFee || 0).toFixed(2),
      deliveryFee: parseFloat(data.deliveryFee || 0).toFixed(2),
      netProfit: parseFloat(data.netProfit || 0).toFixed(2),
      averageTransactionFee: parseFloat(data.averageTransactionFee || 0).toFixed(2),
      monthlyRevenue: monthlyRevenueResult.map(r => ({
        month: r.month,
        income: parseFloat(r.income || 0).toFixed(2),
        netProfit: parseFloat(r.netProfit || 0).toFixed(2), // shows total delivery fee
      })),
      topEarningFarmers: topEarningFarmersResult.map(f => ({
        name: f.name,
        earnings: parseFloat(f.earnings || 0).toFixed(2),
        orders: parseInt(f.orders || 0, 10),
      })),
    };

    res.json({ financial: financialData });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: 'Server error' });
  }
},
};

module.exports = reportController;