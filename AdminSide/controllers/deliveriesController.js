// controllers/deliveryController.js
const pool = require('../../config/db');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const crypto = require('crypto'); // ADD THIS

// Fetch all pending deliveries with full details
exports.getPendingDeliveries = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const [deliveries] = await pool.query(`
      SELECT 
        d.deliveryId AS id,
        o.orderId AS orderId,
        LOWER(d.status) AS status,
        DATE_FORMAT(d.deliveryDate, '%Y-%m-%d') AS deliveryDate,
        CONCAT('ETB ', FORMAT(od.quantity * p.price, 2)) AS totalAmount,
        d.deliveryAddress AS deliveryAddress,
        DATE_FORMAT(o.orderDate, '%Y-%m-%d') AS orderDate,
        p.productName AS product,
        od.quantity AS quantity,
        p.unit AS unit,
        f.farmerName AS farmerName,
        b.buyerName AS buyerName,
        GROUP_CONCAT(DISTINCT fl.farmName SEPARATOR ', ') AS farmName,
        GROUP_CONCAT(DISTINCT fl.farmLocation SEPARATOR ', ') AS farmLocation
      FROM 
        delivery d
      LEFT JOIN 
        orders o ON d.orderId = o.orderId
      LEFT JOIN 
        orderdetails od ON o.orderId = od.orderId
      LEFT JOIN 
        products p ON od.productId = p.productId
      LEFT JOIN 
        farmers f ON o.farmerId = f.farmersId
      LEFT JOIN 
        buyers b ON o.buyerId = b.buyerId
      LEFT JOIN 
        farmerlocations fl ON p.locationId = fl.farmerLocationId
      WHERE 
        d.status = 'pending'
      GROUP BY 
        d.deliveryId, o.orderId, d.status, d.deliveryDate, d.deliveryAddress, o.orderDate, 
        p.productName, od.quantity, p.unit, f.farmerName, b.buyerName;
    `);

    res.status(200).json({ deliveries });
  } catch (err) {
    console.error("Get pending deliveries error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch pending deliveries.", error: err.message });
  }
};

// Fetch all deliveries with full details
// controllers/deliveryController.js
// controllers/deliveriesController.js
exports.getAllDeliveries = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ message: 'No token' });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') return res.status(403).json({ message: 'Forbidden' });

    const [rawRows] = await pool.query(`
      SELECT 
        d.deliveryId AS id,
        d.orderId,
        d.status,
        d.deliveryDate,
        d.deliveryAddress,
        o.orderDate,
        b.buyerName,
        f.farmerName,
        p.productName,
        p.unit,
        od.quantity,
        p.price,
        (od.quantity * p.price) AS productTotal
      FROM delivery d
      JOIN orders o ON d.orderId = o.orderId
      JOIN orderdetails od ON o.orderId = od.orderId
      JOIN products p ON od.productId = p.productId
      JOIN buyers b ON o.buyerId = b.buyerId
      JOIN farmers f ON o.farmerId = f.farmersId
      ORDER BY d.deliveryId DESC
    `);

    // Helper: Format date to YYYY-MM-DD
    const formatDate = (date) => {
      if (!date) return null;
      const d = new Date(date);
      return d.toISOString().split('T')[0];
    };

    // GROUP BY deliveryId
    const grouped = rawRows.reduce((acc, row) => {
      const id = row.id;
      if (!acc[id]) {
        acc[id] = {
          id: row.id,
          orderId: row.orderId,
          status: row.status,
          deliveryDate: formatDate(row.deliveryDate),
          deliveryAddress: row.deliveryAddress || 'Not specified',
          orderDate: formatDate(row.orderDate),
          buyerName: row.buyerName,
          farmerName: row.farmerName,
          products: [],
        };
      }

      if (row.productName) {
        acc[id].products.push({
          name: row.productName,
          quantity: row.quantity,
          unit: row.unit || '',
          price: row.price,
          total: Number(row.productTotal || 0),
        });
      }

      return acc;
    }, {});

    const deliveries = Object.values(grouped).map(d => ({
      ...d,
      productDisplay: d.products.length > 0
        ? `${d.products[0].name} — ${d.products[0].quantity} ${d.products[0].unit}`
        : 'N/A',
      productList: d.products,
    }));

    res.json({ deliveries });
  } catch (err) {
    console.error('ERROR:', err);
    if (err.name === 'JsonWebTokenError') return res.status(401).json({ message: 'Invalid token' });
    res.status(500).json({ message: 'Server error' });
  }
};

