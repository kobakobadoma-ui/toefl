const { query } = require('../config/database');

class Question {
  constructor(data) {
    this.id = data.id;
    this.skillId = data.skill_id;
    this.difficulty = data.difficulty;
    this.questionText = data.question_text;
    this.passageText = data.passage_text;
    this.audioUrl = data.audio_url;
    this.options = data.options ? JSON.parse(data.options) : null;
    this.correctAnswer = data.correct_answer;
    this.explanation = data.explanation;
    this.timeLimit = data.time_limit;
    this.isActive = data.is_active;
    this.usageCount = data.usage_count;
    this.createdAt = data.created_at;
  }

  // Find question by ID
  static async findById(id) {
    const questions = await query('SELECT * FROM questions WHERE id = ?', [id]);
    return questions.length > 0 ? new Question(questions[0]) : null;
  }

  // Get questions by skill
  static async findBySkill(skillId, options = {}) {
    let whereClause = 'WHERE skill_id = ? AND is_active = 1';
    const params = [skillId];

    if (options.difficulty) {
      whereClause += ' AND difficulty = ?';
      params.push(options.difficulty);
    }

    if (options.limit) {
      whereClause += ` LIMIT ${parseInt(options.limit)}`;
    }

    const questions = await query(
      `SELECT * FROM questions ${whereClause} ORDER BY RAND()`,
      params
    );

    return questions.map(q => new Question(q));
  }

  // Create new question
  static async create(questionData) {
    const {
      skillId, difficulty, questionText, passageText, audioUrl,
      options, correctAnswer, explanation, timeLimit
    } = questionData;

    const result = await query(
      `INSERT INTO questions (skill_id, difficulty, question_text, passage_text, 
                            audio_url, options, correct_answer, explanation, time_limit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        skillId, difficulty, questionText, passageText || null, audioUrl || null,
        options ? JSON.stringify(options) : null, correctAnswer, explanation || null,
        timeLimit || 60
      ]
    );

    return await Question.findById(result.insertId);
  }

  // Update question
  async update(updates) {
    const allowedFields = [
      'difficulty', 'question_text', 'passage_text', 'audio_url',
      'options', 'correct_answer', 'explanation', 'time_limit', 'is_active'
    ];
    const updateFields = [];
    const values = [];

    Object.keys(updates).forEach(key => {
      if (allowedFields.includes(key)) {
        updateFields.push(`${key} = ?`);
        if (key === 'options' && updates[key]) {
          values.push(JSON.stringify(updates[key]));
        } else {
          values.push(updates[key]);
        }
      }
    });

    if (updateFields.length === 0) return this;

    values.push(this.id);
    
    await query(
      `UPDATE questions SET ${updateFields.join(', ')} WHERE id = ?`,
      values
    );

    return await Question.findById(this.id);
  }

  // Increment usage count
  async incrementUsage() {
    await query(
      'UPDATE questions SET usage_count = usage_count + 1 WHERE id = ?',
      [this.id]
    );
    this.usageCount += 1;
  }

  // Check if answer is correct
  isAnswerCorrect(userAnswer) {
    if (!userAnswer || !this.correctAnswer) return false;
    
    return userAnswer.toLowerCase().trim() === this.correctAnswer.toLowerCase().trim();
  }

  // Get question for practice (without correct answer)
  getPracticeVersion() {
    return {
      id: this.id,
      skillId: this.skillId,
      difficulty: this.difficulty,
      questionText: this.questionText,
      passageText: this.passageText,
      audioUrl: this.audioUrl,
      options: this.options,
      timeLimit: this.timeLimit
    };
  }

  // Get question with answer (for review)
  getFullVersion() {
    return {
      ...this.getPracticeVersion(),
      correctAnswer: this.correctAnswer,
      explanation: this.explanation
    };
  }

  // Deactivate question
  async deactivate() {
    await query('UPDATE questions SET is_active = 0 WHERE id = ?', [this.id]);
    this.isActive = false;
    return true;
  }

  // Get question statistics
  async getStats() {
    const stats = await query(
      `SELECT 
          COUNT(qa.id) as total_attempts,
          SUM(CASE WHEN qa.is_correct = 1 THEN 1 ELSE 0 END) as correct_attempts,
          AVG(qa.time_spent) as avg_time_spent
       FROM question_answers qa
       WHERE qa.question_id = ?`,
      [this.id]
    );

    const result = stats[0];
    
    return {
      totalAttempts: parseInt(result.total_attempts) || 0,
      correctAttempts: parseInt(result.correct_attempts) || 0,
      accuracy: result.total_attempts > 0 ? 
        (result.correct_attempts / result.total_attempts * 100) : 0,
      averageTimeSpent: parseFloat(result.avg_time_spent) || 0,
      usageCount: this.usageCount || 0
    };
  }

  // Convert to JSON
  toJSON() {
    return {
      id: this.id,
      skillId: this.skillId,
      difficulty: this.difficulty,
      questionText: this.questionText,
      passageText: this.passageText,
      audioUrl: this.audioUrl,
      options: this.options,
      correctAnswer: this.correctAnswer,
      explanation: this.explanation,
      timeLimit: this.timeLimit,
      isActive: this.isActive,
      usageCount: this.usageCount,
      createdAt: this.createdAt
    };
  }
}

module.exports = Question;