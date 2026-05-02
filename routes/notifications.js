const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { verifyToken } = require('../middleware/auth');

router.use(verifyToken);

// GET /api/notifications
router.get('/', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM notifications WHERE user_id = ? AND user_role = ? ORDER BY created_at DESC LIMIT 50',
            [req.user.id, req.user.role]
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/notifications/unread-count
router.get('/unread-count', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND user_role = ? AND is_read = 0',
            [req.user.id, req.user.role]
        );
        res.json({ count: rows[0].count });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// PUT /api/notifications/read-all  (must be before /:id/read)
router.put('/read-all', async (req, res) => {
    try {
        await db.query(
            'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND user_role = ?',
            [req.user.id, req.user.role]
        );
        res.json({ message: 'All notifications marked as read.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// PUT /api/notifications/:id/read
router.put('/:id/read', async (req, res) => {
    try {
        await db.query(
            'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ? AND user_role = ?',
            [req.params.id, req.user.id, req.user.role]
        );
        res.json({ message: 'Notification marked as read.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

module.exports = router;
