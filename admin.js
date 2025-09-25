const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { query, transaction } = require('../config/database');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { catchAsync, NotFoundError, ValidationError } = require('../middleware/errorHandler');
const { body, validationResult } = require('express-validator');

const router = express.Router();

// Multer configuration for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadPath = file.fieldname === 'audio' ? 'uploads/audio' : 'uploads/images';
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB
  },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'audio') {
      if (file.mimetype.startsWith('audio/')) {
        cb(null, true);
      } else {
        cb(new Error('Only audio files are allowed for audio uploads'));
      }
    } else if (file.fieldname === 'image') {
      if (file.mimetype.startsWith('image/')) {
        cb(null, true);
      } else {
        cb(new Error('Only image files are allowed for image uploads'));
      }
    } else {
      cb(new Error('Invalid field name'));
    }
  }
});

// Admin dashboard statistics
router.get('/dashboard', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  // Get user statistics
  const userStats = await query(
    `SELECT 
        COUNT(*) as total_users,
        COUNT(CASE WHEN subscription_status = 'active' THEN 1 END) as active_subscribers,
        COUNT(CASE WHEN subscription_status = 'trial' THEN 1 END) as trial_users,
        COUNT(CASE WHEN DATE(created_at) = CURDATE() THEN 1 END) as new_today
     FROM users WHERE is_deleted = 0`
  );

  // Get test statistics
  const testStats = await query(
    `SELECT 
        COUNT(DISTINCT ta.user_id) as active_test_takers,
        COUNT(ta.id) as total_attempts,
        AVG(ta.percentage_score) as average_score,
        COUNT(CASE WHEN DATE(ta.created_at) = CURDATE() THEN 1 END) as tests_today
     FROM test_attempts ta 
     WHERE ta.status = 'completed'`
  );

  // Get content statistics
  const contentStats = await query(
    `SELECT 
        (SELECT COUNT(*) FROM lessons WHERE is_published = 1) as published_lessons,
        (SELECT COUNT(*) FROM questions WHERE is_active = 1) as active_questions,
        (SELECT COUNT(*) FROM tests WHERE is_active = 1) as active_tests`
  );

  // Recent user registrations
  const recentUsers = await query(
    `SELECT id, email, first_name, last_name, created_at
     FROM users 
     WHERE is_deleted = 0
     ORDER BY created_at DESC 
     LIMIT 5`
  );

  res.json({
    stats: {
      users: {
        total: parseInt(userStats[0].total_users) || 0,
        active: parseInt(userStats[0].active_subscribers) || 0,
        trial: parseInt(userStats[0].trial_users) || 0,
        newToday: parseInt(userStats[0].new_today) || 0
      },
      tests: {
        activeTakers: parseInt(testStats[0].active_test_takers) || 0,
        totalAttempts: parseInt(testStats[0].total_attempts) || 0,
        averageScore: Math.round(parseFloat(testStats[0].average_score || 0) * 100) / 100,
        testsToday: parseInt(testStats[0].tests_today) || 0
      },
      content: {
        lessons: parseInt(contentStats[0].published_lessons) || 0,
        questions: parseInt(contentStats[0].active_questions) || 0,
        tests: parseInt(contentStats[0].active_tests) || 0
      }
    },
    recentUsers: recentUsers.map(user => ({
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      createdAt: user.created_at
    }))
  });
}));

