const express = require('express');
const { body, validationResult } = require('express-validator');
const { query } = require('../config/database');
const { authenticateToken, optionalAuth, requireAdmin } = require('../middleware/auth');
const { catchAsync, ValidationError, NotFoundError } = require('../middleware/errorHandler');

const router = express.Router();

// Submit feedback (authenticated or anonymous)
router.post('/submit', [
  optionalAuth,
  body('type').isIn(['bug', 'feature', 'general', 'support']).withMessage('Valid feedback type required'),
  body('subject').trim().isLength({ min: 5, max: 200 }).withMessage('Subject must be 5-200 characters'),
  body('message').trim().isLength({ min: 10, max: 2000 }).withMessage('Message must be 10-2000 characters'),
  body('email').optional().isEmail().withMessage('Valid email required if provided')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ValidationError('Feedback validation failed', errors.array());
  }

  const { type, subject, message, email } = req.body;
  const userId = req.user?.id || null;
  const userEmail = email || req.user?.email || null;

  // Insert feedback
  const result = await query(
    `INSERT INTO feedback (user_id, type, subject, message, email, status)
     VALUES (?, ?, ?, ?, ?, 'new')`,
    [userId, type, subject, message, userEmail]
  );

  res.status(201).json({
    message: 'Feedback submitted successfully',
    feedback: {
      id: result.insertId,
      type,
      subject,
      status: 'new',
      submittedAt: new Date().toISOString()
    }
  });
}));

// Get user's feedback history (authenticated users only)
router.get('/my-feedback', authenticateToken, catchAsync(async (req, res) => {
  const { page = 1, limit = 10, status, type } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = ['user_id = ?'];
  let params = [req.user.id];

  if (status) {
    whereConditions.push('status = ?');
    params.push(status);
  }

  if (type) {
    whereConditions.push('type = ?');
    params.push(type);
  }

  const whereClause = `WHERE ${whereConditions.join(' AND ')}`;

  const feedback = await query(
    `SELECT id, type, subject, message, status, admin_response, 
            created_at, updated_at
     FROM feedback
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(limit), parseInt(offset)]
  );

  const totalResult = await query(
    `SELECT COUNT(*) as total FROM feedback ${whereClause}`,
    params
  );

  res.json({
    feedback: feedback.map(item => ({
      id: item.id,
      type: item.type,
      subject: item.subject,
      message: item.message,
      status: item.status,
      adminResponse: item.admin_response,
      createdAt: item.created_at,
      updatedAt: item.updated_at
    })),
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: parseInt(totalResult[0].total),
      pages: Math.ceil(totalResult[0].total / limit)
    }
  });
}));

// Get single feedback item
router.get('/:id', authenticateToken, catchAsync(async (req, res) => {
  const feedbackId = req.params.id;

  const feedback = await query(
    `SELECT * FROM feedback WHERE id = ? AND user_id = ?`,
    [feedbackId, req.user.id]
  );

  if (feedback.length === 0) {
    throw new NotFoundError('Feedback not found');
  }

  const item = feedback[0];

  res.json({
    feedback: {
      id: item.id,
      type: item.type,
      subject: item.subject,
      message: item.message,
      status: item.status,
      adminResponse: item.admin_response,
      createdAt: item.created_at,
      updatedAt: item.updated_at
    }
  });
}));

// FAQ endpoint
router.get('/public/faq', (req, res) => {
  const faq = [
    {
      category: 'Getting Started',
      questions: [
        {
          question: 'How do I start my TOEFL preparation?',
          answer: 'Begin with our diagnostic test to assess your current level, then follow our personalized study plan based on your results.'
        },
        {
          question: 'What is included in the free trial?',
          answer: 'The 7-day free trial includes access to practice questions, video lessons, and basic progress tracking.'
        }
      ]
    },
    {
      category: 'Subscription & Billing',
      questions: [
        {
          question: 'Can I cancel my subscription anytime?',
          answer: 'Yes, you can cancel your subscription at any time from your account settings. You will retain access until the end of your billing period.'
        },
        {
          question: 'Do you offer refunds?',
          answer: 'We offer a 30-day money-back guarantee for all paid subscriptions. Contact support for refund requests.'
        }
      ]
    },
    {
      category: 'Technical Support',
      questions: [
        {
          question: 'Why is the audio not playing?',
          answer: 'Check your internet connection and browser settings. Make sure audio is enabled and try refreshing the page.'
        },
        {
          question: 'Can I use BestMyTest on mobile?',
          answer: 'Yes, our platform is fully responsive and works on all devices including smartphones and tablets.'
        }
      ]
    }
  ];

  res.json({ faq });
});

// Contact support (simplified contact form)
router.post('/contact', [
  body('name').trim().isLength({ min: 2 }).withMessage('Name required'),
  body('email').isEmail().withMessage('Valid email required'),
  body('subject').trim().isLength({ min: 5 }).withMessage('Subject required'),
  body('message').trim().isLength({ min: 10 }).withMessage('Message must be at least 10 characters')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ValidationError('Contact form validation failed', errors.array());
  }

  const { name, email, subject, message } = req.body;

  // Insert as feedback with type 'support'
  const result = await query(
    `INSERT INTO feedback (user_id, type, subject, message, email, status)
     VALUES (NULL, 'support', ?, ?, ?, 'new')`,
    [subject, `From: ${name}\nEmail: ${email}\n\n${message}`, email]
  );

  res.json({
    message: 'Your message has been sent successfully. We will respond within 24 hours.',
    ticketId: result.insertId
  });
}));

// Admin: Get all feedback
router.get('/admin/all', requireAdmin, catchAsync(async (req, res) => {
  const { page = 1, limit = 20, status, type, search } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = [];
  let params = [];

  if (status) {
    whereConditions.push('f.status = ?');
    params.push(status);
  }

  if (type) {
    whereConditions.push('f.type = ?');
    params.push(type);
  }

  if (search) {
    whereConditions.push('(f.subject LIKE ? OR f.message LIKE ? OR f.email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

  const feedback = await query(
    `SELECT f.*, 
            CASE 
                WHEN u.id IS NOT NULL THEN CONCAT(u.first_name, ' ', u.last_name)
                ELSE 'Anonymous'
            END as user_name,
            COALESCE(u.email, f.email) as contact_email
     FROM feedback f
     LEFT JOIN users u ON f.user_id = u.id
     ${whereClause}
     ORDER BY f.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(limit), parseInt(offset)]
  );

  const totalResult = await query(
    `SELECT COUNT(*) as total FROM feedback f ${whereClause.replace('f.', '')}`,
    params.filter((_, index) => index < params.length - 2) // Remove limit and offset
  );

  res.json({
    feedback: feedback.map(item => ({
      id: item.id,
      type: item.type,
      subject: item.subject,
      message: item.message,
      status: item.status,
      userName: item.user_name,
      contactEmail: item.contact_email,
      adminResponse: item.admin_response,
      createdAt: item.created_at,
      updatedAt: item.updated_at
    })),
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: parseInt(totalResult[0].total),
      pages: Math.ceil(totalResult[0].total / limit)
    }
  });
}));

