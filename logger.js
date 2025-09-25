const fs = require('fs');
const path = require('path');

// Create logs directory
const logsDir = path.join(__dirname, '../../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const logFile = path.join(logsDir, 'app.log');

// Simple logger
const log = (level, message, data = {}) => {
  const timestamp = new Date().toISOString();
  const logEntry = {
    timestamp,
    level,
    message,
    ...data
  };
  
  const logLine = JSON.stringify(logEntry) + '\n';
  
  // Console output with colors
  const colors = {
    info: '\x1b[36m',
    warn: '\x1b[33m',
    error: '\x1b[31m',
    debug: '\x1b[35m',
    reset: '\x1b[0m'
  };
  
  console.log(`${colors[level]}[${timestamp}] ${level.toUpperCase()}: ${message}${colors.reset}`, data);
  
  // Write to file
  try {
    fs.appendFileSync(logFile, logLine);
  } catch (err) {
    console.error('Failed to write to log file:', err.message);
  }
};

const logger = {
  info: (message, data) => log('info', message, data),
  warn: (message, data) => log('warn', message, data),
  error: (message, data) => log('error', message, data),
  debug: (message, data) => log('debug', message, data)
};

// HTTP request logger middleware
const httpLogger = (req, res, next) => {
  const start = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    const level = res.statusCode >= 400 ? 'warn' : 'info';
    
    logger[level](`${req.method} ${req.originalUrl}`, {
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });
  });
  
  next();
};

// Specialized loggers
const logUserAction = (userId, action, details = {}) => {
  logger.info(`User action: ${action}`, { userId, ...details });
};

const logAuthAttempt = (email, success, ip, reason = null) => {
  const level = success ? 'info' : 'warn';
  logger[level](`Login ${success ? 'SUCCESS' : 'FAILED'}`, { email, ip, reason });
};

const logPayment = (userId, amount, status, details = {}) => {
  logger.info(`Payment: ${status}`, { userId, amount, ...details });
};

const logTestAction = (userId, testId, action, details = {}) => {
  logger.info(`Test ${action}`, { userId, testId, ...details });
};

module.exports = {
  logger,
  httpLogger,
  logUserAction,
  logAuthAttempt,
  logPayment,
  logTestAction
};