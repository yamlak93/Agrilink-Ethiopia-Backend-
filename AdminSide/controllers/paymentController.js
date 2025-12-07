// controllers/paymentController.js
const pool = require('../../config/db');
const jwt = require('jsonwebtoken');

// Helper: Convert Date → "YYYY-MM-DD"
const toDateString = (date) => {
  if (!date) return null;
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

exports.getAllTransactions = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ message: 'No token' });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'Admin') return res.status(403).json({ message: 'Forbidden' });

    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth() + 1;
    const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const lastYear = currentMonth === 1 ? currentYear - 1 : currentYear;

    const currentStart = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`;
    const currentEnd = today.toISOString().split('T')[0];
    const lastStart = `${lastYear}-${String(lastMonth).padStart(2, '0')}-01`;
    const lastEnd = `${lastYear}-${String(lastMonth).padStart(2, '0')}-${new Date(lastYear, lastMonth, 0).getDate()}`;

    const [rawRows] = await pool.query(`
      SELECT 
        t.transactionId AS id,
        t.type,
        t.orderId,
        t.method,
        t.status,
        t.refId,
        t.reason,
        t.amount,
        t.createdAt,
        b.buyerName AS buyer,
        f.farmerName AS farmer,
        p.productName,
        p.unit,
        od.quantity,
        p.price,
        (od.quantity * p.price) AS productTotal,
        b.buyerId
      FROM transactions t
      LEFT JOIN orders o ON t.orderId = o.orderId
      LEFT JOIN orderdetails od ON o.orderId = od.orderId
      LEFT JOIN products p ON od.productId = p.productId
      LEFT JOIN buyers b ON o.buyerId = b.buyerId
      LEFT JOIN farmers f ON o.farmerId = f.farmersId
      WHERE t.createdAt IS NOT NULL
      ORDER BY t.createdAt DESC
    `);

    // GROUP BY TRANSACTION ID
    const grouped = rawRows.reduce((acc, row) => {
      const txId = row.id;
      if (!acc[txId]) {
        acc[txId] = {
          id: row.id,
          type: row.type,
          orderId: row.orderId || 'N/A',
          method: row.method || 'N/A',
          status: row.status || 'pending',
          refId: row.refId || 'N/A',
          reason: row.reason || null,
          amount: Number(row.amount || 0),
          date: toDateString(row.createdAt),
          buyer: row.buyer || 'Unknown Buyer',
          farmer: row.farmer || 'Unknown Farmer',
          buyerId: row.buyerId || null,
          products: [],
          total: 0,
        };
      }

      if (row.productName) {
        const product = {
          name: row.productName,
          quantity: row.quantity,
          unit: row.unit || '',
          price: row.price,
          total: Number(row.productTotal || 0),
        };
        acc[txId].products.push(product);
        acc[txId].total += product.total;
      }

      return acc;
    }, {});

    const transactions = Object.values(grouped).map(tx => ({
      ...tx,
      product: tx.products.length > 0
        ? `${tx.products[0].name} — ${tx.products[0].quantity} ${tx.products[0].unit}`
        : 'N/A',
      productList: tx.products,
    }));

    // === SUMMARY CALCULATION (same as before) ===
    const inRange = (dateStr, start, end) => dateStr && dateStr >= start && dateStr <= end;

    const currentPayments = transactions.filter(t =>
      (t.type === 'payment' || t.type === 'paymentToFarmer') &&
      t.status === 'completed' &&
      inRange(t.date, currentStart, currentEnd)
    );

    const lastPayments = transactions.filter(t =>
      (t.type === 'payment' || t.type === 'paymentToFarmer') &&
      t.status === 'completed' &&
      inRange(t.date, lastStart, lastEnd)
    );

    const currentTotal = currentPayments.reduce((s, t) => s + t.amount, 0);
    const lastTotal = lastPayments.reduce((s, t) => s + t.amount, 0);
    const totalChange = lastTotal > 0 ? ((currentTotal - lastTotal) / lastTotal) * 100 : currentTotal > 0 ? 100 : 0;

    const currentSuccess = currentPayments.length;
    const lastSuccess = lastPayments.length;
    const successChange = lastSuccess > 0 ? ((currentSuccess - lastSuccess) / lastSuccess) * 100 : currentSuccess > 0 ? 100 : 0;

    const pendingRefunds = transactions.filter(t => t.type === 'refund' && t.status === 'pending' && inRange(t.date, currentStart, currentEnd)).length;
    const totalRefunded = transactions.filter(t => t.type === 'refund' && t.status === 'approved' && inRange(t.date, currentStart, currentEnd)).reduce((s, t) => s + t.amount, 0);

    const currentAvg = currentSuccess > 0 ? currentTotal / currentSuccess : 0;
    const lastAvg = lastSuccess > 0 ? lastTotal / lastSuccess : 0;
    const avgChange = lastAvg > 0 ? ((currentAvg - lastAvg) / lastAvg) * 100 : currentAvg > 0 ? 100 : 0;

    const paymentSummary = {
      totalPayments: Math.round(currentTotal),
      totalPaymentsChange: Number(totalChange.toFixed(2)),
      successfulPayments: currentSuccess,
      successfulPaymentsChange: Number(successChange.toFixed(2)),
      pendingRefunds,
      totalRefunded: Math.round(totalRefunded),
      averageOrderValue: Number(currentAvg.toFixed(2)),
      averageOrderValueChange: Number(avgChange.toFixed(2)),
    };

    res.json({ transactions, paymentSummary });
  } catch (err) {
    console.error('ERROR:', err);
    if (err.name === 'JsonWebTokenError') return res.status(401).json({ message: 'Invalid token' });
    res.status(500).json({ message: 'Server error' });
  }
};

// ────── UPDATE STATUS (unchanged) ──────
exports.updateTransactionStatus = async (req, res) => {
  const { transactionId } = req.params;
  const { status } = req.body;

  const valid = ['pending', 'processing', 'completed', 'failed', 'approved', 'rejected'];
  if (!valid.includes(status)) return res.status(400).json({ message: 'Invalid status' });

  try {
    const [result] = await pool.query(
      `UPDATE transactions SET status = ? WHERE transactionId = ?`,
      [status, transactionId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Not found' });
    res.json({ message: 'Updated' });
  } catch (err) {
    console.error('UPDATE ERROR:', err);
    res.status(500).json({ message: 'Update failed' });
  }
};