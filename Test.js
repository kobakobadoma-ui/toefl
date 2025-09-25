const { query, transaction } = require('../config/database');

class Test {
  constructor(data) {
    this.id = data.id;
    this.name = data.name;
    this.description = data.description;
    this.testType = data.test_type;
    this.skillId = data.skill_id;
    this.totalQuestions = data.total_questions;
    this.timeLimit = data.time_limit;
    this.passingScore = data.passing_score;
    this.isActive = data.is_active;
    this.createdAt = data.created_at;
  }

  // Find test by ID
  static async findById(id) {
    const tests = await query('SELECT * FROM tests WHERE id = ? AND is_active = 1', [id]);
    return tests.length > 0 ? new Test(tests[0]) : null;
  }

  // Get all active tests
  static async findAll(filters = {}) {
    let whereClause = 'WHERE is_active = 1';
    const params = [];

    if (filters.type) {
      whereClause += ' AND test_type = ?';
      params.push(filters.type);
    }

    if (filters.skillId) {
      whereClause += ' AND skill_id = ?';
      params.push(filters.skillId);
    }

    const tests = await query(
      `SELECT t.*, s.name as skill_name, s.display_name as skill_display_name
       FROM tests t
       LEFT JOIN skills s ON t.skill_id = s.id
       ${whereClause}
       ORDER BY t.created_at DESC`,
      params
    );

    return tests.map(test => new Test(test));
  }

