const express = require('express');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const { query } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { catchAsync, ValidationError, NotFoundError } = require('../middleware/errorHandler');
const { logUserAction } = require('../utils/logger');

const router = express.Router();

// Get user profile
router.get('/profile', authenticateToken, catchAsync(async (req, res) => {
  const users = await query(
    `SELECT u.*, 
            COUNT(DISTINCT ta.id) as tests_taken,
            AVG(ta.percentage_score) as average_score
     FROM users u
     LEFT JOIN test_attempts ta ON u.id = ta.user_id AND ta.status = 'completed'
     WHERE u.id = ?
     GROUP BY u.id`,
    [req.user.id]
  );

  if (users.length === 0) {
    throw new NotFoundError('User not found');
  }

  const user = users[0];

  res.json({
    profile: {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      phone: user.phone,
      isVerified: user.is_verified,
      subscriptionStatus: user.subscription_status,
      lastLogin: user.last_login,
      createdAt: user.created_at,
      stats: {
        testsTaken: parseInt(user.tests_taken) || 0,
        averageScore: parseFloat(user.average_score) || 0
      }
    }
  });
}));

// Update user profile
router.put('/profile', [
  authenticateToken,
  body('firstName').optional().trim().isLength({ min: 2 }),
  body('lastName').optional().trim().isLength({ min: 2 }),
  body('phone').optional().isMobilePhone()
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ValidationError('Profile validation failed', errors.array());
  }

  const { firstName, lastName, phone } = req.body;
  const updates = {};
  const params = [];

  if (firstName) {
    updates.first_name = firstName;
    params.push(firstName);
  }
  if (lastName) {
    updates.last_name = lastName;
    params.push(lastName);
  }
  if (phone !== undefined) {
    updates.phone = phone;
    params.push(phone);
  }

  if (params.length === 0) {
    return res.json({ message: 'No changes to update' });
  }

  const setClause = Object.keys(updates).map(key => `${key} = ?`).join(', ');
  params.push(req.user.id);

  await query(
    `UPDATE users SET ${setClause}, updated_at = NOW() WHERE id = ?`,
    params
  );

  logUserAction(req.user.id, 'update_profile', { updates: Object.keys(updates) });

  res.json({ message: 'Profile updated successfully' });
}));

// Change password
router.put('/password', [
  authenticateToken,
  body('currentPassword').notEmpty().withMessage('Current password required'),
  body('newPassword').isLength({ min: 8 }).withMessage('New password must be at least 8 characters')
], catchAsync(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new ValidationError('Password validation failed', errors.array());
  }

  const { currentPassword, newPassword } = req.body;

  // Get current password hash
  const users = await query(
    'SELECT password_hash FROM users WHERE id = ?',
    [req.user.id]
  );

  if (users.length === 0) {
    throw new NotFoundError('User not found');
  }

  // Verify current password
  const isCurrentValid = await bcrypt.compare(currentPassword, users[0].password_hash);
  if (!isCurrentValid) {
    throw new ValidationError('Current password is incorrect');
  }

  // Hash new password
  const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
  const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);

  // Update password
  await query(
    'UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?',
    [newPasswordHash, req.user.id]
  );

  logUserAction(req.user.id, 'change_password');

  res.json({ message: 'Password changed successfully' });
}));

// Get user progress summary
router.get('/progress-summary', authenticateToken, catchAsync(async (req, res) => {
  const progress = await query(
    `SELECT s.name as skill_name, s.display_name,
            up.total_questions, up.correct_answers, up.average_score, 
            up.best_score, up.total_time_minutes, up.last_practice_date
     FROM user_progress up
     JOIN skills s ON up.skill_id = s.id
     WHERE up.user_id = ?
     ORDER BY s.id`,
    [req.user.id]
  );

  const totalProgress = await query(
    `SELECT 
        SUM(up.total_questions) as total_questions,
        SUM(up.correct_answers) as total_correct,
        AVG(up.average_score) as overall_average,
        MAX(up.best_score) as best_score,
        SUM(up.total_time_minutes) as total_time,
        COUNT(DISTINCT ta.id) as tests_completed
     FROM user_progress up
     LEFT JOIN test_attempts ta ON up.user_id = ta.user_id AND ta.status = 'completed'
     WHERE up.user_id = ?`,
    [req.user.id]
  );

  res.json({
    skillProgress: progress.map(p => ({
      skill: p.skill_name,
      displayName: p.display_name,
      totalQuestions: p.total_questions,
      correctAnswers: p.correct_answers,
      accuracy: p.total_questions > 0 ? (p.correct_answers / p.total_questions * 100) : 0,
      averageScore: parseFloat(p.average_score) || 0,
      bestScore: parseFloat(p.best_score) || 0,
      totalTime: p.total_time_minutes,
      lastPractice: p.last_practice_date
    })),
    overall: {
      totalQuestions: parseInt(totalProgress[0].total_questions) || 0,
      totalCorrect: parseInt(totalProgress[0].total_correct) || 0,
      overallAccuracy: totalProgress[0].total_questions > 0 ? 
        (totalProgress[0].total_correct / totalProgress[0].total_questions * 100) : 0,
      averageScore: parseFloat(totalProgress[0].overall_average) || 0,
      bestScore: parseFloat(totalProgress[0].best_score) || 0,
      totalTime: parseInt(totalProgress[0].total_time) || 0,
      testsCompleted: parseInt(totalProgress[0].tests_completed) || 0
    }
  });
}));

// Get recent activity
router.get('/activity', authenticateToken, catchAsync(async (req, res) => {
  const limit = parseInt(req.query.limit) || 10;

  const activities = await query(
    `SELECT 
        'test' as type,
        ta.id,
        t.name as title,
        ta.percentage_score as score,
        ta.created_at,
        'completed' as status
     FROM test_attempts ta
     JOIN tests t ON ta.test_id = t.id
     WHERE ta.user_id = ? AND ta.status = 'completed'
     ORDER BY ta.created_at DESC
     LIMIT ?`,
    [req.user.id, limit]
  );

  res.json({
    activities: activities.map(a => ({
      type: a.type,
      id: a.id,
      title: a.title,
      score: parseFloat(a.score) || 0,
      date: a.created_at,
      status: a.status
    }))
  });
}));

// Delete account
router.delete('/account', authenticateToken, catchAsync(async (req, res) => {
  // Soft delete - mark as deleted instead of actually deleting
  await query(
    'UPDATE users SET is_deleted = 1, updated_at = NOW() WHERE id = ?',
    [req.user.id]
  );

  logUserAction(req.user.id, 'delete_account');

  res.json({ message: 'Account deleted successfully' });
}));

module.exports = router;