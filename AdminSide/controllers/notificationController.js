// src/controllers/NotificationController.js
const pool = require("../../config/db");

// Helper function to format date to MySQL UTC string (YYYY-MM-DD HH:MM:SS)
const formatToMySQLDateTime = (date) => {
    // Get UTC components
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hours = String(date.getUTCHours()).padStart(2, '0');
    const minutes = String(date.getUTCMinutes()).padStart(2, '0');
    const seconds = String(date.getUTCSeconds()).padStart(2, '0');

    // Return YYYY-MM-DD HH:MM:SS format
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
};

exports.getAllAdminNotifications = async (req, res) => {
    try {
        const date24HoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const twentyFourHoursAgoMySQL = formatToMySQLDateTime(date24HoursAgo);

        

        // Fetch recent data
        const [newFarmers] = await pool.execute(
            `SELECT farmersId AS id, farmerName AS name, createdAt FROM farmers WHERE createdAt >= ? ORDER BY createdAt DESC`,
            [twentyFourHoursAgoMySQL]
        );

        const [newBuyers] = await pool.execute(
            `SELECT buyerId AS id, buyerName AS name, createdAt FROM buyers WHERE createdAt >= ? ORDER BY createdAt DESC`,
            [twentyFourHoursAgoMySQL]
        );

        const [newOrders] = await pool.execute(
            `SELECT orderId, buyerId, farmerId, status, orderDate AS createdAt FROM orders WHERE orderDate >= ? ORDER BY orderDate DESC`,
            [twentyFourHoursAgoMySQL]
        );

        const [newDeliveries] = await pool.execute(
            `SELECT deliveryId AS id, orderId, farmerId, status, deliveryDate AS createdAt FROM delivery WHERE deliveryDate >= ? ORDER BY deliveryDate DESC`,
            [twentyFourHoursAgoMySQL]
        );

        const [newTransactions] = await pool.execute(
            `SELECT transactionId AS id, orderId, status, createdAt FROM transactions WHERE createdAt >= ? ORDER BY createdAt DESC`,
            [twentyFourHoursAgoMySQL]
        );

        const [lowStockProducts] = await pool.execute(
            `SELECT productId, productName, quantity, farmerId, createdAt FROM products WHERE createdAt >= ? AND quantity = 0 ORDER BY createdAt DESC`,
            [twentyFourHoursAgoMySQL]
        );

        // Insert if not exists with explicit check
        const insertIfNotExists = async (notifId, title, message, type, relatedId, createdAt) => {
            const [rows] = await pool.execute(
                `SELECT COUNT(*) as count FROM notification WHERE notificationId = ?`,
                [notifId]
            );
            
            if (rows[0].count === 0) {
                await pool.execute(
                    `INSERT INTO notification (notificationId, title, message, type, relatedEntityId, createdAt, isRead)
                     VALUES (?, ?, ?, ?, ?, ?, FALSE)`,
                    [notifId, title, message, type, relatedId, formatToMySQLDateTime(new Date(createdAt))]
                );
                
            } 
        };

        // Process and insert
        for (const farmer of newFarmers) {
            const notifId = `farmer_${farmer.id}`;
            await insertIfNotExists(
                notifId,
                "New Farmer Registered",
                `New farmer joined: ${farmer.name}`,
                "newFarmer",
                farmer.id,
                farmer.createdAt
            );
        }

        for (const buyer of newBuyers) {
            const notifId = `buyer_${buyer.id}`;
            await insertIfNotExists(
                notifId,
                "New Buyer Registered",
                `New buyer registered: ${buyer.name}`,
                "newBuyer",
                buyer.id,
                buyer.createdAt
            );
        }

        for (const order of newOrders) {
            const notifId = `order_${order.orderId}`;
            await insertIfNotExists(
                notifId,
                "New Order Received",
                `Order #${order.orderId} from buyer ${order.buyerId} for farmer ${order.farmerId}`,
                "newOrder",
                order.orderId,
                order.createdAt
            );
        }

        for (const delivery of newDeliveries) {
            const notifId = `delivery_${delivery.id}`;
            await insertIfNotExists(
                notifId,
                "Delivery Completed",
                `Delivery #${delivery.id} for order ${delivery.orderId}`,
                "completedDelivery",
                delivery.id,
                delivery.createdAt
            );
        }

        for (const transaction of newTransactions) {
            const notifId = `transaction_${transaction.id}`;
            await insertIfNotExists(
                notifId,
                "New Payment Processed",
                `Transaction #${transaction.id} for order ${transaction.orderId}`,
                "newPayment",
                transaction.id,
                transaction.createdAt
            );
        }

        // Fetch all notifications from DB
        const [dbNotifications] = await pool.execute(
            `SELECT * FROM notification ORDER BY createdAt DESC`
        );

        // Format for response
        const formattedNotifications = dbNotifications.map((n) => ({
            id: n.notificationId,
            type: n.type,
            title: n.title,
            message: n.message,
            timestamp: new Date(n.createdAt).toISOString(),
            isRead: !!n.isRead,
            relatedEntityId: n.relatedEntityId,
        }));

        if (formattedNotifications.length > 0) {
        }

        res.status(200).json(formattedNotifications);
        
    } catch (err) {
        console.error("❌ ERROR fetching notifications (Database or Formatting):", err);
        res.status(500).json([]);
    }
};

exports.markAsRead = async (req, res) => {
    try {
        const { id } = req.params;
        await pool.execute(
            `UPDATE notification SET isRead = TRUE WHERE notificationId = ?`,
            [id]
        );
        res.status(200).json({ success: true });
    } catch (err) {
        console.error("❌ ERROR marking notification as read:", err);
        res.status(500).json({ message: "Failed to mark as read" });
    }
};