// Get all users with pagination
router.get('/users', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  const { page = 1, limit = 20, search, status } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = ['is_deleted = 0'];
  let params = [];

  if (search) {
    whereConditions.push('(email LIKE ? OR first_name LIKE ? OR last_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  if (status) {
    whereConditions.push('subscription_status = ?');
    params.push(status);
  }

  const whereClause = `WHERE ${whereConditions.join(' AND ')}`;

  const users = await query(
    `SELECT u.*, 
            COUNT(DISTINCT ta.id) as test_attempts,
            MAX(ta.created_at) as last_test_date
     FROM users u
     LEFT JOIN test_attempts ta ON u.id = ta.user_id
     ${whereClause}
     GROUP BY u.id
     ORDER BY u.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(limit), parseInt(offset)]
  );

  const totalResult = await query(
    `SELECT COUNT(*) as total FROM users ${whereClause}`,
    params
  );

  res.json({
    users: users.map(user => ({
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      subscriptionStatus: user.subscription_status,
      isVerified: user.is_verified,
      testAttempts: parseInt(user.test_attempts) || 0,
      lastTestDate: user.last_test_date,
      lastLogin: user.last_login,
      createdAt: user.created_at
    })),
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: parseInt(totalResult[0].total),
      pages: Math.ceil(totalResult[0].total / limit)
    }
  });
}));

// Get user details
router.get('/users/:id', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  const userId = req.params.id;

  const users = await query(
    `SELECT u.*, 
            COUNT(DISTINCT ta.id) as test_attempts,
            AVG(ta.percentage_score) as average_score,
            MAX(ta.created_at) as last_test_date
     FROM users u
     LEFT JOIN test_attempts ta ON u.id = ta.user_id
     WHERE u.id = ?
     GROUP BY u.id`,
    [userId]
  );

  if (users.length === 0) {
    throw new NotFoundError('User not found');
  }

  const user = users[0];

  // Get user's progress
  const progress = await query(
    `SELECT s.name as skill_name, s.display_name,
            up.total_questions, up.correct_answers, up.average_score
     FROM user_progress up
     JOIN skills s ON up.skill_id = s.id
     WHERE up.user_id = ?`,
    [userId]
  );

  // Get recent test attempts
  const recentTests = await query(
    `SELECT ta.id, ta.percentage_score, ta.created_at,
            t.name as test_name, t.test_type
     FROM test_attempts ta
     JOIN tests t ON ta.test_id = t.id
     WHERE ta.user_id = ? AND ta.status = 'completed'
     ORDER BY ta.created_at DESC
     LIMIT 5`,
    [userId]
  );

  res.json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      phone: user.phone,
      subscriptionStatus: user.subscription_status,
      isVerified: user.is_verified,
      lastLogin: user.last_login,
      createdAt: user.created_at,
      stats: {
        testAttempts: parseInt(user.test_attempts) || 0,
        averageScore: Math.round(parseFloat(user.average_score || 0) * 100) / 100,
        lastTestDate: user.last_test_date
      }
    },
    progress: progress.map(p => ({
      skill: p.skill_name,
      displayName: p.display_name,
      totalQuestions: p.total_questions,
      correctAnswers: p.correct_answers,
      accuracy: p.total_questions > 0 ? 
        Math.round((p.correct_answers / p.total_questions * 100) * 100) / 100 : 0,
      averageScore: Math.round(parseFloat(p.average_score || 0) * 100) / 100
    })),
    recentTests: recentTests.map(test => ({
      id: test.id,
      name: test.test_name,
      type: test.test_type,
      score: Math.round(parseFloat(test.percentage_score || 0) * 100) / 100,
      date: test.created_at
    }))
  });
}));

// Create new lesson
router.post('/lessons', [
  authenticateToken,
  requireAdmin,
  body('title').trim().isLength({ min: 5 }).withMessage('Title must be at least 5 characters'),
  body('description').optional().trim(),
  body('content').optional().trim(),
  body('skillId').isInt().withMessage('Valid skill ID required'),
  body('difficulty').isIn(['beginner', 'intermediate', 'advanced']).withMessage('Valid difficulty required'),
  body('duration').optional().isInt({ min: 1 }).withMessage('Duration must be positive integer')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ValidationError('Lesson validation failed', errors.array());
  }

  const {
    title,
    description,
    content,
    skillId,
    difficulty = 'beginner',
    duration = 30,
    videoUrl,
    audioUrl,
    isFree = false,
    isPublished = false
  } = req.body;

  const result = await query(
    `INSERT INTO lessons (title, description, content, skill_id, difficulty, 
                         duration_minutes, video_url, audio_url, is_free, is_published)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [title, description, content, skillId, difficulty, duration, 
     videoUrl, audioUrl, isFree, isPublished]
  );

  res.status(201).json({
    message: 'Lesson created successfully',
    lesson: {
      id: result.insertId,
      title,
      difficulty,
      isPublished
    }
  });
}));

// Upload audio file
router.post('/upload/audio', authenticateToken, requireAdmin, upload.single('audio'), catchAsync(async (req, res) => {
  if (!req.file) {
    throw new ValidationError('No audio file provided');
  }

  const audioUrl = `/uploads/audio/${req.file.filename}`;

  res.json({
    message: 'Audio uploaded successfully',
    audioUrl
  });
}));

// Upload image file
router.post('/upload/image', authenticateToken, requireAdmin, upload.single('image'), catchAsync(async (req, res) => {
  if (!req.file) {
    throw new ValidationError('No image file provided');
  }

  const imageUrl = `/uploads/images/${req.file.filename}`;

  res.json({
    message: 'Image uploaded successfully',
    imageUrl
  });
}));