  // Create new test
  static async create(testData) {
    const { name, description, testType, skillId, totalQuestions, timeLimit, questionIds, passingScore } = testData;

    return await transaction(async (connection) => {
      // Create test
      const testResult = await connection.execute(
        `INSERT INTO tests (name, description, test_type, skill_id, total_questions, time_limit, passing_score)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [name, description, testType, skillId || null, totalQuestions, timeLimit, passingScore || null]
      );

      const testId = testResult[0].insertId;

      // Add questions to test
      if (questionIds && questionIds.length > 0) {
        for (let i = 0; i < questionIds.length; i++) {
          await connection.execute(
            'INSERT INTO test_questions (test_id, question_id, question_order) VALUES (?, ?, ?)',
            [testId, questionIds[i], i + 1]
          );
        }
      }

      return await Test.findById(testId);
    });
  }

  // Get test questions
  async getQuestions() {
    const questions = await query(
      `SELECT q.*, tq.question_order, tq.points
       FROM test_questions tq
       JOIN questions q ON tq.question_id = q.id
       WHERE tq.test_id = ? AND q.is_active = 1
       ORDER BY tq.question_order`,
      [this.id]
    );

    return questions.map(q => ({
      id: q.id,
      order: q.question_order,
      skillId: q.skill_id,
      difficulty: q.difficulty,
      questionText: q.question_text,
      passageText: q.passage_text,
      audioUrl: q.audio_url,
      options: q.options ? JSON.parse(q.options) : null,
      timeLimit: q.time_limit,
      points: parseFloat(q.points) || 1.0
    }));
  }

  // Get test questions for practice (without correct answers)
  async getPracticeQuestions() {
    const questions = await this.getQuestions();
    
    // Remove correct answers for practice mode
    return questions.map(q => {
      const { correctAnswer, explanation, ...practiceQuestion } = q;
      return practiceQuestion;
    });
  }

  // Start test attempt for user
  async startAttempt(userId) {
    const result = await query(
      'INSERT INTO test_attempts (user_id, test_id, start_time, status) VALUES (?, ?, NOW(), "started")',
      [userId, this.id]
    );

    return result.insertId;
  }

  // Get user's attempts for this test
  async getUserAttempts(userId, limit = 5) {
    const attempts = await query(
      `SELECT id, status, total_score, percentage_score, start_time, end_time, created_at
       FROM test_attempts
       WHERE user_id = ? AND test_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [userId, this.id, limit]
    );

    return attempts.map(attempt => ({
      id: attempt.id,
      status: attempt.status,
      totalScore: parseFloat(attempt.total_score) || 0,
      percentageScore: parseFloat(attempt.percentage_score) || 0,
      startTime: attempt.start_time,
      endTime: attempt.end_time,
      createdAt: attempt.created_at
    }));
  }

  // Get test statistics
  async getStats() {
    const stats = await query(
      `SELECT 
          COUNT(DISTINCT ta.user_id) as total_users,
          COUNT(ta.id) as total_attempts,
          COUNT(CASE WHEN ta.status = 'completed' THEN 1 END) as completed_attempts,
          AVG(CASE WHEN ta.status = 'completed' THEN ta.percentage_score END) as avg_score,
          MAX(CASE WHEN ta.status = 'completed' THEN ta.percentage_score END) as best_score,
          MIN(CASE WHEN ta.status = 'completed' THEN ta.percentage_score END) as worst_score
       FROM test_attempts ta
       WHERE ta.test_id = ?`,
      [this.id]
    );

    const result = stats[0];
    
    return {
      totalUsers: parseInt(result.total_users) || 0,
      totalAttempts: parseInt(result.total_attempts) || 0,
      completedAttempts: parseInt(result.completed_attempts) || 0,
      averageScore: parseFloat(result.avg_score) || 0,
      bestScore: parseFloat(result.best_score) || 0,
      worstScore: parseFloat(result.worst_score) || 0,
      completionRate: result.total_attempts > 0 ? 
        (result.completed_attempts / result.total_attempts * 100) : 0
    };
  }

  // Update test
  async update(updates) {
    const allowedFields = ['name', 'description', 'test_type', 'skill_id', 'total_questions', 'time_limit', 'passing_score'];
    const updateFields = [];
    const values = [];

    Object.keys(updates).forEach(key => {
      if (allowedFields.includes(key)) {
        updateFields.push(`${key} = ?`);
        values.push(updates[key]);
      }
    });

    if (updateFields.length === 0) return this;

    values.push(this.id);
    
    await query(
      `UPDATE tests SET ${updateFields.join(', ')} WHERE id = ?`,
      values
    );

    return await Test.findById(this.id);
  }

  // Deactivate test
  async deactivate() {
    await query('UPDATE tests SET is_active = 0 WHERE id = ?', [this.id]);
    return true;
  }

  // Check if user can take this test
  canUserTakeTest(userSubscription) {
    // Free users can only take diagnostic tests
    if (userSubscription.status !== 'active' && userSubscription.status !== 'trial') {
      return this.testType === 'diagnostic';
    }
    
    // Trial and active users can take all tests
    return true;
  }

  // Calculate score for given answers
  async calculateScore(answers) {
    const questions = await query(
      `SELECT q.id, q.correct_answer, tq.points
       FROM test_questions tq
       JOIN questions q ON tq.question_id = q.id
       WHERE tq.test_id = ?`,
      [this.id]
    );

    let totalScore = 0;
    let maxScore = 0;
    let correctCount = 0;
    const detailedResults = {};

    questions.forEach(question => {
      const points = parseFloat(question.points) || 1.0;
      maxScore += points;

      const userAnswer = answers[question.id];
      if (userAnswer) {
        const isCorrect = userAnswer.toLowerCase().trim() === 
          question.correct_answer.toLowerCase().trim();
        
        if (isCorrect) {
          totalScore += points;
          correctCount++;
        }
      }
    });

    const percentageScore = maxScore > 0 ? (totalScore / maxScore) * 100 : 0;

    return {
      totalScore,
      maxScore,
      percentageScore,
      correctCount,
      totalQuestions: questions.length,
      passed: this.passingScore ? percentageScore >= this.passingScore : true
    };
  }

  // Get difficulty distribution
  async getDifficultyDistribution() {
    const distribution = await query(
      `SELECT q.difficulty, COUNT(*) as count
       FROM test_questions tq
       JOIN questions q ON tq.question_id = q.id
       WHERE tq.test_id = ?
       GROUP BY q.difficulty`,
      [this.id]
    );

    const result = { easy: 0, medium: 0, hard: 0 };
    distribution.forEach(item => {
      result[item.difficulty] = parseInt(item.count);
    });

    return result;
  }

  // Convert to JSON
  toJSON() {
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      testType: this.testType,
      skillId: this.skillId,
      totalQuestions: this.totalQuestions,
      timeLimit: this.timeLimit,
      passingScore: this.passingScore,
      isActive: this.isActive,
      createdAt: this.createdAt
    };
  }
}

module.exports = Test;