// Update delivery status + PAY FARMER via Chapa
exports.updateDeliveryStatus = async (req, res) => {
  const { deliveryId } = req.params;
  const { status } = req.body;

  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ message: "No token, authorization denied" });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') return res.status(403).json({ message: "Access denied" });
  } catch (err) {
    return res.status(401).json({ message: "Invalid token" });
  }

  if (!deliveryId || !status) {
    return res.status(400).json({ message: "Delivery ID and status are required." });
  }

  const normalizedStatus = status.toLowerCase();
  const validStatuses = ['pending', 'processing', 'accepted', 'rejected', 'in transit', 'delivered'];
  if (!validStatuses.includes(normalizedStatus)) {
    return res.status(400).json({ message: "Invalid status value" });
  }

  console.log(`Updating delivery ${deliveryId} → ${normalizedStatus}`);

  await pool.query('START TRANSACTION');

  try {
    // 1. UPDATE DELIVERY STATUS
    let deliveryQuery = `UPDATE delivery SET status = ? WHERE deliveryId = ?`;
    let deliveryParams = [normalizedStatus, deliveryId];

    if (normalizedStatus === 'delivered') {
      deliveryQuery = `UPDATE delivery SET status = ?, deliveryDate = CURRENT_TIMESTAMP WHERE deliveryId = ?`;
      deliveryParams = [normalizedStatus, deliveryId];
    }

    const [deliveryResult] = await pool.query(deliveryQuery, deliveryParams);
    if (deliveryResult.affectedRows === 0) {
      await pool.query('ROLLBACK');
      return res.status(404).json({ message: "Delivery not found" });
    }

    // 2. GET orderId
    const [deliveryRec] = await pool.query(`SELECT orderId FROM delivery WHERE deliveryId = ?`, [deliveryId]);
    if (!deliveryRec.length) {
      await pool.query('ROLLBACK');
      return res.status(404).json({ message: "No order linked to delivery" });
    }
    const orderId = deliveryRec[0].orderId;

    // 3. UPDATE ORDER STATUS
    let orderStatus = normalizedStatus;
    if (normalizedStatus === 'accepted') orderStatus = 'processing';
    if (normalizedStatus === 'rejected') orderStatus = 'cancelled';

    const [orderResult] = await pool.query(
      `UPDATE orders SET status = ?, updatedAt = CURRENT_TIMESTAMP WHERE orderId = ?`,
      [orderStatus, orderId]
    );
    if (orderResult.affectedRows === 0) {
      await pool.query('ROLLBACK');
      return res.status(500).json({ message: "Failed to update order status" });
    }

    // 4. PAY FARMER ON 'delivered'
    if (normalizedStatus === 'delivered') {
      try {
        const [orderDetails] = await pool.query(`
          SELECT od.quantity, p.price, o.farmerId
          FROM orderdetails od
          JOIN products p ON od.productId = p.productId
          JOIN orders o ON od.orderId = o.orderId
          WHERE od.orderId = ?
        `, [orderId]);

        if (!orderDetails.length) {
          console.warn(`No order details for orderId ${orderId}`);
        } else {
          const { quantity, price, farmerId } = orderDetails[0];
          const payoutAmount = quantity * price;
          
          // FIXED: Short unique reference (max 30 chars)
          const reference = `payout-${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
          const transactionId = `TXN${Date.now()}`;

          const [bank] = await pool.query(`
            SELECT chapa_bank_id, account_number, account_name
            FROM farmer_bank_details
            WHERE farmer_id = ? AND is_verified = 1 AND is_default = 1
            LIMIT 1
          `, [farmerId]);

          if (!bank.length) {
            await pool.query(`
              INSERT INTO transactions 
              (transactionId, type, orderId, method, status, refId, amount, reason, createdAt)
              VALUES (?, 'paymentToFarmer', ?, 'chapa', 'failed', NULL, ?, 'No verified bank account', NOW())
            `, [transactionId, orderId, payoutAmount]);
            console.warn(`Payout failed: No bank for farmer ${farmerId}`);
          } else {
            const { chapa_bank_id, account_number, account_name } = bank[0];

            const chapaPayload = {
              account_name,
              account_number,
              amount: payoutAmount.toString(),
              currency: 'ETB',
              bank_code: chapa_bank_id,
              reference  // < 36 chars
            };

            try {
              const chapaRes = await axios.post('https://api.chapa.co/v1/transfers', chapaPayload, {
                headers: {
                  'Authorization': `Bearer ${process.env.CHAPA_SECRET_KEY}`,
                  'Content-Type': 'application/json'
                }
              });

              const chapaData = chapaRes.data;
              const returnedRef = chapaData.data?.reference || reference;
              const isSuccess = chapaData.status === 'success';
              const payoutStatus = isSuccess ? 'completed' : 'failed';
              const reason = isSuccess ? null : JSON.stringify(chapaData);

              await pool.query(`
                INSERT INTO transactions 
                (transactionId, type, orderId, method, status, refId, amount, reason, createdAt)
                VALUES (?, 'paymentToFarmer', ?, 'chapa', ?, ?, ?, ?, NOW())
              `, [transactionId, orderId, payoutStatus, returnedRef, payoutAmount, reason]);

              console.log(`Payout ${payoutStatus}: ${payoutAmount} ETB → ${account_name} (Ref: ${returnedRef})`);
            } catch (chapaErr) {
              const errorData = chapaErr.response?.data || { message: chapaErr.message };
              const returnedRef = errorData.data?.reference || reference;

              await pool.query(`
                INSERT INTO transactions 
                (transactionId, type, orderId, method, status, refId, amount, reason, createdAt)
                VALUES (?, 'paymentToFarmer', ?, 'chapa', 'failed', ?, ?, ?, NOW())
              `, [transactionId, orderId, returnedRef, payoutAmount, JSON.stringify(errorData)]);

              console.error('Chapa payout failed:', errorData);
            }
          }
        }
      } catch (payoutErr) {
        console.error('Payout processing error (non-fatal):', payoutErr);
      }
    }

    await pool.query('COMMIT');

    res.status(200).json({
      message: `Delivery ${deliveryId} updated to '${normalizedStatus}'`,
      orderStatus: orderStatus,
      payout: normalizedStatus === 'delivered' ? 'processed' : 'skipped'
    });

  } catch (err) {
    await pool.query('ROLLBACK');
    console.error("Delivery update failed:", err);
    res.status(500).json({ message: "Failed to update delivery.", error: err.message });
  }
};