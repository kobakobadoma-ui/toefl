const { query } = require('../config/database');
const bcrypt = require('bcryptjs');

class User {
  constructor(data) {
    this.id = data.id;
    this.email = data.email;
    this.firstName = data.first_name;
    this.lastName = data.last_name;
    this.phone = data.phone;
    this.isVerified = data.is_verified;
    this.subscriptionStatus = data.subscription_status;
    this.subscriptionEnd = data.subscription_end;
    this.trialStart = data.trial_start;
    this.trialEnd = data.trial_end;
    this.lastLogin = data.last_login;
    this.createdAt = data.created_at;
  }

  // Find user by ID
  static async findById(id) {
    const users = await query('SELECT * FROM users WHERE id = ? AND is_deleted = 0', [id]);
    return users.length > 0 ? new User(users[0]) : null;
  }

  // Find user by email
  static async findByEmail(email) {
    const users = await query('SELECT * FROM users WHERE email = ? AND is_deleted = 0', [email]);
    return users.length > 0 ? new User(users[0]) : null;
  }

  // Create new user
  static async create(userData) {
    const { email, password, firstName, lastName, phone } = userData;
    
    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);
    
    // Set trial period
    const trialStart = new Date();
    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + 7);
    
    const result = await query(
      `INSERT INTO users (email, password_hash, first_name, last_name, phone, 
                         trial_start, trial_end, subscription_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'trial')`,
      [email, passwordHash, firstName, lastName, phone || null, trialStart, trialEnd]
    );

    return await User.findById(result.insertId);
  }

  // Update user
  async update(updates) {
    const allowedFields = ['first_name', 'last_name', 'phone', 'is_verified'];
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
      `UPDATE users SET ${updateFields.join(', ')}, updated_at = NOW() WHERE id = ?`,
      values
    );

    return await User.findById(this.id);
  }

  // Change password
  async changePassword(currentPassword, newPassword) {
    const users = await query('SELECT password_hash FROM users WHERE id = ?', [this.id]);
    if (users.length === 0) throw new Error('User not found');

    const isValid = await bcrypt.compare(currentPassword, users[0].password_hash);
    if (!isValid) throw new Error('Current password is incorrect');

    const newPasswordHash = await bcrypt.hash(newPassword, 12);
    
    await query(
      'UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?',
      [newPasswordHash, this.id]
    );

    return true;
  }

  // Verify password
  async verifyPassword(password) {
    const users = await query('SELECT password_hash FROM users WHERE id = ?', [this.id]);
    if (users.length === 0) return false;

    return await bcrypt.compare(password, users[0].password_hash);
  }

  // Update subscription status
  async updateSubscription(status, endDate = null) {
    await query(
      'UPDATE users SET subscription_status = ?, subscription_end = ?, updated_at = NOW() WHERE id = ?',
      [status, endDate, this.id]
    );

    return await User.findById(this.id);
  }

  // Check if subscription is active
  isSubscriptionActive() {
    if (this.subscriptionStatus === 'trial') {
      return new Date() < new Date(this.trialEnd);
    }
    
    if (this.subscriptionStatus === 'active') {
      return this.subscriptionEnd ? new Date() < new Date(this.subscriptionEnd) : true;
    }
    
    return false;
  }

  // Get subscription info
  getSubscriptionInfo() {
    const now = new Date();
    
    if (this.subscriptionStatus === 'trial') {
      const trialEnd = new Date(this.trialEnd);
      return {
        type: 'trial',
        isActive: trialEnd > now,
        daysRemaining: trialEnd > now ? Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24)) : 0,
        endDate: this.trialEnd
      };
    }
    
    if (this.subscriptionStatus === 'active') {
      const subEnd = this.subscriptionEnd ? new Date(this.subscriptionEnd) : null;
      return {
        type: 'paid',
        isActive: subEnd ? subEnd > now : true,
        daysRemaining: subEnd ? Math.ceil((subEnd - now) / (1000 * 60 * 60 * 24)) : null,
        endDate: this.subscriptionEnd
      };
    }
    
    return {
      type: 'none',
      isActive: false,
      daysRemaining: 0,
      endDate: null
    };
  }

  // Get user progress
  async getProgress() {
    const progress = await query(
      `SELECT s.name as skill_name, s.display_name,
              up.total_questions, up.correct_answers, up.average_score, 
              up.best_score, up.total_time_minutes, up.last_practice_date
       FROM user_progress up
       JOIN skills s ON up.skill_id = s.id
       WHERE up.user_id = ?
       ORDER BY s.id`,
      [this.id]
    );

    return progress.map(p => ({
      skill: p.skill_name,
      displayName: p.display_name,
      totalQuestions: p.total_questions,
      correctAnswers: p.correct_answers,
      accuracy: p.total_questions > 0 ? (p.correct_answers / p.total_questions * 100) : 0,
      averageScore: parseFloat(p.average_score || 0),
      bestScore: parseFloat(p.best_score || 0),
      studyTime: p.total_time_minutes,
      lastPractice: p.last_practice_date
    }));
  }

  // Get recent test attempts
  async getRecentTests(limit = 5) {
    const tests = await query(
      `SELECT ta.id, ta.percentage_score, ta.created_at,
              t.name as test_name, t.test_type
       FROM test_attempts ta
       JOIN tests t ON ta.test_id = t.id
       WHERE ta.user_id = ? AND ta.status = 'completed'
       ORDER BY ta.created_at DESC
       LIMIT ?`,
      [this.id, limit]
    );

    return tests.map(test => ({
      id: test.id,
      testName: test.test_name,
      testType: test.test_type,
      score: parseFloat(test.percentage_score || 0),
      date: test.created_at
    }));
  }

  // Get user statistics
  async getStats() {
    const stats = await query(
      `SELECT 
          COUNT(DISTINCT ta.id) as total_tests,
          AVG(ta.percentage_score) as average_score,
          MAX(ta.percentage_score) as best_score,
          SUM(up.total_time_minutes) as total_study_time
       FROM test_attempts ta
       LEFT JOIN user_progress up ON ta.user_id = up.user_id
       WHERE ta.user_id = ? AND ta.status = 'completed'
       GROUP BY ta.user_id`,
      [this.id]
    );

    if (stats.length === 0) {
      return {
        totalTests: 0,
        averageScore: 0,
        bestScore: 0,
        totalStudyTime: 0
      };
    }

    return {
      totalTests: parseInt(stats[0].total_tests) || 0,
      averageScore: parseFloat(stats[0].average_score) || 0,
      bestScore: parseFloat(stats[0].best_score) || 0,
      totalStudyTime: parseInt(stats[0].total_study_time) || 0
    };
  }

  // Soft delete user
  async delete() {
    await query(
      'UPDATE users SET is_deleted = 1, updated_at = NOW() WHERE id = ?',
      [this.id]
    );
    return true;
  }

  // Update last login
  async updateLastLogin() {
    await query(
      'UPDATE users SET last_login = NOW() WHERE id = ?',
      [this.id]
    );
  }

  // Check if user is admin
  async isAdmin() {
    const admins = await query(
      'SELECT role FROM admins WHERE user_id = ?',
      [this.id]
    );
    return admins.length > 0;
  }

  // Get admin role
  async getAdminRole() {
    const admins = await query(
      'SELECT role, permissions FROM admins WHERE user_id = ?',
      [this.id]
    );
    
    if (admins.length === 0) return null;
    
    return {
      role: admins[0].role,
      permissions: JSON.parse(admins[0].permissions || '{}')
    };
  }

  // Convert to JSON (for API responses)
  toJSON() {
    return {
      id: this.id,
      email: this.email,
      firstName: this.firstName,
      lastName: this.lastName,
      phone: this.phone,
      isVerified: this.isVerified,
      subscriptionStatus: this.subscriptionStatus,
      subscriptionEnd: this.subscriptionEnd,
      trialStart: this.trialStart,
      trialEnd: this.trialEnd,
      lastLogin: this.lastLogin,
      createdAt: this.createdAt
    };
  }
}

module.exports = User;