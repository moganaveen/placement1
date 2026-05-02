const express = require('express');
const router = express.Router();
const db = require('../database/db');

// GET /api/stats/public-summary
// Fetches high-level stats for the landing page
router.get('/public-summary', async (req, res) => {
    try {
        const [placedR] = await db.query('SELECT COUNT(*) as count FROM students WHERE is_placed = 1');
        const [companiesR] = await db.query('SELECT COUNT(*) as count FROM companies WHERE is_verified = 1');
        const [maxPkgR] = await db.query('SELECT MAX(package_lpa) as max_package FROM jobs WHERE is_approved = 1');
        const [totalStudentsR] = await db.query('SELECT COUNT(*) as count FROM students');

        const totalStudents = totalStudentsR[0].count || 1;
        const placedCount = placedR[0].count || 0;
        const placementRate = Math.round((placedCount / totalStudents) * 100);

        res.json({
            studentsPlaced: placedCount,
            totalCompanies: companiesR[0].count || 0,
            highestPackage: maxPkgR[0].max_package || 0,
            placementRate: placementRate
        });
    } catch (err) {
        console.error('Public stats error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/stats/live-ticker
// Fetches recent placement events for the scrolling ticker
router.get('/live-ticker', async (req, res) => {
    try {
        // 1. Get recent selections (Success stories)
        const [selections] = await db.query(`
            SELECT s.name as student, c.company_name as company, j.package_lpa as package
            FROM applications a
            JOIN students s ON a.student_id = s.id
            JOIN jobs j ON a.job_id = j.id
            JOIN companies c ON j.company_id = c.id
            WHERE a.status = 'selected'
            ORDER BY a.updated_at DESC
            LIMIT 5
        `);

        // 2. Get recent shortlistings
        const [shortlists] = await db.query(`
            SELECT c.company_name as company, COUNT(*) as count
            FROM applications a
            JOIN jobs j ON a.job_id = j.id
            JOIN companies c ON j.company_id = c.id
            WHERE a.status = 'shortlisted'
            GROUP BY c.id, c.company_name
            ORDER BY MAX(a.updated_at) DESC
            LIMIT 3
        `);

        // 3. Get new job openings
        const [newJobs] = await db.query(`
            SELECT c.company_name as company, j.role, j.package_lpa
            FROM jobs j
            JOIN companies c ON j.company_id = c.id
            WHERE j.is_approved = 1
            ORDER BY j.created_at DESC
            LIMIT 3
        `);

        // 4. Get active announcements
        const [announcements] = await db.query(`
            SELECT title FROM announcements 
            ORDER BY created_at DESC 
            LIMIT 2
        `);

        // Format into ticker messages
        const events = [];
        
        selections.forEach(s => events.push(`🚀 ${s.student} placed at ${s.company}! (₹${s.package} LPA)`));
        shortlists.forEach(sh => events.push(`📊 ${sh.company} shortlisted ${sh.count} students for next round.`));
        newJobs.forEach(j => events.push(`💼 New Opening: ${j.role} at ${j.company} (₹${j.package_lpa} LPA)`));
        announcements.forEach(a => events.push(`📢 NOTICE: ${a.title}`));

        res.json(events);
    } catch (err) {
        console.error('Ticker stats error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

module.exports = router;
