const jwt = require('jsonwebtoken');
const { query } = require('../config/database');
const { logger } = require('../utils/logger');

// Generate JWT tokens
const generateTokens = (userId) => {
  const accessToken = jwt.sign({ userId }, process.env.JWT_SECRET, { 
    expiresIn: process.env.JWT_EXPIRES_IN || '24h' 
  });
  
  const refreshToken = jwt.sign({ userId }, process.env.JWT_SECRET, { 
    expiresIn: '7d' 
  });
  
  return { accessToken, refreshToken };
};

// Verify JWT token
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) {
      return res.status(401).json({ 
        error: 'Access token required',
        message: 'Please provide a valid access token'
      });
    }
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    const users = await query(
      'SELECT * FROM users WHERE id = ? AND is_deleted = 0',
      [decoded.userId]
    );
    
    if (users.length === 0) {
      return res.status(401).json({ 
        error: 'User not found',
        message: 'The user associated with this token no longer exists'
      });
    }
    
    const user = users[0];
    
    // Update last login
    await query('UPDATE users SET last_login = NOW() WHERE id = ?', [user.id]);
    
    req.user = {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      subscriptionStatus: user.subscription_status,
      subscriptionEnd: user.subscription_end,
      isVerified: user.is_verified
    };
    
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        error: 'Token expired',
        message: 'Your session has expired. Please login again.'
      });
    }
    
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ 
        error: 'Invalid token',
        message: 'Please provide a valid access token'
      });
    }
    
    logger.error('Authentication error:', error);
    return res.status(500).json({ 
      error: 'Authentication error',
      message: 'An error occurred during authentication'
    });
  }
};

// Require active subscription
const requireSubscription = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ 
      error: 'Authentication required',
      message: 'Please login to access this resource'
    });
  }
  
  const validStatuses = ['active', 'trial'];
  if (!validStatuses.includes(req.user.subscriptionStatus)) {
    return res.status(403).json({ 
      error: 'Subscription required',
      message: 'This feature requires an active subscription'
    });
  }
  
  // Check subscription expiry
  if (req.user.subscriptionEnd && new Date() > new Date(req.user.subscriptionEnd)) {
    return res.status(403).json({ 
      error: 'Subscription expired',
      message: 'Your subscription has expired. Please renew to continue.'
    });
  }
  
  next();
};

// Require admin access
const requireAdmin = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ 
        error: 'Authentication required',
        message: 'Please login to access this resource'
      });
    }
    
    const admins = await query(
      'SELECT role FROM admins WHERE user_id = ?',
      [req.user.id]
    );
    
    if (admins.length === 0) {
      return res.status(403).json({ 
        error: 'Admin access required',
        message: 'You do not have permission to access this resource'
      });
    }
    
    req.admin = { role: admins[0].role };
    next();
  } catch (error) {
    logger.error('Admin check error:', error);
    return res.status(500).json({ 
      error: 'Authorization error',
      message: 'An error occurred during authorization'
    });
  }
};

// Optional authentication
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) {
      req.user = null;
      return next();
    }
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const users = await query(
      'SELECT * FROM users WHERE id = ? AND is_deleted = 0',
      [decoded.userId]
    );
    
    if (users.length > 0) {
      const user = users[0];
      req.user = {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        subscriptionStatus: user.subscription_status
      };
    } else {
      req.user = null;
    }
    
    next();
  } catch (error) {
    req.user = null;
    next();
  }
};

module.exports = {
  generateTokens,
  authenticateToken,
  requireSubscription,
  requireAdmin,
  optionalAuth
};