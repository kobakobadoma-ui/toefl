const express = require('express');
const { query } = require('../config/database');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { catchAsync } = require('../middleware/errorHandler');

const router = express.Router();

// User analytics
router.get('/user/dashboard', authenticateToken, catchAsync(async (req, res) => {
  const { period = '30' } = req.query;

  const testPerformance = await query(
    `SELECT DATE(created_at) as date,
            AVG(percentage_score) as avg_score,
            COUNT(*) as tests_count
     FROM test_attempts
     WHERE user_id = ? AND status = 'completed'
       AND created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     GROUP BY DATE(created_at)
     ORDER BY date`,
    [req.user.id, parseInt(period)]
  );

  const skillBreakdown = await query(
    `SELECT s.name as skill_name, s.display_name,
            up.total_questions, up.correct_answers,
            up.average_score, up.best_score
     FROM user_progress up
     JOIN skills s ON up.skill_id = s.id
     WHERE up.user_id = ?`,
    [req.user.id]
  );

  res.json({
    period: parseInt(period),
    testPerformance: testPerformance.map(item => ({
      date: item.date,
      averageScore: Math.round(parseFloat(item.avg_score || 0) * 100) / 100,
      testsCount: parseInt(item.tests_count)
    })),
    skillBreakdown: skillBreakdown.map(skill => ({
      skill: skill.skill_name,
      displayName: skill.display_name,
      totalQuestions: skill.total_questions,
      correctAnswers: skill.correct_answers,
      accuracy: skill.total_questions > 0 ? 
        Math.round((skill.correct_answers / skill.total_questions * 100) * 100) / 100 : 0,
      averageScore: Math.round(parseFloat(skill.average_score || 0) * 100) / 100,
      bestScore: Math.round(parseFloat(skill.best_score || 0) * 100) / 100
    }))
  });
}));

// Admin analytics
router.get('/admin/overview', requireAdmin, catchAsync(async (req, res) => {
  const { period = '30' } = req.query;

  const userGrowth = await query(
    `SELECT DATE(created_at) as date, COUNT(*) as new_users
     FROM users
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
       AND is_deleted = 0
     GROUP BY DATE(created_at)
     ORDER BY date`,
    [parseInt(period)]
  );

  const testActivity = await query(
    `SELECT DATE(created_at) as date,
            COUNT(*) as total_attempts,
            COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed,
            AVG(percentage_score) as avg_score
     FROM test_attempts
     WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     GROUP BY DATE(created_at)
     ORDER BY date`,
    [parseInt(period)]
  );

  const overallStats = await query(
    `SELECT 
        (SELECT COUNT(*) FROM users WHERE is_deleted = 0) as total_users,
        (SELECT COUNT(*) FROM users WHERE subscription_status = 'active' AND is_deleted = 0) as active_subscribers,
        (SELECT COUNT(*) FROM test_attempts WHERE status = 'completed') as total_tests_completed,
        (SELECT AVG(percentage_score) FROM test_attempts WHERE status = 'completed') as overall_avg_score`
  );

  const stats = overallStats[0];

  res.json({
    period: parseInt(period),
    userGrowth: userGrowth.map(item => ({
      date: item.date,
      newUsers: parseInt(item.new_users)
    })),
    testActivity: testActivity.map(item => ({
      date: item.date,
      totalAttempts: parseInt(item.total_attempts),
      completed: parseInt(item.completed),
      averageScore: Math.round(parseFloat(item.avg_score || 0) * 100) / 100
    })),
    overallStats: {
      totalUsers: parseInt(stats.total_users) || 0,
      activeSubscribers: parseInt(stats.active_subscribers) || 0,
      totalTestsCompleted: parseInt(stats.total_tests_completed) || 0,
      overallAverageScore: Math.round(parseFloat(stats.overall_avg_score || 0) * 100) / 100
    }
  });
}));

module.exports = router;