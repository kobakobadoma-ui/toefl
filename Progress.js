const { query } = require('../config/database');

class Progress {
  constructor(data) {
    this.id = data.id;
    this.userId = data.user_id;
    this.skillId = data.skill_id;
    this.totalQuestions = data.total_questions;
    this.correctAnswers = data.correct_answers;
    this.averageScore = data.average_score;
    this.bestScore = data.best_score;
    this.totalTime = data.total_time_minutes;
    this.lastPracticeDate = data.last_practice_date;
    this.updatedAt = data.updated_at;
  }

  // Find user progress for specific skill
  static async findByUserAndSkill(userId, skillId) {
    const progress = await query(
      `SELECT up.*, s.name as skill_name, s.display_name
       FROM user_progress up
       JOIN skills s ON up.skill_id = s.id
       WHERE up.user_id = ? AND up.skill_id = ?`,
      [userId, skillId]
    );
    
    return progress.length > 0 ? new Progress(progress[0]) : null;
  }

  // Get all progress for user
  static async findByUser(userId) {
    const progress = await query(
      `SELECT up.*, s.name as skill_name, s.display_name
       FROM user_progress up
       JOIN skills s ON up.skill_id = s.id
       WHERE up.user_id = ?
       ORDER BY s.id`,
      [userId]
    );
    
    return progress.map(p => new Progress(p));
  }

  // Initialize progress for new user
  static async initializeForUser(userId) {
    const skills = await query('SELECT id FROM skills');
    
    for (const skill of skills) {
      await query(
        'INSERT INTO user_progress (user_id, skill_id) VALUES (?, ?)',
        [userId, skill.id]
      );
    }
    
    return await Progress.findByUser(userId);
  }

  // Update progress after question answer
  async updateAfterAnswer(isCorrect, timeSpent = 0) {
    const newTotalQuestions = this.totalQuestions + 1;
    const newCorrectAnswers = this.correctAnswers + (isCorrect ? 1 : 0);
    const newAverageScore = (newCorrectAnswers / newTotalQuestions) * 100;
    const newBestScore = Math.max(this.bestScore, newAverageScore);
    const newTotalTime = this.totalTime + Math.ceil(timeSpent / 60);

    await query(
      `UPDATE user_progress 
       SET total_questions = ?, correct_answers = ?, average_score = ?, 
           best_score = ?, total_time_minutes = ?, last_practice_date = CURDATE(),
           updated_at = NOW()
       WHERE user_id = ? AND skill_id = ?`,
      [newTotalQuestions, newCorrectAnswers, newAverageScore, newBestScore, 
       newTotalTime, this.userId, this.skillId]
    );

    // Update local values
    this.totalQuestions = newTotalQuestions;
    this.correctAnswers = newCorrectAnswers;
    this.averageScore = newAverageScore;
    this.bestScore = newBestScore;
    this.totalTime = newTotalTime;
    this.lastPracticeDate = new Date();

    return this;
  }

  // Get accuracy percentage
  getAccuracy() {
    return this.totalQuestions > 0 ? 
      Math.round((this.correctAnswers / this.totalQuestions * 100) * 100) / 100 : 0;
  }

  // Get progress level
  getLevel() {
    const accuracy = this.getAccuracy();
    
    if (accuracy < 50) return 'beginner';
    if (accuracy < 75) return 'intermediate';
    return 'advanced';
  }

  // Get study streak (days)
  async getStudyStreak() {
    const streakData = await query(
      `SELECT DISTINCT DATE(ta.created_at) as study_date
       FROM test_attempts ta
       JOIN tests t ON ta.test_id = t.id
       WHERE ta.user_id = ? AND (t.skill_id = ? OR t.test_type = 'full_test')
         AND ta.status = 'completed'
       ORDER BY study_date DESC`,
      [this.userId, this.skillId]
    );

    if (streakData.length === 0) return 0;

    let streak = 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 0; i < streakData.length; i++) {
      const studyDate = new Date(streakData[i].study_date);
      studyDate.setHours(0, 0, 0, 0);
      
      const expectedDate = new Date(today);
      expectedDate.setDate(expectedDate.getDate() - i);
      
      if (studyDate.getTime() === expectedDate.getTime()) {
        streak++;
      } else {
        break;
      }
    }

    return streak;
  }

  // Get recent performance trend
  async getPerformanceTrend(days = 7) {
    const trendData = await query(
      `SELECT DATE(ta.created_at) as date, AVG(ta.percentage_score) as avg_score
       FROM test_attempts ta
       JOIN tests t ON ta.test_id = t.id
       WHERE ta.user_id = ? AND (t.skill_id = ? OR t.test_type = 'full_test')
         AND ta.status = 'completed'
         AND ta.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
       GROUP BY DATE(ta.created_at)
       ORDER BY date`,
      [this.userId, this.skillId, days]
    );

    return trendData.map(item => ({
      date: item.date,
      score: Math.round(parseFloat(item.avg_score || 0) * 100) / 100
    }));
  }

  // Generate recommendations
  generateRecommendations() {
    const accuracy = this.getAccuracy();
    const recommendations = [];

    if (this.totalQuestions === 0) {
      recommendations.push({
        type: 'start_practicing',
        message: 'Start practicing to track your progress',
        priority: 'high'
      });
    } else if (accuracy < 60) {
      recommendations.push({
        type: 'focus_fundamentals',
        message: `Your accuracy is ${Math.round(accuracy)}%. Focus on fundamentals`,
        priority: 'high'
      });
    } else if (accuracy < 80) {
      recommendations.push({
        type: 'increase_difficulty',
        message: `Good progress! Try harder questions to improve further`,
        priority: 'medium'
      });
    } else {
      recommendations.push({
        type: 'maintain_level',
        message: `Excellent work! Keep practicing to maintain your level`,
        priority: 'low'
      });
    }

    if (this.totalQuestions < 50) {
      recommendations.push({
        type: 'more_practice',
        message: 'Complete more questions for better assessment',
        priority: 'medium'
      });
    }

    return recommendations;
  }

  // Compare with average user
  async compareWithAverage() {
    const avgStats = await query(
      `SELECT 
          AVG(average_score) as avg_score,
          AVG(total_questions) as avg_questions,
          AVG(total_time_minutes) as avg_time
       FROM user_progress
       WHERE skill_id = ? AND total_questions > 0`,
      [this.skillId]
    );

    const avg = avgStats[0];
    
    return {
      scoreComparison: this.averageScore - (parseFloat(avg.avg_score) || 0),
      questionsComparison: this.totalQuestions - (parseInt(avg.avg_questions) || 0),
      timeComparison: this.totalTime - (parseInt(avg.avg_time) || 0)
    };
  }

  // Convert to JSON
  toJSON() {
    return {
      id: this.id,
      userId: this.userId,
      skillId: this.skillId,
      totalQuestions: this.totalQuestions,
      correctAnswers: this.correctAnswers,
      accuracy: this.getAccuracy(),
      averageScore: Math.round(this.averageScore * 100) / 100,
      bestScore: Math.round(this.bestScore * 100) / 100,
      totalTime: this.totalTime,
      level: this.getLevel(),
      lastPracticeDate: this.lastPracticeDate,
      updatedAt: this.updatedAt
    };
  }
}

module.exports = Progress;