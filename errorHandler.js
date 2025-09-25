const { logger } = require('../utils/logger');

// Custom error classes
class AppError extends Error {
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = true;
    this.code = code;
    
    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message, errors = []) {
    super(message, 400, 'VALIDATION_ERROR');
    this.errors = errors;
  }
}

class AuthenticationError extends AppError {
  constructor(message = 'Authentication failed') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

class AuthorizationError extends AppError {
  constructor(message = 'Access denied') {
    super(message, 403, 'AUTHORIZATION_ERROR');
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND_ERROR');
  }
}

class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super(message, 409, 'CONFLICT_ERROR');
  }
}

// Handle different error types
const handleDatabaseError = (error) => {
  let message = 'Database error occurred';
  let statusCode = 500;
  
  if (error.code === 'ER_DUP_ENTRY') {
    message = 'This record already exists';
    statusCode = 409;
  } else if (error.code === 'ER_NO_REFERENCED_ROW_2') {
    message = 'Referenced record not found';
    statusCode = 400;
  } else if (error.code === 'ECONNREFUSED') {
    message = 'Database connection failed';
    statusCode = 503;
  }
  
  return new AppError(message, statusCode, 'DATABASE_ERROR');
};

const handleJWTError = (error) => {
  if (error.name === 'TokenExpiredError') {
    return new AuthenticationError('Token has expired');
  }
  
  if (error.name === 'JsonWebTokenError') {
    return new AuthenticationError('Invalid token');
  }
  
  return new AuthenticationError('Token verification failed');
};

// Send error in development
const sendErrorDev = (err, req, res) => {
  logger.error('Development Error:', {
    error: {
      message: err.message,
      stack: err.stack,
      statusCode: err.statusCode,
      code: err.code
    },
    request: {
      method: req.method,
      url: req.originalUrl,
      user: req.user?.id || 'anonymous'
    }
  });
  
  res.status(err.statusCode || 500).json({
    status: err.status || 'error',
    error: {
      message: err.message,
      code: err.code,
      statusCode: err.statusCode,
      stack: err.stack,
      ...(err.errors && { errors: err.errors })
    },
    timestamp: new Date().toISOString()
  });
};

// Send error in production
const sendErrorProd = (err, req, res) => {
  // Operational errors - send to client
  if (err.isOperational) {
    logger.warn('Operational Error:', {
      message: err.message,
      statusCode: err.statusCode,
      code: err.code,
      user: req.user?.id || 'anonymous',
      url: req.originalUrl
    });
    
    const response = {
      status: err.status,
      message: err.message,
      code: err.code,
      timestamp: new Date().toISOString()
    };
    
    if (err instanceof ValidationError && err.errors) {
      response.errors = err.errors;
    }
    
    return res.status(err.statusCode).json(response);
  }
  
  // Programming errors - log and send generic message
  logger.error('Programming Error:', {
    error: {
      message: err.message,
      stack: err.stack
    },
    request: {
      method: req.method,
      url: req.originalUrl,
      user: req.user?.id || 'anonymous'
    }
  });
  
  res.status(500).json({
    status: 'error',
    message: 'Something went wrong on our end. Please try again later.',
    code: 'INTERNAL_SERVER_ERROR',
    timestamp: new Date().toISOString()
  });
};

// Main error handler
const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;
  
  // Handle database errors
  if (err.code && (err.code.startsWith('ER_') || err.code === 'ECONNREFUSED')) {
    error = handleDatabaseError(err);
  }
  
  // Handle JWT errors
  if (err.name && ['JsonWebTokenError', 'TokenExpiredError'].includes(err.name)) {
    error = handleJWTError(err);
  }
  
  // Handle validation errors
  if (err.array && typeof err.array === 'function') {
    const errors = err.array();
    error = new ValidationError('Validation failed', errors);
  }
  
  // Send response based on environment
  if (process.env.NODE_ENV === 'development') {
    sendErrorDev(error, req, res);
  } else {
    sendErrorProd(error, req, res);
  }
};

// Async wrapper
const catchAsync = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

module.exports = {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  errorHandler,
  catchAsync
};