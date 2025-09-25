const express = require('express');
const { query } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { catchAsync, NotFoundError } = require('../middleware/errorHandler');

const router = express.Router();

// Get overall progress
router.get('/overview', authenticateToken, catchAsync(async (req, res) => {
  // Get skill progress
  const skillProgress = await query(
    `SELECT s.name as skill_name, s.display_name, s.max_score,
            up.total_questions, up.correct_answers, up.average_score, 
            up.best_score, up.total_time_minutes, up.last_practice_date
     FROM user_progress up
     JOIN skills s ON up.skill_id = s.id
     WHERE up.user_id = ?
     ORDER BY s.id`,
    [req.user.id]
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
    [req.user.id]
  );

  // Calculate overall statistics
  const totalQuestions = skillProgress.reduce((sum, skill) => sum + skill.total_questions, 0);
  const totalCorrect = skillProgress.reduce((sum, skill) => sum + skill.correct_answers, 0);
  const totalTime = skillProgress.reduce((sum, skill) => sum + skill.total_time_minutes, 0);
  const overallAccuracy = totalQuestions > 0 ? (totalCorrect / totalQuestions * 100) : 0;

  res.json({
    overview: {
      totalQuestions,
      totalCorrect,
      overallAccuracy: Math.round(overallAccuracy * 100) / 100,
      totalStudyTime: totalTime,
      testsCompleted: recentTests.length
    },
    skillProgress: skillProgress.map(skill => ({
      skill: skill.skill_name,
      displayName: skill.display_name,
      maxScore: skill.max_score,
      totalQuestions: skill.total_questions,
      correctAnswers: skill.correct_answers,
      accuracy: skill.total_questions > 0 ? 
        Math.round((skill.correct_answers / skill.total_questions * 100) * 100) / 100 : 0,
      averageScore: Math.round(parseFloat(skill.average_score || 0) * 100) / 100,
      bestScore: Math.round(parseFloat(skill.best_score || 0) * 100) / 100,
      studyTime: skill.total_time_minutes,
      lastPractice: skill.last_practice_date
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

// Get detailed skill progress
router.get('/skill/:skillName', authenticateToken, catchAsync(async (req, res) => {
  const { skillName } = req.params;
  const { period = '30' } = req.query; // days

  // Get skill info
  const skills = await query(
    'SELECT id, display_name, max_score FROM skills WHERE name = ?',
    [skillName]
  );

  if (skills.length === 0) {
    throw new NotFoundError('Skill not found');
  }

  const skill = skills[0];

  // Get skill progress
  const progress = await query(
    `SELECT * FROM user_progress 
     WHERE user_id = ? AND skill_id = ?`,
    [req.user.id, skill.id]
  );

  // Get recent test attempts for this skill
  const testAttempts = await query(
    `SELECT ta.percentage_score, ta.created_at, t.name as test_name
     FROM test_attempts ta
     JOIN tests t ON ta.test_id = t.id
     WHERE ta.user_id = ? AND (t.skill_id = ? OR t.test_type = 'full_test')
       AND ta.status = 'completed'
       AND ta.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     ORDER BY ta.created_at DESC`,
    [req.user.id, skill.id, parseInt(period)]
  );

  const skillProgress = progress[0] || {
    total_questions: 0,
    correct_answers: 0,
    average_score: 0,
    best_score: 0,
    total_time_minutes: 0,
    last_practice_date: null
  };

  res.json({
    skill: {
      name: skillName,
      displayName: skill.display_name,
      maxScore: skill.max_score
    },
    progress: {
      totalQuestions: skillProgress.total_questions,
      correctAnswers: skillProgress.correct_answers,
      accuracy: skillProgress.total_questions > 0 ? 
        Math.round((skillProgress.correct_answers / skillProgress.total_questions * 100) * 100) / 100 : 0,
      averageScore: Math.round(parseFloat(skillProgress.average_score || 0) * 100) / 100,
      bestScore: Math.round(parseFloat(skillProgress.best_score || 0) * 100) / 100,
      studyTime: skillProgress.total_time_minutes,
      lastPractice: skillProgress.last_practice_date
    },
    recentAttempts: testAttempts.map(attempt => ({
      testName: attempt.test_name,
      score: Math.round(parseFloat(attempt.percentage_score || 0) * 100) / 100,
      date: attempt.created_at
    })),
    recommendations: generateSkillRecommendations(skillProgress, skill)
  });
}));

// Get progress chart data
router.get('/charts/:skillName', authenticateToken, catchAsync(async (req, res) => {
  const { skillName } = req.params;
  const { period = '30' } = req.query;

  // Get skill ID
  const skills = await query(
    'SELECT id FROM skills WHERE name = ?',
    [skillName]
  );

  if (skills.length === 0) {
    throw new NotFoundError('Skill not found');
  }

  const skillId = skills[0].id;

  // Get test scores over time
  const chartData = await query(
    `SELECT DATE(ta.created_at) as date, 
            AVG(ta.percentage_score) as avg_score,
            COUNT(*) as attempts
     FROM test_attempts ta
     JOIN tests t ON ta.test_id = t.id
     WHERE ta.user_id = ? AND (t.skill_id = ? OR t.test_type = 'full_test')
       AND ta.status = 'completed'
       AND ta.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     GROUP BY DATE(ta.created_at)
     ORDER BY date`,
    [req.user.id, skillId, parseInt(period)]
  );

  res.json({
    chartData: chartData.map(point => ({
      date: point.date,
      score: Math.round(parseFloat(point.avg_score || 0) * 100) / 100,
      attempts: point.attempts
    })),
    period: parseInt(period)
  });
}));

// Get study streaks and statistics
router.get('/stats', authenticateToken, catchAsync(async (req, res) => {
  // Calculate current study streak
  const streakData = await query(
    `SELECT DATE(created_at) as study_date
     FROM test_attempts
     WHERE user_id = ? AND status = 'completed'
     GROUP BY DATE(created_at)
     ORDER BY study_date DESC
     LIMIT 30`,
    [req.user.id]
  );

  let currentStreak = 0;
  let longestStreak = 0;
  let tempStreak = 0;

  if (streakData.length > 0) {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    // Check if studied today or yesterday
    const lastStudyDate = new Date(streakData[0].study_date);
    if (isSameDate(lastStudyDate, today) || isSameDate(lastStudyDate, yesterday)) {
      currentStreak = 1;
      tempStreak = 1;

      // Calculate current streak
      for (let i = 1; i < streakData.length; i++) {
        const currentDate = new Date(streakData[i - 1].study_date);
        const previousDate = new Date(streakData[i].study_date);
        const dayDiff = Math.floor((currentDate - previousDate) / (1000 * 60 * 60 * 24));

        if (dayDiff === 1) {
          currentStreak++;
          tempStreak++;
        } else {
          break;
        }
      }
    }

    // Calculate longest streak
    tempStreak = 1;
    for (let i = 1; i < streakData.length; i++) {
      const currentDate = new Date(streakData[i - 1].study_date);
      const previousDate = new Date(streakData[i].study_date);
      const dayDiff = Math.floor((currentDate - previousDate) / (1000 * 60 * 60 * 24));

      if (dayDiff === 1) {
        tempStreak++;
      } else {
        longestStreak = Math.max(longestStreak, tempStreak);
        tempStreak = 1;
      }
    }
    longestStreak = Math.max(longestStreak, tempStreak);
  }

  // Get this month's activity
  const thisMonth = await query(
    `SELECT COUNT(DISTINCT DATE(created_at)) as active_days,
            COUNT(*) as total_tests,
            AVG(percentage_score) as avg_score
     FROM test_attempts
     WHERE user_id = ? AND status = 'completed'
       AND MONTH(created_at) = MONTH(NOW())
       AND YEAR(created_at) = YEAR(NOW())`,
    [req.user.id]
  );

  const monthStats = thisMonth[0] || {
    active_days: 0,
    total_tests: 0,
    avg_score: 0
  };

  res.json({
    streaks: {
      current: currentStreak,
      longest: longestStreak
    },
    thisMonth: {
      activeDays: parseInt(monthStats.active_days) || 0,
      totalTests: parseInt(monthStats.total_tests) || 0,
      averageScore: Math.round(parseFloat(monthStats.avg_score || 0) * 100) / 100
    },
    studyCalendar: streakData.map(item => item.study_date)
  });
}));

// Get recommendations based on progress
router.get('/recommendations', authenticateToken, catchAsync(async (req, res) => {
  // Get user's weakest skills
  const weakSkills = await query(
    `SELECT s.name, s.display_name, up.average_score, up.total_questions
     FROM user_progress up
     JOIN skills s ON up.skill_id = s.id
     WHERE up.user_id = ? AND up.total_questions > 0
     ORDER BY up.average_score ASC
     LIMIT 2`,
    [req.user.id]
  );

  // Get recent test performance
  const recentPerformance = await query(
    `SELECT AVG(percentage_score) as recent_avg
     FROM test_attempts
     WHERE user_id = ? AND status = 'completed'
       AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`,
    [req.user.id]
  );

  const recommendations = [];

  // Skill-based recommendations
  weakSkills.forEach(skill => {
    if (skill.average_score < 70) {
      recommendations.push({
        type: 'skill_focus',
        title: `Improve ${skill.display_name}`,
        description: `Your ${skill.display_name.toLowerCase()} score is ${Math.round(skill.average_score)}%. Focus on this area for better results.`,
        priority: skill.average_score < 50 ? 'high' : 'medium',
        action: 'practice',
        skillName: skill.name
      });
    }
  });

  // Study frequency recommendation
  const recentAvg = parseFloat(recentPerformance[0]?.recent_avg || 0);
  if (recentAvg > 0 && recentAvg < 75) {
    recommendations.push({
      type: 'study_frequency',
      title: 'Increase Practice Time',
      description: 'Your recent scores suggest you need more practice. Aim for daily practice sessions.',
      priority: 'medium',
      action: 'schedule'
    });
  }

  // General recommendations
  if (recommendations.length === 0) {
    recommendations.push({
      type: 'maintenance',
      title: 'Keep Up the Good Work!',
      description: 'Your progress is excellent. Take a full practice test to challenge yourself.',
      priority: 'low',
      action: 'full_test'
    });
  }

  res.json({ recommendations });
}));

// Helper functions
function generateSkillRecommendations(progress, skill) {
  const recommendations = [];
  const accuracy = progress.total_questions > 0 ? 
    (progress.correct_answers / progress.total_questions * 100) : 0;

  if (accuracy < 60) {
    recommendations.push({
      type: 'focus_needed',
      message: `Your ${skill.display_name} accuracy is ${Math.round(accuracy)}%. Focus on fundamentals.`,
      priority: 'high'
    });
  } else if (accuracy < 80) {
    recommendations.push({
      type: 'improvement_possible',
      message: `Good progress in ${skill.display_name}. Practice more challenging questions.`,
      priority: 'medium'
    });
  }

  if (progress.total_questions < 10) {
    recommendations.push({
      type: 'more_practice',
      message: 'Complete more practice questions to get a better assessment.',
      priority: 'medium'
    });
  }

  return recommendations;
}

function isSameDate(date1, date2) {
  return date1.getDate() === date2.getDate() &&
         date1.getMonth() === date2.getMonth() &&
         date1.getFullYear() === date2.getFullYear();
}

module.exports = router;