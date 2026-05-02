const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { verifyToken } = require('../middleware/auth');

// GET /api/announcements
// Fetches announcements based on user role
router.get('/', verifyToken, async (req, res) => {
    try {
        const role = req.user.role; // 'student' or 'company'
        
        // Fetch announcements targeted at this role OR universal ones
        const [rows] = await db.query(`
            SELECT * FROM announcements 
            WHERE target_role = ? OR target_role = 'all' 
            ORDER BY created_at DESC
        `, [role]);
        
        res.json(rows);
    } catch (err) {
        console.error('Announcements error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

module.exports = router;
