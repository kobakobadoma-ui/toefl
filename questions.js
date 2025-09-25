const express = require('express');
const { query } = require('../config/database');
const { authenticateToken, requireSubscription, requireAdmin } = require('../middleware/auth');
const { catchAsync, NotFoundError } = require('../middleware/errorHandler');

const router = express.Router();

// Get practice questions by skill
router.get('/practice/:skill', authenticateToken, requireSubscription, catchAsync(async (req, res) => {
  const { skill } = req.params;
  const { difficulty = 'medium', limit = 10 } = req.query;

  const skills = await query('SELECT id FROM skills WHERE name = ?', [skill]);
  if (skills.length === 0) {
    throw new NotFoundError('Skill not found');
  }

  const skillId = skills[0].id;

  const questions = await query(
    `SELECT q.*, s.display_name as skill_display_name
     FROM questions q
     JOIN skills s ON q.skill_id = s.id
     WHERE q.skill_id = ? AND q.difficulty = ? AND q.is_active = 1
     ORDER BY RAND()
     LIMIT ?`,
    [skillId, difficulty, parseInt(limit)]
  );

  res.json({
    questions: questions.map(q => ({
      id: q.id,
      skill: {
        name: skill,
        displayName: q.skill_display_name
      },
      difficulty: q.difficulty,
      questionText: q.question_text,
      passageText: q.passage_text,
      audioUrl: q.audio_url,
      options: q.options ? JSON.parse(q.options) : null,
      timeLimit: q.time_limit
    })),
    practiceInfo: {
      skill,
      difficulty,
      totalQuestions: questions.length,
      timeLimit: questions.reduce((sum, q) => sum + q.time_limit, 0)
    }
  });
}));

// Submit answer
router.post('/:id/answer', authenticateToken, catchAsync(async (req, res) => {
  const questionId = req.params.id;
  const { answer, timeSpent } = req.body;

  const questions = await query(
    'SELECT * FROM questions WHERE id = ? AND is_active = 1',
    [questionId]
  );

  if (questions.length === 0) {
    throw new NotFoundError('Question not found');
  }

  const question = questions[0];
  const isCorrect = answer.toLowerCase().trim() === question.correct_answer.toLowerCase().trim();

  // Update user progress
  await query(
    `UPDATE user_progress 
     SET total_questions = total_questions + 1,
         correct_answers = correct_answers + ?,
         total_time_minutes = total_time_minutes + ?,
         last_practice_date = CURDATE(),
         updated_at = NOW()
     WHERE user_id = ? AND skill_id = ?`,
    [isCorrect ? 1 : 0, Math.ceil(timeSpent / 60) || 1, req.user.id, question.skill_id]
  );

  // Calculate new average
  const progress = await query(
    'SELECT * FROM user_progress WHERE user_id = ? AND skill_id = ?',
    [req.user.id, question.skill_id]
  );

  if (progress.length > 0) {
    const currentProgress = progress[0];
    const newAverage = (currentProgress.correct_answers / currentProgress.total_questions) * 100;
    
    await query(
      `UPDATE user_progress 
       SET average_score = ?,
           best_score = GREATEST(best_score, ?)
       WHERE user_id = ? AND skill_id = ?`,
      [newAverage, newAverage, req.user.id, question.skill_id]
    );
  }

  res.json({
    result: {
      questionId: parseInt(questionId),
      userAnswer: answer,
      correctAnswer: question.correct_answer,
      isCorrect,
      explanation: question.explanation,
      timeSpent: timeSpent || 0
    },
    progress: {
      skillProgress: isCorrect ? 'improved' : 'needs_work'
    }
  });
}));

// Get explanation
router.get('/:id/explanation', authenticateToken, catchAsync(async (req, res) => {
  const questionId = req.params.id;

  const questions = await query(
    'SELECT explanation, correct_answer FROM questions WHERE id = ? AND is_active = 1',
    [questionId]
  );

  if (questions.length === 0) {
    throw new NotFoundError('Question not found');
  }

  const question = questions[0];

  res.json({
    explanation: {
      questionId: parseInt(questionId),
      correctAnswer: question.correct_answer,
      explanation: question.explanation
    }
  });
}));

module.exports = router;