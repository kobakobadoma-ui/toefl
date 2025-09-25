const express = require('express');
const { query } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { catchAsync, NotFoundError } = require('../middleware/errorHandler');

const router = express.Router();

// Get current subscription
router.get('/current', authenticateToken, catchAsync(async (req, res) => {
  const user = await query(
    `SELECT u.subscription_status, u.subscription_end, u.trial_start, u.trial_end,
            s.id as subscription_id, s.plan_name, s.amount, s.start_date, s.end_date
     FROM users u
     LEFT JOIN subscriptions s ON u.id = s.user_id AND s.status = 'active'
     WHERE u.id = ?`,
    [req.user.id]
  );

  if (user.length === 0) {
    throw new NotFoundError('User not found');
  }

  const userData = user[0];
  const now = new Date();

  let subscriptionInfo = {
    status: userData.subscription_status,
    type: null,
    startDate: null,
    endDate: null,
    daysRemaining: 0,
    planName: null,
    amount: null,
    isActive: false
  };

  if (userData.subscription_status === 'trial') {
    const trialEnd = new Date(userData.trial_end);
    subscriptionInfo = {
      ...subscriptionInfo,
      type: 'trial',
      startDate: userData.trial_start,
      endDate: userData.trial_end,
      daysRemaining: trialEnd > now ? Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24)) : 0,
      isActive: trialEnd > now
    };
  } else if (userData.subscription_status === 'active' && userData.subscription_id) {
    const subEnd = new Date(userData.end_date);
    subscriptionInfo = {
      ...subscriptionInfo,
      type: 'paid',
      startDate: userData.start_date,
      endDate: userData.end_date,
      daysRemaining: subEnd > now ? Math.ceil((subEnd - now) / (1000 * 60 * 60 * 24)) : 0,
      planName: userData.plan_name,
      amount: parseFloat(userData.amount),
      isActive: subEnd > now
    };
  }

  res.json({
    subscription: subscriptionInfo,
    features: getFeaturesByStatus(userData.subscription_status, subscriptionInfo.isActive)
  });
}));

// Get subscription usage stats
router.get('/usage', authenticateToken, catchAsync(async (req, res) => {
  const { period = 'month' } = req.query;
  
  let dateFilter;
  switch (period) {
    case 'week':
      dateFilter = 'DATE_SUB(NOW(), INTERVAL 7 DAY)';
      break;
    case 'month':
      dateFilter = 'DATE_SUB(NOW(), INTERVAL 30 DAY)';
      break;
    case 'all':
      dateFilter = '1970-01-01';
      break;
    default:
      dateFilter = 'DATE_SUB(NOW(), INTERVAL 30 DAY)';
  }

  const usage = await query(
    `SELECT 
        COUNT(DISTINCT ta.id) as tests_taken,
        SUM(CASE WHEN ta.status = 'completed' THEN 1 ELSE 0 END) as tests_completed,
        AVG(CASE WHEN ta.status = 'completed' THEN ta.percentage_score END) as avg_score,
        SUM(CASE WHEN DATE(ta.created_at) = CURDATE() THEN 1 ELSE 0 END) as tests_today,
        COUNT(DISTINCT DATE(ta.created_at)) as active_days
     FROM test_attempts ta
     WHERE ta.user_id = ? AND ta.created_at >= ${dateFilter}`,
    [req.user.id]
  );

  const practiceStats = await query(
    `SELECT SUM(up.total_questions) as total_questions,
            SUM(up.correct_answers) as correct_answers,
            SUM(up.total_time_minutes) as total_time
     FROM user_progress up
     WHERE up.user_id = ?`,
    [req.user.id]
  );

  const usageData = usage[0];
  const practiceData = practiceStats[0];

  res.json({
    period,
    usage: {
      testsAttempted: parseInt(usageData.tests_taken) || 0,
      testsCompleted: parseInt(usageData.tests_completed) || 0,
      averageScore: Math.round(parseFloat(usageData.avg_score || 0) * 100) / 100,
      testsToday: parseInt(usageData.tests_today) || 0,
      activeDays: parseInt(usageData.active_days) || 0,
      practiceQuestions: parseInt(practiceData.total_questions) || 0,
      correctAnswers: parseInt(practiceData.correct_answers) || 0,
      studyTime: parseInt(practiceData.total_time) || 0
    }
  });
}));

// Check feature access
router.get('/features/:feature', authenticateToken, catchAsync(async (req, res) => {
  const { feature } = req.params;
  
  const user = await query(
    'SELECT subscription_status, subscription_end, trial_end FROM users WHERE id = ?',
    [req.user.id]
  );

  if (user.length === 0) {
    throw new NotFoundError('User not found');
  }

  const userData = user[0];
  const now = new Date();
  
  let hasAccess = false;
  let reason = null;

  if (userData.subscription_status === 'trial') {
    const trialEnd = new Date(userData.trial_end);
    hasAccess = trialEnd > now;
    if (!hasAccess) {
      reason = 'Trial period has expired';
    }
  } else if (userData.subscription_status === 'active') {
    if (userData.subscription_end) {
      const subEnd = new Date(userData.subscription_end);
      hasAccess = subEnd > now;
      if (!hasAccess) {
        reason = 'Subscription has expired';
      }
    } else {
      hasAccess = true;
    }
  } else {
    hasAccess = false;
    reason = 'No active subscription';
  }

  const featureAccess = checkFeatureAccess(feature, userData.subscription_status, hasAccess);

  res.json({
    feature,
    hasAccess: featureAccess.hasAccess,
    reason: featureAccess.reason || reason,
    subscriptionStatus: userData.subscription_status,
    upgradeRequired: !featureAccess.hasAccess && userData.subscription_status !== 'active'
  });
}));

// Helper functions
function getFeaturesByStatus(status, isActive) {
  const baseFeatures = {
    practiceQuestions: false,
    videoLessons: false,
    progressTracking: false,
    fullTests: false,
    tutorSupport: false,
    scorePredictor: false,
    advancedAnalytics: false
  };

  if ((status === 'trial' || status === 'active') && isActive) {
    return {
      ...baseFeatures,
      practiceQuestions: true,
      videoLessons: true,
      progressTracking: true,
      fullTests: true,
      tutorSupport: status === 'active',
      scorePredictor: status === 'active',
      advancedAnalytics: status === 'active'
    };
  }

  return baseFeatures;
}

function checkFeatureAccess(feature, status, hasActiveSubscription) {
  const featureMap = {
    'practice-questions': { trial: true, active: true },
    'video-lessons': { trial: true, active: true },
    'full-tests': { trial: true, active: true },
    'progress-tracking': { trial: true, active: true },
    'tutor-support': { trial: false, active: true },
    'score-predictor': { trial: false, active: true },
    'advanced-analytics': { trial: false, active: true }
  };

  const featureConfig = featureMap[feature];
  
  if (!featureConfig) {
    return { hasAccess: false, reason: 'Unknown feature' };
  }

  if (!hasActiveSubscription) {
    return { hasAccess: false, reason: 'No active subscription' };
  }

  const hasAccess = featureConfig[status] || false;
  
  return {
    hasAccess,
    reason: !hasAccess ? `Feature requires ${status === 'trial' ? 'paid subscription' : 'active subscription'}` : null
  };
}

module.exports = router;