// Create new question
router.post('/questions', [
  authenticateToken,
  requireAdmin,
  body('skillId').isInt().withMessage('Valid skill ID required'),
  body('difficulty').isIn(['easy', 'medium', 'hard']).withMessage('Valid difficulty required'),
  body('questionText').trim().isLength({ min: 10 }).withMessage('Question text must be at least 10 characters'),
  body('correctAnswer').trim().notEmpty().withMessage('Correct answer required'),
  body('timeLimit').optional().isInt({ min: 1 }).withMessage('Time limit must be positive')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ValidationError('Question validation failed', errors.array());
  }

  const {
    skillId,
    difficulty,
    questionText,
    passageText,
    audioUrl,
    options,
    correctAnswer,
    explanation,
    timeLimit = 60
  } = req.body;

  const result = await query(
    `INSERT INTO questions (skill_id, difficulty, question_text, passage_text,
                          audio_url, options, correct_answer, explanation, time_limit)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [skillId, difficulty, questionText, passageText, audioUrl,
     options ? JSON.stringify(options) : null, correctAnswer, explanation, timeLimit]
  );

  res.status(201).json({
    message: 'Question created successfully',
    question: {
      id: result.insertId,
      skillId,
      difficulty,
      questionText: questionText.substring(0, 50) + '...'
    }
  });
}));

// Create new test
router.post('/tests', [
  authenticateToken,
  requireAdmin,
  body('name').trim().isLength({ min: 5 }).withMessage('Test name must be at least 5 characters'),
  body('testType').isIn(['diagnostic', 'practice', 'full_test', 'skill_test']).withMessage('Valid test type required'),
  body('totalQuestions').isInt({ min: 1 }).withMessage('Must have at least 1 question'),
  body('timeLimit').isInt({ min: 1 }).withMessage('Time limit must be positive'),
  body('questionIds').isArray({ min: 1 }).withMessage('Must include question IDs')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ValidationError('Test validation failed', errors.array());
  }

  const {
    name,
    description,
    testType,
    skillId,
    totalQuestions,
    timeLimit,
    questionIds,
    passingScore
  } = req.body;

  const result = await transaction(async (connection) => {
    // Create test
    const testResult = await connection.execute(
      `INSERT INTO tests (name, description, test_type, skill_id, total_questions, 
                         time_limit, passing_score)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name, description, testType, skillId || null, totalQuestions, timeLimit, passingScore || null]
    );

    const testId = testResult[0].insertId;

    // Add questions to test
    for (let i = 0; i < questionIds.length; i++) {
      await connection.execute(
        'INSERT INTO test_questions (test_id, question_id, question_order) VALUES (?, ?, ?)',
        [testId, questionIds[i], i + 1]
      );
    }

    return { testId, name };
  });

  res.status(201).json({
    message: 'Test created successfully',
    test: {
      id: result.testId,
      name: result.name,
      type: testType,
      totalQuestions
    }
  });
}));

// Get system analytics
router.get('/analytics', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  const { period = '30' } = req.query; // days

  // User registration trends
  const registrationTrends = await query(
    `SELECT DATE(created_at) as date, COUNT(*) as count
     FROM users
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
       AND is_deleted = 0
     GROUP BY DATE(created_at)
     ORDER BY date`,
    [parseInt(period)]
  );

  // Test completion trends
  const testTrends = await query(
    `SELECT DATE(created_at) as date, 
            COUNT(*) as total_tests,
            AVG(percentage_score) as avg_score
     FROM test_attempts
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
       AND status = 'completed'
     GROUP BY DATE(created_at)
     ORDER BY date`,
    [parseInt(period)]
  );

  // Skill performance analysis
  const skillPerformance = await query(
    `SELECT s.name as skill_name, s.display_name,
            COUNT(ta.id) as attempts,
            AVG(ta.percentage_score) as avg_score
     FROM skills s
     LEFT JOIN tests t ON s.id = t.skill_id
     LEFT JOIN test_attempts ta ON t.id = ta.test_id AND ta.status = 'completed'
     WHERE ta.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY) OR ta.created_at IS NULL
     GROUP BY s.id
     ORDER BY avg_score DESC`,
    [parseInt(period)]
  );

  // Top performing users
  const topUsers = await query(
    `SELECT u.email, CONCAT(u.first_name, ' ', u.last_name) as name,
            AVG(ta.percentage_score) as avg_score,
            COUNT(ta.id) as test_count
     FROM users u
     JOIN test_attempts ta ON u.id = ta.user_id
     WHERE ta.status = 'completed'
       AND ta.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     GROUP BY u.id
     HAVING test_count >= 3
     ORDER BY avg_score DESC
     LIMIT 10`,
    [parseInt(period)]
  );

  res.json({
    period: parseInt(period),
    registrationTrends: registrationTrends.map(item => ({
      date: item.date,
      registrations: parseInt(item.count)
    })),
    testTrends: testTrends.map(item => ({
      date: item.date,
      totalTests: parseInt(item.total_tests),
      averageScore: Math.round(parseFloat(item.avg_score || 0) * 100) / 100
    })),
    skillPerformance: skillPerformance.map(skill => ({
      skill: skill.skill_name,
      displayName: skill.display_name,
      attempts: parseInt(skill.attempts) || 0,
      averageScore: Math.round(parseFloat(skill.avg_score || 0) * 100) / 100
    })),
    topUsers: topUsers.map(user => ({
      name: user.name,
      email: user.email,
      averageScore: Math.round(parseFloat(user.avg_score) * 100) / 100,
      testCount: parseInt(user.test_count)
    }))
  });
}));

