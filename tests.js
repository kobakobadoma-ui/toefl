const express = require('express');
const { query, transaction } = require('../config/database');
const { authenticateToken, requireSubscription, requireAdmin } = require('../middleware/auth');
const { catchAsync, NotFoundError, ValidationError } = require('../middleware/errorHandler');
const { logTestAction } = require('../utils/logger');

const router = express.Router();

// Get available tests
router.get('/', authenticateToken, catchAsync(async (req, res) => {
  const { type, skill, page = 1, limit = 10 } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = ['t.is_active = 1'];
  let params = [];

  if (type) {
    whereConditions.push('t.test_type = ?');
    params.push(type);
  }

  if (skill) {
    whereConditions.push('s.name = ?');
    params.push(skill);
  }

  const whereClause = `WHERE ${whereConditions.join(' AND ')}`;

  const tests = await query(
    `SELECT t.*, s.name as skill_name, s.display_name as skill_display_name,
            COUNT(DISTINCT ta.id) as attempts_count
     FROM tests t
     LEFT JOIN skills s ON t.skill_id = s.id
     LEFT JOIN test_attempts ta ON t.id = ta.test_id AND ta.user_id = ?
     ${whereClause}
     GROUP BY t.id
     ORDER BY t.created_at DESC
     LIMIT ? OFFSET ?`,
    [req.user.id, ...params, parseInt(limit), parseInt(offset)]
  );

  res.json({
    tests: tests.map(test => ({
      id: test.id,
      name: test.name,
      description: test.description,
      type: test.test_type,
      skill: test.skill_name ? {
        name: test.skill_name,
        displayName: test.skill_display_name
      } : null,
      totalQuestions: test.total_questions,
      timeLimit: test.time_limit,
      attemptsCount: parseInt(test.attempts_count) || 0,
      createdAt: test.created_at
    })),
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit)
    }
  });
}));

// Get test by ID
router.get('/:id', authenticateToken, catchAsync(async (req, res) => {
  const testId = req.params.id;

  const tests = await query(
    `SELECT t.*, s.name as skill_name, s.display_name as skill_display_name
     FROM tests t
     LEFT JOIN skills s ON t.skill_id = s.id
     WHERE t.id = ? AND t.is_active = 1`,
    [testId]
  );

  if (tests.length === 0) {
    throw new NotFoundError('Test not found');
  }

  const test = tests[0];

  // Get user's previous attempts
  const attempts = await query(
    `SELECT id, status, total_score, percentage_score, created_at
     FROM test_attempts
     WHERE user_id = ? AND test_id = ?
     ORDER BY created_at DESC
     LIMIT 5`,
    [req.user.id, testId]
  );

  res.json({
    test: {
      id: test.id,
      name: test.name,
      description: test.description,
      type: test.test_type,
      skill: test.skill_name ? {
        name: test.skill_name,
        displayName: test.skill_display_name
      } : null,
      totalQuestions: test.total_questions,
      timeLimit: test.time_limit,
      passingScore: test.passing_score,
      instructions: `This is a ${test.test_type} test with ${test.total_questions} questions. You have ${test.time_limit} minutes to complete it.`
    },
    previousAttempts: attempts.map(attempt => ({
      id: attempt.id,
      status: attempt.status,
      score: attempt.total_score,
      percentage: attempt.percentage_score,
      date: attempt.created_at
    }))
  });
}));

