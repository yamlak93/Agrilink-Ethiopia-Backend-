const jwt = require('jsonwebtoken');

const authMiddleware = (req, res, next) => {
  const authHeader = req.header('Authorization');
  console.log('Authorization header:', authHeader);
  const token = authHeader?.replace('Bearer ', '');
  
  // Define the login path to be used in the redirect signal
  const LOGIN_PATH = '/admin/login'; 

  if (!token) {
    console.log('No token provided');
    // If no token is provided, return standard 401
    return res.status(401).json({ 
      message: 'No token, authorization denied' 
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    console.log('Decoded token payload:', decoded);
    req.user = decoded;
    next();
  } catch (err) {
    console.error('Token verification error:', err.message);
    
    // Check specifically for TokenExpiredError
    if (err.name === 'TokenExpiredError') {
      console.log('Token has expired, signaling client redirect.');
      // Send a specific JSON payload to signal the frontend to redirect
      return res.status(401).json({
        message: 'Token has expired. Please log in again.',
        redirect: true,
        redirectTo: LOGIN_PATH 
      });
    } 
    
    // Handle other general JWT errors (e.g., JsonWebTokenError for invalid signature)
    let errorMessage = 'Token is invalid';
    if (err.name === 'JsonWebTokenError') {
      errorMessage = 'Invalid token signature';
    }
    
    return res.status(401).json({ 
      message: errorMessage 
    });
  }
};

module.exports = authMiddleware;
