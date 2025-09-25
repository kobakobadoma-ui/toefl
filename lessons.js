const express = require('express');
const { query } = require('../config/database');
const { authenticateToken, optionalAuth, requireSubscription } = require('../middleware/auth');
const { catchAsync, NotFoundError } = require('../middleware/errorHandler');
const { logUserAction } = require('../utils/logger');

const router = express.Router();

// Get all lessons
router.get('/', optionalAuth, catchAsync(async (req, res) => {
  const { skill, difficulty, search, page = 1, limit = 10 } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = ['l.is_published = 1'];
  let params = [];

  // Filter by skill
  if (skill) {
    whereConditions.push('s.name = ?');
    params.push(skill);
  }

  // Filter by difficulty
  if (difficulty) {
    whereConditions.push('l.difficulty = ?');
    params.push(difficulty);
  }

  // Search in title and description
  if (search) {
    whereConditions.push('(l.title LIKE ? OR l.description LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';

  const lessons = await query(
    `SELECT l.*, s.name as skill_name, s.display_name as skill_display_name
     FROM lessons l
     LEFT JOIN skills s ON l.skill_id = s.id
     ${whereClause}
     ORDER BY l.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(limit), parseInt(offset)]
  );

  // Get total count
  const countResult = await query(
    `SELECT COUNT(*) as total
     FROM lessons l
     LEFT JOIN skills s ON l.skill_id = s.id
     ${whereClause}`,
    params
  );

  const total = countResult[0].total;

  res.json({
    lessons: lessons.map(lesson => ({
      id: lesson.id,
      title: lesson.title,
      description: lesson.description,
      skill: {
        name: lesson.skill_name,
        displayName: lesson.skill_display_name
      },
      difficulty: lesson.difficulty,
      duration: lesson.duration_minutes,
      isFree: lesson.is_free,
      hasVideo: !!lesson.video_url,
      hasAudio: !!lesson.audio_url,
      createdAt: lesson.created_at
    })),
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: parseInt(total),
      pages: Math.ceil(total / limit)
    }
  });
}));

// Get lesson by ID
router.get('/:id', optionalAuth, catchAsync(async (req, res) => {
  const lessonId = req.params.id;

  const lessons = await query(
    `SELECT l.*, s.name as skill_name, s.display_name as skill_display_name
     FROM lessons l
     LEFT JOIN skills s ON l.skill_id = s.id
     WHERE l.id = ? AND l.is_published = 1`,
    [lessonId]
  );

  if (lessons.length === 0) {
    throw new NotFoundError('Lesson not found');
  }

  const lesson = lessons[0];

  // Check if user needs subscription for this lesson
  if (!lesson.is_free && (!req.user || !['active', 'trial'].includes(req.user.subscriptionStatus))) {
    return res.status(403).json({
      error: 'Subscription required',
      message: 'This lesson requires an active subscription',
      lesson: {
        id: lesson.id,
        title: lesson.title,
        description: lesson.description,
        isFree: lesson.is_free,
        requiresSubscription: true
      }
    });
  }

  res.json({
    lesson: {
      id: lesson.id,
      title: lesson.title,
      description: lesson.description,
      content: lesson.content,
      skill: {
        name: lesson.skill_name,
        displayName: lesson.skill_display_name
      },
      difficulty: lesson.difficulty,
      duration: lesson.duration_minutes,
      videoUrl: lesson.video_url,
      audioUrl: lesson.audio_url,
      isFree: lesson.is_free,
      createdAt: lesson.created_at
    }
  });
}));

// Get lessons by skill
router.get('/skill/:skillName', optionalAuth, catchAsync(async (req, res) => {
  const { skillName } = req.params;
  const { difficulty, page = 1, limit = 10 } = req.query;
  const offset = (page - 1) * limit;

  let whereConditions = ['l.is_published = 1', 's.name = ?'];
  let params = [skillName];

  if (difficulty) {
    whereConditions.push('l.difficulty = ?');
    params.push(difficulty);
  }

  const lessons = await query(
    `SELECT l.*, s.display_name as skill_display_name
     FROM lessons l
     JOIN skills s ON l.skill_id = s.id
     WHERE ${whereConditions.join(' AND ')}
     ORDER BY l.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(limit), parseInt(offset)]
  );

  res.json({
    lessons: lessons.map(lesson => ({
      id: lesson.id,
      title: lesson.title,
      description: lesson.description,
      difficulty: lesson.difficulty,
      duration: lesson.duration_minutes,
      isFree: lesson.is_free,
      hasVideo: !!lesson.video_url,
      hasAudio: !!lesson.audio_url,
      createdAt: lesson.created_at
    })),
    skill: {
      name: skillName,
      displayName: lessons[0]?.skill_display_name || skillName
    }
  });
}));

// Start lesson (for authenticated users)
router.post('/:id/start', authenticateToken, requireSubscription, catchAsync(async (req, res) => {
  const lessonId = req.params.id;

  // Check if lesson exists
  const lessons = await query(
    'SELECT * FROM lessons WHERE id = ? AND is_published = 1',
    [lessonId]
  );

  if (lessons.length === 0) {
    throw new NotFoundError('Lesson not found');
  }

  const lesson = lessons[0];

  // Check if it's a free lesson or user has subscription
  if (!lesson.is_free && !['active', 'trial'].includes(req.user.subscriptionStatus)) {
    return res.status(403).json({
      error: 'Subscription required',
      message: 'This lesson requires an active subscription'
    });
  }

  logUserAction(req.user.id, 'start_lesson', { lessonId, title: lesson.title });

  res.json({
    message: 'Lesson started successfully',
    lesson: {
      id: lesson.id,
      title: lesson.title,
      duration: lesson.duration_minutes,
      startTime: new Date().toISOString()
    }
  });
}));

// Complete lesson
router.post('/:id/complete', authenticateToken, catchAsync(async (req, res) => {
  const lessonId = req.params.id;
  const { timeSpent } = req.body; // in minutes

  // Check if lesson exists
  const lessons = await query(
    'SELECT * FROM lessons WHERE id = ? AND is_published = 1',
    [lessonId]
  );

  if (lessons.length === 0) {
    throw new NotFoundError('Lesson not found');
  }

  const lesson = lessons[0];

  logUserAction(req.user.id, 'complete_lesson', { 
    lessonId, 
    title: lesson.title, 
    timeSpent: timeSpent || 0 
  });

  res.json({
    message: 'Lesson completed successfully',
    lesson: {
      id: lesson.id,
      title: lesson.title,
      completedAt: new Date().toISOString(),
      timeSpent: timeSpent || 0
    }
  });
}));

// Get lesson statistics (for admins)
router.get('/:id/stats', authenticateToken, catchAsync(async (req, res) => {
  const lessonId = req.params.id;

  // For now, return basic stats - can be expanded
  const lesson = await query(
    'SELECT * FROM lessons WHERE id = ?',
    [lessonId]
  );

  if (lesson.length === 0) {
    throw new NotFoundError('Lesson not found');
  }

  res.json({
    lesson: {
      id: lesson[0].id,
      title: lesson[0].title,
      views: 0, // Placeholder - would need to track views
      completions: 0, // Placeholder - would need to track completions
      averageTime: 0 // Placeholder - would need to track time spent
    }
  });
}));

module.exports = router;