// Start a test
router.post('/:id/start', authenticateToken, requireSubscription, catchAsync(async (req, res) => {
  const testId = req.params.id;

  // Check if test exists
  const tests = await query(
    'SELECT * FROM tests WHERE id = ? AND is_active = 1',
    [testId]
  );

  if (tests.length === 0) {
    throw new NotFoundError('Test not found');
  }

  const test = tests[0];

  // Check if user has an ongoing attempt
  const ongoingAttempts = await query(
    'SELECT id FROM test_attempts WHERE user_id = ? AND test_id = ? AND status = "started"',
    [req.user.id, testId]
  );

  if (ongoingAttempts.length > 0) {
    return res.status(400).json({
      error: 'Test already started',
      message: 'You have an ongoing attempt for this test',
      attemptId: ongoingAttempts[0].id
    });
  }

  // Create new test attempt
  const result = await query(
    `INSERT INTO test_attempts (user_id, test_id, start_time, status)
     VALUES (?, ?, NOW(), 'started')`,
    [req.user.id, testId]
  );

  const attemptId = result.insertId;

  // Get test questions
  const questions = await query(
    `SELECT q.id, q.skill_id, q.difficulty, q.question_text, q.passage_text,
            q.audio_url, q.options, q.time_limit, tq.question_order
     FROM test_questions tq
     JOIN questions q ON tq.question_id = q.id
     WHERE tq.test_id = ? AND q.is_active = 1
     ORDER BY tq.question_order`,
    [testId]
  );

  logTestAction(req.user.id, testId, 'start_test', { attemptId });

  res.json({
    attempt: {
      id: attemptId,
      testId: parseInt(testId),
      startTime: new Date().toISOString(),
      timeLimit: test.time_limit * 60, // Convert to seconds
      totalQuestions: test.total_questions
    },
    questions: questions.map((q, index) => ({
      id: q.id,
      order: q.question_order || index + 1,
      skillId: q.skill_id,
      difficulty: q.difficulty,
      questionText: q.question_text,
      passageText: q.passage_text,
      audioUrl: q.audio_url,
      options: q.options ? JSON.parse(q.options) : null,
      timeLimit: q.time_limit
    }))
  });
}));

// Submit test answers
router.post('/:id/submit', authenticateToken, catchAsync(async (req, res) => {
  const testId = req.params.id;
  const { attemptId, answers } = req.body;

  // Validate attempt belongs to user
  const attempts = await query(
    'SELECT * FROM test_attempts WHERE id = ? AND user_id = ? AND test_id = ? AND status = "started"',
    [attemptId, req.user.id, testId]
  );

  if (attempts.length === 0) {
    throw new NotFoundError('Test attempt not found or already completed');
  }

  const attempt = attempts[0];

  // Process answers and calculate score
  const result = await transaction(async (connection) => {
    let totalScore = 0;
    let maxScore = 0;
    let correctAnswers = 0;
    const detailedResults = {};

    // Get test questions with correct answers
    const testQuestions = await connection.execute(
      `SELECT q.id, q.correct_answer, q.skill_id, tq.points
       FROM test_questions tq
       JOIN questions q ON tq.question_id = q.id
       WHERE tq.test_id = ?`,
      [testId]
    );

    const questionsMap = {};
    testQuestions[0].forEach(q => {
      questionsMap[q.id] = q;
      maxScore += parseFloat(q.points) || 1;
    });

    // Process each answer
    for (const [questionId, userAnswer] of Object.entries(answers)) {
      const question = questionsMap[parseInt(questionId)];
      if (!question) continue;

      const isCorrect = userAnswer.toLowerCase().trim() === question.correct_answer.toLowerCase().trim();
      const points = isCorrect ? (parseFloat(question.points) || 1) : 0;

      totalScore += points;
      if (isCorrect) correctAnswers++;

      // Track by skill
      const skillId = question.skill_id;
      if (!detailedResults[skillId]) {
        detailedResults[skillId] = { correct: 0, total: 0, score: 0 };
      }
      detailedResults[skillId].total++;
      if (isCorrect) {
        detailedResults[skillId].correct++;
        detailedResults[skillId].score += points;
      }
    }

    const percentageScore = maxScore > 0 ? (totalScore / maxScore) * 100 : 0;

    // Update test attempt
    await connection.execute(
      `UPDATE test_attempts 
       SET end_time = NOW(), status = 'completed', total_score = ?, 
           percentage_score = ?, answers = ?
       WHERE id = ?`,
      [totalScore, percentageScore, JSON.stringify(answers), attemptId]
    );

    // Update user progress for each skill
    for (const [skillId, skillResult] of Object.entries(detailedResults)) {
      await connection.execute(
        `UPDATE user_progress 
         SET total_questions = total_questions + ?,
             correct_answers = correct_answers + ?,
             total_time_minutes = total_time_minutes + ?,
             last_practice_date = CURDATE(),
             updated_at = NOW()
         WHERE user_id = ? AND skill_id = ?`,
        [skillResult.total, skillResult.correct, 30, req.user.id, skillId] // Assume 30 min average
      );

      // Update average and best scores
      const progress = await connection.execute(
        'SELECT * FROM user_progress WHERE user_id = ? AND skill_id = ?',
        [req.user.id, skillId]
      );

      if (progress[0].length > 0) {
        const currentProgress = progress[0][0];
        const newAverage = (currentProgress.correct_answers / currentProgress.total_questions) * 100;
        
        await connection.execute(
          `UPDATE user_progress 
           SET average_score = ?, best_score = GREATEST(best_score, ?)
           WHERE user_id = ? AND skill_id = ?`,
          [newAverage, newAverage, req.user.id, skillId]
        );
      }
    }

    return {
      totalScore,
      maxScore,
      percentageScore,
      correctAnswers,
      totalQuestions: Object.keys(answers).length,
      detailedResults
    };
  });

  logTestAction(req.user.id, testId, 'complete_test', { 
    attemptId, 
    score: result.percentageScore,
    correctAnswers: result.correctAnswers
  });

  res.json({
    result: {
      attemptId,
      totalScore: result.totalScore,
      maxScore: result.maxScore,
      percentage: Math.round(result.percentageScore * 100) / 100,
      correctAnswers: result.correctAnswers,
      totalQuestions: result.totalQuestions,
      completedAt: new Date().toISOString()
    },
    recommendations: generateRecommendations(result.detailedResults)
  });
}));

