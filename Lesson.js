const { query } = require('../config/database');

class Lesson {
  constructor(data) {
    this.id = data.id;
    this.title = data.title;
    this.description = data.description;
    this.content = data.content;
    this.skillId = data.skill_id;
    this.difficulty = data.difficulty;
    this.duration = data.duration_minutes;
    this.videoUrl = data.video_url;
    this.audioUrl = data.audio_url;
    this.isFree = data.is_free;
    this.isPublished = data.is_published;
    this.viewsCount = data.views_count;
    this.createdAt = data.created_at;
  }

  // Find lesson by ID
  static async findById(id) {
    const lessons = await query(
      `SELECT l.*, s.name as skill_name, s.display_name as skill_display_name
       FROM lessons l
       LEFT JOIN skills s ON l.skill_id = s.id
       WHERE l.id = ?`,
      [id]
    );
    return lessons.length > 0 ? new Lesson(lessons[0]) : null;
  }

  // Get published lessons
  static async findPublished(filters = {}) {
    let whereClause = 'WHERE l.is_published = 1';
    const params = [];

    if (filters.skillId) {
      whereClause += ' AND l.skill_id = ?';
      params.push(filters.skillId);
    }

    if (filters.difficulty) {
      whereClause += ' AND l.difficulty = ?';
      params.push(filters.difficulty);
    }

    if (filters.isFree !== undefined) {
      whereClause += ' AND l.is_free = ?';
      params.push(filters.isFree);
    }

    const lessons = await query(
      `SELECT l.*, s.name as skill_name, s.display_name as skill_display_name
       FROM lessons l
       LEFT JOIN skills s ON l.skill_id = s.id
       ${whereClause}
       ORDER BY l.created_at DESC`,
      params
    );

    return lessons.map(lesson => new Lesson(lesson));
  }

  // Create new lesson
  static async create(lessonData) {
    const {
      title, description, content, skillId, difficulty, duration,
      videoUrl, audioUrl, isFree, isPublished
    } = lessonData;

    const result = await query(
      `INSERT INTO lessons (title, description, content, skill_id, difficulty,
                          duration_minutes, video_url, audio_url, is_free, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        title, description, content, skillId, difficulty || 'beginner',
        duration || 30, videoUrl || null, audioUrl || null,
        isFree || false, isPublished || false
      ]
    );

    return await Lesson.findById(result.insertId);
  }

  // Update lesson
  async update(updates) {
    const allowedFields = [
      'title', 'description', 'content', 'skill_id', 'difficulty',
      'duration_minutes', 'video_url', 'audio_url', 'is_free', 'is_published'
    ];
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
      `UPDATE lessons SET ${updateFields.join(', ')}, updated_at = NOW() WHERE id = ?`,
      values
    );

    return await Lesson.findById(this.id);
  }

  // Increment view count
  async incrementViews() {
    await query(
      'UPDATE lessons SET views_count = views_count + 1 WHERE id = ?',
      [this.id]
    );
    this.viewsCount += 1;
  }

  // Check if user can access lesson
  canUserAccess(userSubscription) {
    if (this.isFree) return true;
    
    return userSubscription.isActive && 
           (userSubscription.status === 'trial' || userSubscription.status === 'active');
  }

  // Get lesson preview (for non-subscribers)
  getPreview() {
    return {
      id: this.id,
      title: this.title,
      description: this.description,
      skillId: this.skillId,
      difficulty: this.difficulty,
      duration: this.duration,
      isFree: this.isFree,
      hasVideo: !!this.videoUrl,
      hasAudio: !!this.audioUrl,
      requiresSubscription: !this.isFree
    };
  }

  // Unpublish lesson
  async unpublish() {
    await query('UPDATE lessons SET is_published = 0 WHERE id = ?', [this.id]);
    this.isPublished = false;
    return true;
  }

  // Convert to JSON
  toJSON() {
    return {
      id: this.id,
      title: this.title,
      description: this.description,
      content: this.content,
      skillId: this.skillId,
      difficulty: this.difficulty,
      duration: this.duration,
      videoUrl: this.videoUrl,
      audioUrl: this.audioUrl,
      isFree: this.isFree,
      isPublished: this.isPublished,
      viewsCount: this.viewsCount,
      createdAt: this.createdAt
    };
  }
}

module.exports = Lesson;