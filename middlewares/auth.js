const jwt = require("jsonwebtoken");

const authMiddleware = (req, res, next) => {
  // Extract token from Authorization header
  const authHeader = req.header("Authorization");
  console.log("Authorization header:", authHeader); // Debug log
  const token = authHeader?.replace("Bearer ", "");

  // Check if token exists
  if (!token) {
    console.log("No token provided");
    return res.status(401).json({ message: "No token, authorization denied" });
  }

  // Verify token
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    console.log("Decoded token payload:", decoded); // Debug decoded payload
    req.user = decoded; // Attach decoded user to request object
    next();
  } catch (err) {
    console.error("Token verification error:", err.message); // Debug error
    let errorMessage = "Token is invalid";
    if (err.name === "TokenExpiredError") {
      errorMessage = "Token has expired";
    } else if (err.name === "JsonWebTokenError") {
      errorMessage = "Invalid token signature";
    }
    return res.status(401).json({ message: errorMessage });
  }
};

module.exports = authMiddleware; 