// Get test results
router.get('/attempts/:attemptId', authenticateToken, catchAsync(async (req, res) => {
  const attemptId = req.params.attemptId;

  const attempts = await query(
    `SELECT ta.*, t.name as test_name, t.test_type
     FROM test_attempts ta
     JOIN tests t ON ta.test_id = t.id
     WHERE ta.id = ? AND ta.user_id = ?`,
    [attemptId, req.user.id]
  );

  if (attempts.length === 0) {
    throw new NotFoundError('Test attempt not found');
  }

  const attempt = attempts[0];

  res.json({
    attempt: {
      id: attempt.id,
      testName: attempt.test_name,
      testType: attempt.test_type,
      startTime: attempt.start_time,
      endTime: attempt.end_time,
      status: attempt.status,
      totalScore: attempt.total_score,
      percentageScore: attempt.percentage_score,
      answers: attempt.answers ? JSON.parse(attempt.answers) : null
    }
  });
}));

// Helper function to generate recommendations
function generateRecommendations(detailedResults) {
  const recommendations = [];
  
  for (const [skillId, result] of Object.entries(detailedResults)) {
    const accuracy = result.total > 0 ? (result.correct / result.total) * 100 : 0;
    
    if (accuracy < 70) {
      recommendations.push({
        type: 'skill_improvement',
        skillId: parseInt(skillId),
        message: `Focus on improving this skill area. Your accuracy was ${Math.round(accuracy)}%.`,
        priority: accuracy < 50 ? 'high' : 'medium'
      });
    }
  }
  
  return recommendations;
}

// Admin: Get all test attempts
router.get('/admin/attempts', requireAdmin, catchAsync(async (req, res) => {
  const { page = 1, limit = 20, status, testId } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = [];
  let params = [];

  if (status) {
    whereConditions.push('ta.status = ?');
    params.push(status);
  }

  if (testId) {
    whereConditions.push('ta.test_id = ?');
    params.push(testId);
  }

  const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

  const attempts = await query(
    `SELECT ta.*, t.name as test_name, u.email as user_email,
            CONCAT(u.first_name, ' ', u.last_name) as user_name
     FROM test_attempts ta
     JOIN tests t ON ta.test_id = t.id
     JOIN users u ON ta.user_id = u.id
     ${whereClause}
     ORDER BY ta.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(limit), parseInt(offset)]
  );

  res.json({
    attempts: attempts.map(attempt => ({
      id: attempt.id,
      testName: attempt.test_name,
      userName: attempt.user_name,
      userEmail: attempt.user_email,
      status: attempt.status,
      score: attempt.percentage_score,
      startTime: attempt.start_time,
      endTime: attempt.end_time
    }))
  });
}));

module.exports = router;