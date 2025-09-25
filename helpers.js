const crypto = require('crypto');
const path = require('path');

// Generate random string
const generateRandomString = (length = 32) => {
  return crypto.randomBytes(length).toString('hex');
};

// Generate verification token
const generateVerificationToken = () => {
  return generateRandomString(32);
};

// Validate email format
const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

// Validate password strength
const validatePassword = (password) => {
  const errors = [];
  
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }
  
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }
  
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }
  
  if (!/\d/.test(password)) {
    errors.push('Password must contain at least one number');
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
};

// Format date for display
const formatDate = (date, format = 'YYYY-MM-DD') => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  
  switch (format) {
    case 'YYYY-MM-DD':
      return `${year}-${month}-${day}`;
    case 'DD/MM/YYYY':
      return `${day}/${month}/${year}`;
    case 'YYYY-MM-DD HH:mm':
      return `${year}-${month}-${day} ${hours}:${minutes}`;
    default:
      return d.toISOString();
  }
};

// Calculate days between dates
const daysBetween = (date1, date2) => {
  const oneDay = 24 * 60 * 60 * 1000;
  const firstDate = new Date(date1);
  const secondDate = new Date(date2);
  
  return Math.round(Math.abs((firstDate - secondDate) / oneDay));
};

// Check if date is expired
const isExpired = (expiryDate) => {
  return new Date() > new Date(expiryDate);
};

// Sanitize filename for uploads
const sanitizeFilename = (filename) => {
  return filename
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
};

// Get file extension
const getFileExtension = (filename) => {
  return path.extname(filename).toLowerCase().substring(1);
};

// Validate file type
const isValidFileType = (filename, allowedTypes) => {
  const extension = getFileExtension(filename);
  return allowedTypes.includes(extension);
};

// Convert bytes to readable format
const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// Calculate percentage
const calculatePercentage = (value, total, decimals = 2) => {
  if (total === 0) return 0;
  return parseFloat(((value / total) * 100).toFixed(decimals));
};

// Round to decimal places
const roundToDecimals = (num, decimals = 2) => {
  return Math.round(num * Math.pow(10, decimals)) / Math.pow(10, decimals);
};

// Generate slug from string
const generateSlug = (str) => {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '') // Remove non-word chars
    .replace(/[\s_-]+/g, '-') // Replace spaces, underscores, and hyphens with single hyphen
    .replace(/^-+|-+$/g, ''); // Remove leading/trailing hyphens
};

// Escape HTML to prevent XSS
const escapeHtml = (unsafe) => {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
};

// Parse JSON safely
const safeJsonParse = (str, defaultValue = null) => {
  try {
    return JSON.parse(str);
  } catch (e) {
    return defaultValue;
  }
};

// Deep clone object
const deepClone = (obj) => {
  if (obj === null || typeof obj !== "object") return obj;
  if (obj instanceof Date) return new Date(obj.getTime());
  if (obj instanceof Array) return obj.map(item => deepClone(item));
  
  if (typeof obj === "object") {
    const clonedObj = {};
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        clonedObj[key] = deepClone(obj[key]);
      }
    }
    return clonedObj;
  }
};

// Remove undefined/null values from object
const cleanObject = (obj) => {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined && value !== null) {
      cleaned[key] = value;
    }
  }
  return cleaned;
};

// Paginate array
const paginateArray = (array, page = 1, limit = 10) => {
  const offset = (page - 1) * limit;
  const paginatedItems = array.slice(offset, offset + limit);
  
  return {
    data: paginatedItems,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: array.length,
      pages: Math.ceil(array.length / limit)
    }
  };
};

// Generate random TOEFL score (for testing)
const generateMockScore = (skill = null) => {
  const baseScore = Math.floor(Math.random() * 15) + 15; // 15-30
  const skills = {
    reading: baseScore + Math.floor(Math.random() * 3),
    listening: baseScore + Math.floor(Math.random() * 3),
    speaking: baseScore + Math.floor(Math.random() * 3),
    writing: baseScore + Math.floor(Math.random() * 3)
  };
  
  // Ensure scores don't exceed 30
  Object.keys(skills).forEach(key => {
    skills[key] = Math.min(skills[key], 30);
  });
  
  return skill ? skills[skill] : skills;
};

// Time formatting utilities
const formatDuration = (minutes) => {
  if (minutes < 60) {
    return `${minutes}m`;
  }
  
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  
  if (remainingMinutes === 0) {
    return `${hours}h`;
  }
  
  return `${hours}h ${remainingMinutes}m`;
};

// Convert seconds to time string
const secondsToTime = (seconds) => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  
  if (hrs > 0) {
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

// Validate TOEFL score range
const isValidTOEFLScore = (score, skill = null) => {
  const numScore = parseInt(score);
  if (isNaN(numScore)) return false;
  
  // Individual skill scores: 0-30
  if (skill) {
    return numScore >= 0 && numScore <= 30;
  }
  
  // Total score: 0-120
  return numScore >= 0 && numScore <= 120;
};

// Generate test recommendations based on performance
const generateRecommendations = (userProgress) => {
  const recommendations = [];
  
  Object.entries(userProgress).forEach(([skill, data]) => {
    const accuracy = data.totalQuestions > 0 ? 
      (data.correctAnswers / data.totalQuestions) * 100 : 0;
    
    if (accuracy < 60) {
      recommendations.push({
        type: 'skill_focus',
        skill: skill,
        priority: 'high',
        message: `Focus on ${skill} - your accuracy is ${Math.round(accuracy)}%`
      });
    } else if (accuracy < 80) {
      recommendations.push({
        type: 'skill_improvement',
        skill: skill,
        priority: 'medium',
        message: `Good progress in ${skill} - try harder questions`
      });
    }
  });
  
  return recommendations;
};

// Rate limiting helper
const createRateLimiter = (windowMs = 15 * 60 * 1000, maxRequests = 100) => {
  const requests = new Map();
  
  return (identifier) => {
    const now = Date.now();
    const windowStart = now - windowMs;
    
    // Clean old requests
    for (const [key, timestamps] of requests.entries()) {
      requests.set(key, timestamps.filter(time => time > windowStart));
      if (requests.get(key).length === 0) {
        requests.delete(key);
      }
    }
    
    // Check current requests
    const userRequests = requests.get(identifier) || [];
    
    if (userRequests.length >= maxRequests) {
      return {
        allowed: false,
        resetTime: Math.max(...userRequests) + windowMs
      };
    }
    
    // Add current request
    userRequests.push(now);
    requests.set(identifier, userRequests);
    
    return {
      allowed: true,
      remaining: maxRequests - userRequests.length
    };
  };
};

module.exports = {
  generateRandomString,
  generateVerificationToken,
  isValidEmail,
  validatePassword,
  formatDate,
  daysBetween,
  isExpired,
  sanitizeFilename,
  getFileExtension,
  isValidFileType,
  formatFileSize,
  calculatePercentage,
  roundToDecimals,
  generateSlug,
  escapeHtml,
  safeJsonParse,
  deepClone,
  cleanObject,
  paginateArray,
  generateMockScore,
  formatDuration,
  secondsToTime,
  isValidTOEFLScore,
  generateRecommendations,
  createRateLimiter
};