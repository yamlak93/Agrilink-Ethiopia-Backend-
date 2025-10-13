const db = require('../../config/db');

// Helper function to format date for SQL queries
const formatDateForMySQL = (date) => {
  try {
    const formatted = new Date(date).toISOString().slice(0, 19).replace('T', ' ');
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
      console.log('Querying total users...');
      const [totalUsersResult] = await db.query(`
        SELECT 
          (SELECT COUNT(*) FROM farmers WHERE createdAt BETWEEN ? AND ?) +
          (SELECT COUNT(*) FROM buyers WHERE createdAt BETWEEN ? AND ?) AS totalUsers
      `, [start, end, start, end]);

      // Total Farmers
      console.log('Querying total farmers...');
      const [totalFarmersResult] = await db.query(`
        SELECT COUNT(*) AS totalFarmers 
        FROM farmers 
        WHERE createdAt BETWEEN ? AND ?
      `, [start, end]);

      // Total Buyers
      console.log('Querying total buyers...');
      const [totalBuyersResult] = await db.query(`
        SELECT COUNT(*) AS totalBuyers 
        FROM buyers 
        WHERE createdAt BETWEEN ? AND ?
      `, [start, end]);

      // Total Products
      console.log('Querying total products...');
      const [totalProductsResult] = await db.query(`
        SELECT COUNT(*) AS totalProducts 
        FROM products 
        WHERE createdAt BETWEEN ? AND ?
      `, [start, end]);

      // Total Orders
      console.log('Querying total orders...');
      const [totalOrdersResult] = await db.query(`
        SELECT COUNT(*) AS totalOrders 
        FROM orders 
        WHERE orderDate BETWEEN ? AND ?
      `, [start, end]);

      // Total Revenue (from transactions with status 'completed')
      console.log('Querying total revenue...');
      const [totalRevenueResult] = await db.query(`
        SELECT SUM(od.quantity * p.price) AS totalRevenue
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?
      `, [start, end]);

      // Platform Revenue (2% of total revenue)
      console.log('Querying platform revenue (2% of total revenue)...');
      const [platformRevenueResult] = await db.query(`
        SELECT SUM(od.quantity * p.price * 0.02) AS platformRevenue
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?
      `, [start, end]);

      // Delivery Success Rate
      console.log('Querying delivery success rate...');
      const [deliverySuccessResult] = await db.query(`
        SELECT 
          (COUNT(CASE WHEN status = 'delivered' THEN 1 END) / NULLIF(COUNT(*), 0) * 100) AS deliverySuccess
        FROM delivery 
        WHERE deliveryDate BETWEEN ? AND ?
      `, [start, end]);

      // User Growth
      console.log('Querying user growth...');
      const dateDiff = new Date(end) - new Date(start);
      const prevStart = new Date(new Date(start) - dateDiff).toISOString().slice(0, 19).replace('T', ' ');
      const prevEnd = start;
      console.log(`Previous period: ${prevStart} to ${prevEnd}`);

      // Current period users
      console.log('Querying current users...');
      const [currentUsersResult] = await db.query(`
        SELECT COUNT(*) AS currentUsers
        FROM (
          SELECT farmersId FROM farmers WHERE createdAt BETWEEN ? AND ?
          UNION
          SELECT buyerId FROM buyers WHERE createdAt BETWEEN ? AND ?
        ) AS users
      `, [start, end, start, end]);

      // Previous period users
      console.log('Querying previous users...');
      const [prevUsersResult] = await db.query(`
        SELECT COUNT(*) AS prevUsers
        FROM (
          SELECT farmersId FROM farmers WHERE createdAt BETWEEN ? AND ?
          UNION
          SELECT buyerId FROM buyers WHERE createdAt BETWEEN ? AND ?
        ) AS users
      `, [prevStart, prevEnd, prevStart, prevEnd]);

      // Calculate user growth in JavaScript
      const currentUsers = currentUsersResult[0]?.currentUsers || 0;
      const prevUsers = prevUsersResult[0]?.prevUsers || 0;
      const userGrowth = prevUsers ? ((currentUsers - prevUsers) / prevUsers * 100).toFixed(1) : 0;

      // Top Products (most ordered products with delivered status in the current month)
      console.log('Querying top products...');
      const endDateObj = new Date(end);
      const currentMonth = `${endDateObj.getFullYear()}-${String(endDateObj.getMonth() + 1).padStart(2, '0')}`;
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
          AND DATE_FORMAT(o.orderDate, '%Y-%m') = ?
        GROUP BY p.productId, p.productName, p.category
        ORDER BY orders DESC
        LIMIT 5
      `, [currentMonth]);

      // Regional Data (using farmerlocations.farmLocation for farmers and orders, buyers.address for buyers)
      console.log('Querying regional data...');
      const [regionalDataResult] = await db.query(`
        SELECT 
          region,
          SUM(farmers) AS farmers,
          SUM(buyers) AS buyers,
          SUM(orders) AS orders
        FROM (
          -- Subquery for farmers and orders by farmLocation
          SELECT 
            fl.farmLocation AS region,
            COUNT(DISTINCT f.farmersId) AS farmers,
            0 AS buyers,
            COUNT(DISTINCT o.orderId) AS orders
          FROM farmerlocations fl
          LEFT JOIN farmers f ON fl.farmerId = f.farmersId
          LEFT JOIN orders o ON o.farmerId = f.farmersId
          WHERE (f.createdAt BETWEEN ? AND ? OR o.orderDate BETWEEN ? AND ? OR f.farmersId IS NULL)
          GROUP BY fl.farmLocation
          UNION ALL
          -- Subquery for buyers by address
          SELECT 
            b.address AS region,
            0 AS farmers,
            COUNT(DISTINCT b.buyerId) AS buyers,
            0 AS orders
          FROM buyers b
          WHERE b.createdAt BETWEEN ? AND ?
          GROUP BY b.address
        ) AS combined
        GROUP BY region
        ORDER BY orders DESC
        LIMIT 5
      `, [start, end, start, end, start, end]);

      const overviewData = {
        totalUsers: totalUsersResult[0]?.totalUsers || 0,
        totalFarmers: totalFarmersResult[0]?.totalFarmers || 0,
        totalBuyers: totalBuyersResult[0]?.totalBuyers || 0,
        totalProducts: totalProductsResult[0]?.totalProducts || 0,
        totalOrders: totalOrdersResult[0]?.totalOrders || 0,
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

      const [newRegistrationsResult] = await db.query(`
        SELECT COUNT(*) AS newRegistrations
        FROM (
          SELECT farmersId FROM farmers WHERE createdAt BETWEEN ? AND ?
          UNION
          SELECT buyerId FROM buyers WHERE createdAt BETWEEN ? AND ?
        ) AS users
      `, [start, end, start, end]);

      const [activeUsersResult] = await db.query(`
        SELECT COUNT(DISTINCT buyerId) AS activeUsers
        FROM orders
        WHERE orderDate BETWEEN ? AND ?
      `, [start, end]);

      const [topRegionsResult] = await db.query(`
        SELECT 
          fl.farmLocation AS region,
          COUNT(DISTINCT f.farmersId) AS users,
          0 AS growth
        FROM farmerlocations fl
        JOIN farmers f ON fl.farmerId = f.farmersId
        WHERE f.createdAt BETWEEN ? AND ?
        GROUP BY fl.farmLocation
        ORDER BY users DESC
        LIMIT 5
      `, [start, end]);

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

      const [totalListingsResult] = await db.query(`
        SELECT COUNT(*) AS totalListings
        FROM products
        WHERE createdAt BETWEEN ? AND ?
      `, [start, end]);

      const [activeListingsResult] = await db.query(`
        SELECT COUNT(*) AS activeListings
        FROM products
        WHERE status = 'active' AND createdAt BETWEEN ? AND ?
      `, [start, end]);

      const [avgPriceResult] = await db.query(`
        SELECT AVG(price) AS avgPrice
        FROM products
        WHERE createdAt BETWEEN ? AND ?
      `, [start, end]);

      const [topCategoriesResult] = await db.query(`
        SELECT 
          p.category,
          COUNT(*) AS listings,
          COUNT(DISTINCT od.orderId) AS orders,
          SUM(od.quantity * p.price) AS revenue
        FROM products p
        LEFT JOIN orderdetails od ON p.productId = od.productId
        LEFT JOIN orders o ON od.orderId = o.orderId
        WHERE (p.createdAt BETWEEN ? AND ? OR o.orderDate BETWEEN ? AND ?) AND (o.status = 'completed' OR o.status IS NULL)
        GROUP BY p.category
        ORDER BY revenue DESC
        LIMIT 5
      `, [start, end, start, end]);

      const [productPerformanceResult] = await db.query(`
        SELECT 
          p.productName AS product,
          COUNT(od.orderId) AS orders,
          (COUNT(od.orderId) / NULLIF(SUM(COUNT(od.orderId)) OVER (), 0) * 100) AS salesPercentage
        FROM products p
        JOIN orderdetails od ON p.productId = od.productId
        JOIN orders o ON od.orderId = o.orderId
        WHERE o.orderDate BETWEEN ? AND ? AND o.status = 'completed'
        GROUP BY p.productId, p.productName
        ORDER BY orders DESC
        LIMIT 5
      `, [start, end]);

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

      const [totalOrdersResult] = await db.query(`
        SELECT COUNT(*) AS totalOrders
        FROM orders
        WHERE orderDate BETWEEN ? AND ?
      `, [start, end]);

      const [completedOrdersResult] = await db.query(`
        SELECT COUNT(*) AS completedOrders
        FROM orders
        WHERE status = 'completed' AND orderDate BETWEEN ? AND ?
      `, [start, end]);

      const [pendingOrdersResult] = await db.query(`
        SELECT COUNT(*) AS pendingOrders
        FROM orders
        WHERE status = 'pending' AND orderDate BETWEEN ? AND ?
      `, [start, end]);

      const [cancelledOrdersResult] = await db.query(`
        SELECT COUNT(*) AS cancelledOrders
        FROM orders
        WHERE status = 'cancelled' AND orderDate BETWEEN ? AND ?
      `, [start, end]);

      const [avgOrderValueResult] = await db.query(`
        SELECT AVG(od.quantity * p.price) AS avgOrderValue
        FROM orders o
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE o.orderDate BETWEEN ? AND ? AND o.status = 'completed'
      `, [start, end]);

      const [orderTrendsResult] = await db.query(`
        SELECT 
          DATE_FORMAT(o.orderDate, '%b') AS month,
          COUNT(*) AS orders,
          SUM(od.quantity * p.price) AS value
        FROM orders o
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE o.orderDate BETWEEN ? AND ? AND o.status = 'completed'
        GROUP BY DATE_FORMAT(o.orderDate, '%b')
        ORDER BY MIN(o.orderDate)
      `, [start, end]);

      const [paymentMethodsResult] = await db.query(`
        SELECT 
          t.method,
          COUNT(*) AS orders,
          SUM(od.quantity * p.price) AS totalPayments
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE o.orderDate BETWEEN ? AND ? AND t.status = 'completed'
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
        WHERE deliveryDate BETWEEN ? AND ?
      `, [start, end]);

      const [avgDeliveryTimeResult] = await db.query(`
        SELECT AVG(DATEDIFF(deliveryDate, o.orderDate)) AS averageDeliveryTime
        FROM delivery d
        JOIN orders o ON d.orderId = o.orderId
        WHERE d.status = 'delivered' AND d.deliveryDate BETWEEN ? AND ?
      `, [start, end]);

      const [deliveryRegionsResult] = await db.query(`
        SELECT 
          d.deliveryAddress AS region,
          COUNT(*) AS deliveries,
          AVG(DATEDIFF(deliveryDate, o.orderDate)) AS avgTime
        FROM delivery d
        JOIN orders o ON d.orderId = o.orderId
        WHERE d.deliveryDate BETWEEN ? AND ?
        GROUP BY d.deliveryAddress
        ORDER BY deliveries DESC
        LIMIT 5
      `, [start, end]);

      const deliveryData = {
        pending: deliveryStatusResult[0]?.pending || 0,
        inTransit: deliveryStatusResult[0]?.inTransit || 0,
        delivered: deliveryStatusResult[0]?.delivered || 0,
        cancelled: deliveryStatusResult[0]?.cancelled || 0,
        averageDeliveryTime: parseFloat(avgDeliveryTimeResult[0]?.averageDeliveryTime || 0).toFixed(1),
        deliveryRegions: deliveryRegionsResult || [],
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

      // Total Revenue (from transactions with status 'completed')
      const [totalRevenueResult] = await db.query(`
        SELECT SUM(od.quantity * p.price) AS totalRevenue
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?
      `, [start, end]);

      // Platform Fees (2% of total revenue)
      console.log('Querying platform fees...');
      const [platformFeesResult] = await db.query(`
        SELECT SUM(od.quantity * p.price * 0.02) AS platformFees
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?
      `, [start, end]);

      // Farmer Earnings (98% of total revenue)
      console.log('Querying farmer earnings...');
      const [farmerEarningsResult] = await db.query(`
        SELECT SUM(od.quantity * p.price * 0.98) AS farmerEarnings
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?
      `, [start, end]);

      const [avgTransactionFeeResult] = await db.query(`
        SELECT AVG(od.quantity * p.price * 0.02) AS avgTransactionFee
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?
      `, [start, end]);

      const dateDiff = new Date(end) - new Date(start);
      const prevStart = new Date(new Date(start) - dateDiff).toISOString().slice(0, 19).replace('T', ' ');
      const prevEnd = start;
      const [revenueGrowthResult] = await db.query(`
        SELECT 
          ((SELECT SUM(od.quantity * p.price) 
            FROM transactions t 
            JOIN orders o ON t.orderId = o.orderId 
            JOIN orderdetails od ON o.orderId = od.orderId 
            JOIN products p ON od.productId = p.productId 
            WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?) - 
           (SELECT SUM(od.quantity * p.price) 
            FROM transactions t 
            JOIN orders o ON t.orderId = o.orderId 
            JOIN orderdetails od ON o.orderId = od.orderId 
            JOIN products p ON od.productId = p.productId 
            WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?)) /
           NULLIF((SELECT SUM(od.quantity * p.price) 
            FROM transactions t 
            JOIN orders o ON t.orderId = o.orderId 
            JOIN orderdetails od ON o.orderId = od.orderId 
            JOIN products p ON od.productId = p.productId 
            WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?), 0) * 100 AS revenueGrowth
      `, [start, end, prevStart, prevEnd, prevStart, prevEnd]);

      const [monthlyRevenueResult] = await db.query(`
        SELECT 
          DATE_FORMAT(o.orderDate, '%b') AS month,
          SUM(od.quantity * p.price) AS revenue,
          SUM(od.quantity * p.price * 0.02) AS fees
        FROM transactions t
        JOIN orders o ON t.orderId = o.orderId
        JOIN orderdetails od ON o.orderId = od.orderId
        JOIN products p ON od.productId = p.productId
        WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?
        GROUP BY DATE_FORMAT(o.orderDate, '%b')
        ORDER BY MIN(o.orderDate)
      `, [start, end]);

      const [topEarningFarmersResult] = await db.query(`
        SELECT 
          f.farmerName AS name,
          SUM(od.quantity * p.price * 0.98) AS earnings,
          COUNT(DISTINCT o.orderId) AS orders
        FROM farmers f
        JOIN orders o ON o.farmerId = f.farmersId
        JOIN orderdetails od ON o.orderId = o.orderId
        JOIN products p ON od.productId = p.productId
        JOIN transactions t ON o.orderId = t.orderId
        WHERE t.status = 'completed' AND o.orderDate BETWEEN ? AND ?
        GROUP BY f.farmersId, f.farmerName
        ORDER BY earnings DESC
        LIMIT 5
      `, [start, end]);

      const financialData = {
        totalRevenue: totalRevenueResult[0]?.totalRevenue || 0,
        platformFees: parseFloat(platformFeesResult[0]?.platformFees || 0).toFixed(2),
        farmerEarnings: parseFloat(farmerEarningsResult[0]?.farmerEarnings || 0).toFixed(2),
        avgTransactionFee: parseFloat(avgTransactionFeeResult[0]?.avgTransactionFee || 0).toFixed(2),
        revenueGrowth: parseFloat(revenueGrowthResult[0]?.revenueGrowth || 0).toFixed(1),
        monthlyRevenue: monthlyRevenueResult || [],
        topEarningFarmers: topEarningFarmersResult || [],
      };

      res.json({ financial: financialData });
    } catch (error) {
      console.error('Error fetching financial report:', {
        message: error.message,
        stack: error.stack,
      });
      res.status(500).json({ error: 'Internal server error', details: error.message });
    }
  },
};

module.exports = reportController;