// Admin: Get single feedback item
router.get('/admin/:id', requireAdmin, catchAsync(async (req, res) => {
  const feedbackId = req.params.id;

  const feedback = await query(
    `SELECT f.*, 
            CASE 
                WHEN u.id IS NOT NULL THEN CONCAT(u.first_name, ' ', u.last_name)
                ELSE 'Anonymous'
            END as user_name,
            u.email as user_email,
            COALESCE(u.email, f.email) as contact_email
     FROM feedback f
     LEFT JOIN users u ON f.user_id = u.id
     WHERE f.id = ?`,
    [feedbackId]
  );

  if (feedback.length === 0) {
    throw new NotFoundError('Feedback not found');
  }

  const item = feedback[0];

  res.json({
    feedback: {
      id: item.id,
      type: item.type,
      subject: item.subject,
      message: item.message,
      status: item.status,
      userName: item.user_name,
      userEmail: item.user_email,
      contactEmail: item.contact_email,
      adminResponse: item.admin_response,
      createdAt: item.created_at,
      updatedAt: item.updated_at
    }
  });
}));

// Admin: Update feedback status and respond
router.put('/admin/:id', [
  requireAdmin,
  body('status').optional().isIn(['new', 'in_progress', 'resolved', 'closed']),
  body('adminResponse').optional().trim().isLength({ max: 2000 })
], catchAsync(async (req, res) => {
  const feedbackId = req.params.id;
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    throw new ValidationError('Update validation failed', errors.array());
  }

  const { status, adminResponse } = req.body;

  // Check if feedback exists
  const existingFeedback = await query(
    'SELECT id FROM feedback WHERE id = ?',
    [feedbackId]
  );

  if (existingFeedback.length === 0) {
    throw new NotFoundError('Feedback not found');
  }

  // Build update query
  const updates = [];
  const params = [];

  if (status) {
    updates.push('status = ?');
    params.push(status);
  }

  if (adminResponse !== undefined) {
    updates.push('admin_response = ?');
    params.push(adminResponse);
  }

  if (updates.length === 0) {
    return res.json({ message: 'No changes to update' });
  }

  updates.push('updated_at = NOW()');
  params.push(feedbackId);

  await query(
    `UPDATE feedback SET ${updates.join(', ')} WHERE id = ?`,
    params
  );

  res.json({
    message: 'Feedback updated successfully',
    feedbackId: parseInt(feedbackId),
    status,
    adminResponse
  });
}));

// Admin: Get feedback statistics
router.get('/admin/stats', requireAdmin, catchAsync(async (req, res) => {
  const { period = '30' } = req.query;

  const stats = await query(
    `SELECT 
        COUNT(*) as total_feedback,
        COUNT(CASE WHEN status = 'new' THEN 1 END) as new_feedback,
        COUNT(CASE WHEN status = 'in_progress' THEN 1 END) as in_progress,
        COUNT(CASE WHEN status = 'resolved' THEN 1 END) as resolved,
        COUNT(CASE WHEN type = 'bug' THEN 1 END) as bugs,
        COUNT(CASE WHEN type = 'feature' THEN 1 END) as feature_requests,
        COUNT(CASE WHEN type = 'support' THEN 1 END) as support_requests
     FROM feedback
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)`,
    [parseInt(period)]
  );

  const recentFeedback = await query(
    `SELECT type, subject, status, created_at
     FROM feedback
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     ORDER BY created_at DESC
     LIMIT 5`,
    [parseInt(period)]
  );

  const statsData = stats[0];

  res.json({
    period: parseInt(period),
    stats: {
      total: parseInt(statsData.total_feedback) || 0,
      new: parseInt(statsData.new_feedback) || 0,
      inProgress: parseInt(statsData.in_progress) || 0,
      resolved: parseInt(statsData.resolved) || 0,
      bugs: parseInt(statsData.bugs) || 0,
      featureRequests: parseInt(statsData.feature_requests) || 0,
      supportRequests: parseInt(statsData.support_requests) || 0
    },
    recentFeedback: recentFeedback.map(item => ({
      type: item.type,
      subject: item.subject,
      status: item.status,
      createdAt: item.created_at
    }))
  });
}));

module.exports = router;