// Update user subscription status
router.put('/users/:id/subscription', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  const userId = req.params.id;
  const { status, endDate } = req.body;

  if (!['trial', 'active', 'expired'].includes(status)) {
    throw new ValidationError('Invalid subscription status');
  }

  await query(
    `UPDATE users 
     SET subscription_status = ?, subscription_end = ?
     WHERE id = ?`,
    [status, endDate || null, userId]
  );

  res.json({
    message: 'User subscription updated successfully',
    userId: parseInt(userId),
    status,
    endDate
  });
}));

// Delete/deactivate content
router.delete('/lessons/:id', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  const lessonId = req.params.id;

  await query(
    'UPDATE lessons SET is_published = 0 WHERE id = ?',
    [lessonId]
  );

  res.json({ message: 'Lesson deactivated successfully' });
}));

router.delete('/questions/:id', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  const questionId = req.params.id;

  await query(
    'UPDATE questions SET is_active = 0 WHERE id = ?',
    [questionId]
  );

  res.json({ message: 'Question deactivated successfully' });
}));

router.delete('/tests/:id', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  const testId = req.params.id;

  await query(
    'UPDATE tests SET is_active = 0 WHERE id = ?',
    [testId]
  );

  res.json({ message: 'Test deactivated successfully' });
}));

// Get content statistics
router.get('/content/stats', authenticateToken, requireAdmin, catchAsync(async (req, res) => {
  const lessonStats = await query(
    `SELECT 
        COUNT(*) as total_lessons,
        COUNT(CASE WHEN is_published = 1 THEN 1 END) as published_lessons,
        COUNT(CASE WHEN is_free = 1 THEN 1 END) as free_lessons
     FROM lessons`
  );

  const questionStats = await query(
    `SELECT 
        COUNT(*) as total_questions,
        COUNT(CASE WHEN is_active = 1 THEN 1 END) as active_questions,
        COUNT(CASE WHEN difficulty = 'easy' THEN 1 END) as easy_questions,
        COUNT(CASE WHEN difficulty = 'medium' THEN 1 END) as medium_questions,
        COUNT(CASE WHEN difficulty = 'hard' THEN 1 END) as hard_questions
     FROM questions`
  );

  const testStats = await query(
    `SELECT 
        COUNT(*) as total_tests,
        COUNT(CASE WHEN is_active = 1 THEN 1 END) as active_tests,
        COUNT(CASE WHEN test_type = 'diagnostic' THEN 1 END) as diagnostic_tests,
        COUNT(CASE WHEN test_type = 'practice' THEN 1 END) as practice_tests,
        COUNT(CASE WHEN test_type = 'full_test' THEN 1 END) as full_tests
     FROM tests`
  );

  res.json({
    lessons: {
      total: parseInt(lessonStats[0].total_lessons) || 0,
      published: parseInt(lessonStats[0].published_lessons) || 0,
      free: parseInt(lessonStats[0].free_lessons) || 0
    },
    questions: {
      total: parseInt(questionStats[0].total_questions) || 0,
      active: parseInt(questionStats[0].active_questions) || 0,
      easy: parseInt(questionStats[0].easy_questions) || 0,
      medium: parseInt(questionStats[0].medium_questions) || 0,
      hard: parseInt(questionStats[0].hard_questions) || 0
    },
    tests: {
      total: parseInt(testStats[0].total_tests) || 0,
      active: parseInt(testStats[0].active_tests) || 0,
      diagnostic: parseInt(testStats[0].diagnostic_tests) || 0,
      practice: parseInt(testStats[0].practice_tests) || 0,
      fullTests: parseInt(testStats[0].full_tests) || 0
    }
  });
}));

module.exports = router;