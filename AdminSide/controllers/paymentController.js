const pool = require('../../config/db');
const jwt = require('jsonwebtoken');

exports.getAllTransactions = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "No token, authorization denied" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') {
      return res.status(403).json({ message: "Access denied" });
    }

    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1;
    const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const lastYear = currentMonth === 1 ? currentYear - 1 : currentYear;

    const currentStart = `${currentYear}-${currentMonth.toString().padStart(2, '0')}-01`;
    const currentEnd = `${currentYear}-${currentMonth.toString().padStart(2, '0')}-${currentDate.getDate().toString().padStart(2, '0')}`;
    const lastStart = `${lastYear}-${lastMonth.toString().padStart(2, '0')}-01`;
    const lastEnd = `${lastYear}-${lastMonth.toString().padStart(2, '0')}-${new Date(lastYear, lastMonth, 0).getDate().toString().padStart(2, '0')}`;

    const [rows] = await pool.query(`
      SELECT 
        t.transactionId AS id,
        t.type,
        t.orderId,
        t.method,
        t.status,
        t.refId,
        t.createdAt AS date,
        t.reason,
        b.buyerName AS buyer,
        f.farmerName AS farmer,
        p.productName AS product,
        (p.price * od.quantity) AS amount,
        b.buyerId AS buyerId
      FROM transactions t
      LEFT JOIN orders o ON t.orderId = o.orderId
      LEFT JOIN orderdetails od ON o.orderId = od.orderId
      LEFT JOIN buyers b ON o.buyerId = b.buyerId
      LEFT JOIN farmers f ON o.farmerId = f.farmersId
      LEFT JOIN products p ON od.productId = p.productId
      ORDER BY t.createdAt DESC
    `);

    // Calculate summaries for current month and previous month
    const currentCompletedPayments = rows.filter(row => row.type === 'payment' && row.status === 'completed' && row.date >= currentStart && row.date <= currentEnd);
    const previousCompletedPayments = rows.filter(row => row.type === 'payment' && row.status === 'completed' && row.date >= lastStart && row.date <= lastEnd);

    const currentTotalPayments = currentCompletedPayments.reduce((sum, row) => sum + (row.amount || 0), 0);
    const previousTotalPayments = previousCompletedPayments.reduce((sum, row) => sum + (row.amount || 0), 0);
    const totalPaymentsChange = previousTotalPayments > 0 ? ((currentTotalPayments - previousTotalPayments) / previousTotalPayments) * 100 : (currentTotalPayments > 0 ? 100 : 0);

    const currentSuccessfulPayments = currentCompletedPayments.length;
    const previousSuccessfulPayments = previousCompletedPayments.length;
    const successfulPaymentsChange = previousSuccessfulPayments > 0 ? ((currentSuccessfulPayments - previousSuccessfulPayments) / previousSuccessfulPayments) * 100 : (currentSuccessfulPayments > 0 ? 100 : 0);

    const currentPendingRefunds = rows.filter(row => row.type === 'refund' && row.status === 'pending' && row.date >= currentStart && row.date <= currentEnd).length;
    const previousPendingRefunds = rows.filter(row => row.type === 'refund' && row.status === 'pending' && row.date >= lastStart && row.date <= lastEnd).length;
    const pendingRefundsChange = previousPendingRefunds > 0 ? ((currentPendingRefunds - previousPendingRefunds) / previousPendingRefunds) * 100 : (currentPendingRefunds > 0 ? 100 : 0);

    const currentTotalRefunded = rows.filter(row => row.type === 'refund' && row.status === 'approved' && row.date >= currentStart && row.date <= currentEnd).reduce((sum, row) => sum + (row.amount || 0), 0);
    const previousTotalRefunded = rows.filter(row => row.type === 'refund' && row.status === 'approved' && row.date >= lastStart && row.date <= lastEnd).reduce((sum, row) => sum + (row.amount || 0), 0);
    const totalRefundedChange = previousTotalRefunded > 0 ? ((currentTotalRefunded - previousTotalRefunded) / previousTotalRefunded) * 100 : (currentTotalRefunded > 0 ? 100 : 0);

    const currentAvgOrderValue = currentSuccessfulPayments > 0 ? currentTotalPayments / currentSuccessfulPayments : 0;
    const previousAvgOrderValue = previousSuccessfulPayments > 0 ? previousTotalPayments / previousSuccessfulPayments : 0;
    const avgOrderValueChange = previousAvgOrderValue > 0 ? ((currentAvgOrderValue - previousAvgOrderValue) / previousAvgOrderValue) * 100 : (currentAvgOrderValue > 0 ? 100 : 0);

    const paymentSummary = {
      totalPayments: currentTotalPayments,
      totalPaymentsChange: totalPaymentsChange.toFixed(2),
      successfulPayments: currentSuccessfulPayments,
      successfulPaymentsChange: successfulPaymentsChange.toFixed(2),
      pendingRefunds: currentPendingRefunds,
      pendingRefundsChange: pendingRefundsChange.toFixed(2),
      totalRefunded: currentTotalRefunded,
      totalRefundedChange: totalRefundedChange.toFixed(2),
      averageOrderValue: currentAvgOrderValue.toFixed(2),
      averageOrderValueChange: avgOrderValueChange.toFixed(2),
    };

    const transactions = rows.map(row => ({
      id: row.id,
      type: row.type || 'payment',
      orderId: row.orderId || 'N/A',
      method: row.method || 'N/A',
      status: row.status || 'pending',
      refId: row.refId || 'N/A',
      date: row.date.toISOString().split('T')[0],
      reason: row.reason || 'N/A',
      farmer: row.farmer || 'Unknown Farmer',
      buyer: row.buyer || 'Unknown Buyer',
      product: row.product || 'Unknown Product',
      amount: row.amount || 0,
      buyerId: row.buyerId || 'N/A'
    }));

    res.status(200).json({ transactions, paymentSummary });
  } catch (err) {
    console.error("Get all transactions error:", err);
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    res.status(500).json({ message: "Failed to fetch transactions.", error: err.message });
  }
};

exports.updateTransactionStatus = async (req, res) => {
  const transactionId = req.params.transactionId;
  const { status } = req.body;
  if (!transactionId || !status) {
    return res.status(400).json({ message: "transactionId and status are required" });
  }

  // Validate status values
  const validStatuses = ['pending', 'processing', 'completed', 'failed', 'approved', 'rejected'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ message: `Invalid status value. Must be one of: ${validStatuses.join(', ')}` });
  }

  try {
    const [result] = await pool.query(
      `UPDATE transactions SET status = ? WHERE transactionId = ?`,
      [status, transactionId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Transaction not found" });
    }
    res.status(200).json({ message: "Transaction status updated successfully" });
  } catch (err) {
    console.error("Update transaction status error:", err);
    res.status(500).json({ message: "Failed to update transaction status.", error: err.message, stack: err.stack });
  }
};