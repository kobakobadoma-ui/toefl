const express = require('express');
const { query } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { catchAsync, NotFoundError } = require('../middleware/errorHandler');

const router = express.Router();

// Get user notifications
router.get('/', authenticateToken, catchAsync(async (req, res) => {
  const { page = 1, limit = 20, unreadOnly = false } = req.query;
  const offset = (page - 1) * limit;

  let whereClause = 'WHERE user_id = ?';
  const params = [req.user.id];

  if (unreadOnly === 'true') {
    whereClause += ' AND is_read = 0';
  }

  const notifications = await query(
    `SELECT * FROM notifications
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, parseInt(limit), parseInt(offset)]
  );

  // Get unread count
  const unreadCount = await query(
    'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0',
    [req.user.id]
  );

  res.json({
    notifications: notifications.map(notification => ({
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      isRead: notification.is_read,
      createdAt: notification.created_at
    })),
    unreadCount: parseInt(unreadCount[0].count),
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit)
    }
  });
}));

// Mark notification as read
router.put('/:id/read', authenticateToken, catchAsync(async (req, res) => {
  const notificationId = req.params.id;

  const result = await query(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
    [notificationId, req.user.id]
  );

  if (result.affectedRows === 0) {
    throw new NotFoundError('Notification not found');
  }

  res.json({ message: 'Notification marked as read' });
}));

// Mark all notifications as read
router.put('/mark-all-read', authenticateToken, catchAsync(async (req, res) => {
  await query(
    'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
    [req.user.id]
  );

  res.json({ message: 'All notifications marked as read' });
}));

// Delete notification
router.delete('/:id', authenticateToken, catchAsync(async (req, res) => {
  const notificationId = req.params.id;

  const result = await query(
    'DELETE FROM notifications WHERE id = ? AND user_id = ?',
    [notificationId, req.user.id]
  );

  if (result.affectedRows === 0) {
    throw new NotFoundError('Notification not found');
  }

  res.json({ message: 'Notification deleted' });
}));

module.exports = router;