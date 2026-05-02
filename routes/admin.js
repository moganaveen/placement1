/**
 * ══════════════════════════════════════════════════════════════
 * ADMIN ROUTES — Dashboard, Student/Company/Job Management, Reports
 *
 * REAL-TIME DATA FLOW (Company Verification):
 *   1. Admin clicks "Verify" on company → PUT /api/admin/companies/:id/verify
 *   2. UPDATE companies SET is_verified = 1
 *   3. notificationService.notify() triggers:
 *      a. DB: notification for the company
 *      b. Socket: instant push to company dashboard
 *      c. Email: "Your company has been verified!" to company email
 *   4. Company sees it instantly + gets email
 *
 * REAL-TIME DATA FLOW (Job Approval):
 *   1. Admin clicks "Approve" → PUT /api/admin/jobs/:id/approve
 *   2. UPDATE jobs SET is_approved = 1
 *   3. notificationService.notify() sends to company (DB + Socket + Email)
 *   4. broadcast() sends to all students → jobs list refreshes
 *
 * REAL-TIME DATA FLOW (Announcement):
 *   1. Admin creates announcement → POST /api/admin/announcements
 *   2. INSERT INTO announcements
 *   3. broadcastAll() sends socket event to ALL connected clients
 *   4. All dashboard announcement feeds update in real time
 *
 * API CONNECTION FLOW:
 *   GET  /dashboard      → aggregate stats counts
 *   CRUD /students       → manage student records
 *   CRUD /companies      → verify/delete companies
 *   CRUD /jobs           → approve/reject/delete jobs
 *   GET  /applications   → view all applications
 *   GET  /reports        → placement analytics
 *   CRUD /announcements  → notice board management
 * ══════════════════════════════════════════════════════════════
 */

const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const { notify, broadcast, broadcastAll } = require('../utils/notificationService');
const emailService = require('../utils/emailService');

// All admin routes require admin role
router.use(verifyToken, requireRole('admin'));

// GET /api/admin/dashboard — stats overview
router.get('/dashboard', async (req, res) => {
    try {
        const [studentsR] = await db.query('SELECT COUNT(*) as count FROM students');
        const [companiesR] = await db.query('SELECT COUNT(*) as count FROM companies WHERE is_verified = 1');
        const [pendingCompR] = await db.query('SELECT COUNT(*) as count FROM companies WHERE is_verified = 0');
        const [jobsR] = await db.query('SELECT COUNT(*) as count FROM jobs WHERE is_approved = 1');
        const [pendingJobsR] = await db.query('SELECT COUNT(*) as count FROM jobs WHERE is_approved = 0');
        const [appsR] = await db.query('SELECT COUNT(*) as count FROM applications');
        const [placedR] = await db.query('SELECT COUNT(*) as count FROM students WHERE is_placed = 1');
        const [selectedR] = await db.query("SELECT COUNT(*) as count FROM applications WHERE status = 'selected'");

        res.json({
            totalStudents: studentsR[0].count,
            totalCompanies: companiesR[0].count,
            pendingCompanies: pendingCompR[0].count,
            activeJobs: jobsR[0].count,
            pendingJobs: pendingJobsR[0].count,
            totalApplications: appsR[0].count,
            placedStudents: placedR[0].count,
            selectedApplications: selectedR[0].count
        });
    } catch (err) {
        console.error('Dashboard error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// ============ STUDENT MANAGEMENT ============

// GET /api/admin/students
router.get('/students', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT id, name, email, department, cgpa, marks_10th, marks_12th, phone, resume_path, is_verified, is_placed, created_at FROM students ORDER BY created_at DESC'
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/admin/students/:id
router.get('/students/:id', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT id, name, email, department, cgpa, marks_10th, marks_12th, phone, resume_path, is_verified, is_placed, created_at FROM students WHERE id = ?', [req.params.id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Student not found.' });
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// PUT /api/admin/students/:id
router.put('/students/:id', async (req, res) => {
    try {
        const { name, email, department, cgpa, marks_10th, marks_12th, phone, is_verified, is_placed } = req.body;
        await db.query(
            'UPDATE students SET name=?, email=?, department=?, cgpa=?, marks_10th=?, marks_12th=?, phone=?, is_verified=?, is_placed=? WHERE id=?',
            [name, email, department, cgpa, marks_10th, marks_12th, phone, is_verified, is_placed, req.params.id]
        );
        res.json({ message: 'Student updated successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// DELETE /api/admin/students/:id
router.delete('/students/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM students WHERE id = ?', [req.params.id]);
        res.json({ message: 'Student deleted successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ============ COMPANY MANAGEMENT ============

// GET /api/admin/companies
router.get('/companies', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT id, company_name, email, website, description, is_verified, created_at FROM companies ORDER BY created_at DESC'
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ══════════════════════════════════════════════════════════════
// PUT /api/admin/companies/:id/verify
//
// REAL-TIME + EMAIL FLOW:
//   Admin verifies/unverifies → company gets DB + Socket + Email
// ══════════════════════════════════════════════════════════════
router.put('/companies/:id/verify', async (req, res) => {
    try {
        const { is_verified } = req.body;
        await db.query('UPDATE companies SET is_verified = ? WHERE id = ?', [is_verified, req.params.id]);

        // Fetch company email for notification
        const [companyRows] = await db.query('SELECT email, company_name FROM companies WHERE id = ?', [req.params.id]);
        const companyEmail = companyRows.length > 0 ? companyRows[0].email : null;
        const companyName = companyRows.length > 0 ? companyRows[0].company_name : 'Company';

        // ── REAL-TIME: Notify company (DB + Socket + Email) ───
        await notify({
            userId: parseInt(req.params.id),
            role: 'company',
            message: is_verified
                ? 'Your company has been verified! You can now post jobs.'
                : 'Your company verification has been revoked.',
            emailTo: companyEmail,
            emailSubject: is_verified
                ? `✅ Company Verified: ${companyName}`
                : `⚠️ Verification Revoked: ${companyName}`,
            emailHtml: is_verified
                ? `
                    <p>Hi <strong>${companyName}</strong>,</p>
                    <p>Great news! Your company has been <strong style="color:#10B981;">verified</strong> by the placement administrator. ✅</p>
                    <p>You can now:</p>
                    <ul>
                        <li>💼 Post job openings for students</li>
                        <li>👥 View and manage applicants</li>
                        <li>📊 Track recruitment progress</li>
                    </ul>
                    <p>Log in to your company dashboard to get started!</p>
                    <p>— The PlaceMe Team</p>
                `
                : `
                    <p>Hi <strong>${companyName}</strong>,</p>
                    <p>Your company verification has been <strong style="color:#EF4444;">revoked</strong> by the placement administrator.</p>
                    <p>You will not be able to post new jobs until your account is re-verified.</p>
                    <p>If you believe this is an error, please contact the placement cell.</p>
                    <p>— The PlaceMe Team</p>
                `,
            socketEvent: 'notification',
            socketData: { type: 'company_verification', verified: is_verified }
        });

        res.json({ message: `Company ${is_verified ? 'verified' : 'unverified'} successfully.` });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// DELETE /api/admin/companies/:id
router.delete('/companies/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM companies WHERE id = ?', [req.params.id]);
        res.json({ message: 'Company deleted successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ============ JOB MANAGEMENT ============

// GET /api/admin/jobs
router.get('/jobs', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT j.*, c.company_name 
            FROM jobs j 
            JOIN companies c ON j.company_id = c.id 
            ORDER BY j.created_at DESC
        `);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ══════════════════════════════════════════════════════════════
// PUT /api/admin/jobs/:id/approve
//
// REAL-TIME + EMAIL FLOW:
//   Admin approves/rejects job → company notified (DB + Socket + Email)
//   If approved → all students get socket broadcast to refresh jobs
// ══════════════════════════════════════════════════════════════
router.put('/jobs/:id/approve', async (req, res) => {
    try {
        const { is_approved } = req.body;
        await db.query('UPDATE jobs SET is_approved = ? WHERE id = ?', [is_approved, req.params.id]);

        // Get job info for notification
        const [jobs] = await db.query('SELECT company_id, role FROM jobs WHERE id = ?', [req.params.id]);
        if (jobs.length > 0) {
            // Fetch company email
            const [companyRows] = await db.query('SELECT email, company_name FROM companies WHERE id = ?', [jobs[0].company_id]);
            const companyEmail = companyRows.length > 0 ? companyRows[0].email : null;
            const companyName = companyRows.length > 0 ? companyRows[0].company_name : 'Company';

            // ── REAL-TIME: Notify company ─────────────────────
            await notify({
                userId: jobs[0].company_id,
                role: 'company',
                message: `Your job posting for "${jobs[0].role}" has been ${is_approved ? 'approved' : 'rejected'}.`,
                emailTo: companyEmail,
                emailSubject: is_approved
                    ? `✅ Job Approved: ${jobs[0].role}`
                    : `❌ Job Rejected: ${jobs[0].role}`,
                emailHtml: is_approved
                    ? `
                        <p>Hi <strong>${companyName}</strong>,</p>
                        <p>Your job posting for <strong>"${jobs[0].role}"</strong> has been <strong style="color:#10B981;">approved</strong> by the placement administrator! ✅</p>
                        <p>Eligible students can now view and apply for this position.</p>
                        <p>You'll receive notifications as students apply.</p>
                        <p>— The PlaceMe Team</p>
                    `
                    : `
                        <p>Hi <strong>${companyName}</strong>,</p>
                        <p>Your job posting for <strong>"${jobs[0].role}"</strong> has been <strong style="color:#EF4444;">rejected</strong> by the placement administrator.</p>
                        <p>Please contact the placement cell for more information or resubmit with updated details.</p>
                        <p>— The PlaceMe Team</p>
                    `,
                socketEvent: 'notification',
                socketData: { type: 'job_approval', approved: is_approved }
            });

            // ── REAL-TIME: If approved, broadcast to all students to refresh jobs ──
            if (is_approved) {
                broadcast('student', 'job_update', { message: 'New job available!', jobId: parseInt(req.params.id) });
            }
        }

        res.json({ message: `Job ${is_approved ? 'approved' : 'rejected'} successfully.` });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// DELETE /api/admin/jobs/:id
router.delete('/jobs/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM jobs WHERE id = ?', [req.params.id]);
        res.json({ message: 'Job deleted successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ============ APPLICATIONS ============

// GET /api/admin/applications
router.get('/applications', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT a.*, s.name as student_name, s.email as student_email, s.department, s.cgpa,
                   j.role as job_role, j.package_lpa, c.company_name
            FROM applications a
            JOIN students s ON a.student_id = s.id
            JOIN jobs j ON a.job_id = j.id
            JOIN companies c ON j.company_id = c.id
            ORDER BY a.applied_at DESC
        `);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});



// GET /api/admin/students/:id/applications
router.get('/students/:id/applications', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT a.*, j.role as job_role, j.package_lpa, c.company_name
            FROM applications a
            JOIN jobs j ON a.job_id = j.id
            JOIN companies c ON j.company_id = c.id
            WHERE a.student_id = ?
            ORDER BY a.applied_at DESC
        `, [req.params.id]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ============ REPORTS ============

// GET /api/admin/reports
router.get('/reports', async (req, res) => {
    try {
        const [deptStats] = await db.query(`
            SELECT department, 
                   COUNT(*) as total,
                   SUM(is_placed) as placed
            FROM students 
            GROUP BY department
        `);

        const [companyStats] = await db.query(`
            SELECT c.company_name, 
                   COUNT(CASE WHEN a.status = 'selected' THEN 1 END) as selections,
                   COUNT(a.id) as total_applications
            FROM companies c
            LEFT JOIN jobs j ON c.id = j.company_id
            LEFT JOIN applications a ON j.id = a.job_id
            WHERE c.is_verified = 1
            GROUP BY c.id, c.company_name
        `);

        const [packageStats] = await db.query(`
            SELECT 
                MIN(j.package_lpa) as min_package,
                MAX(j.package_lpa) as max_package,
                AVG(j.package_lpa) as avg_package
            FROM jobs j
            WHERE j.is_approved = 1
        `);

        const [monthlyTrends] = await db.query(`
            SELECT strftime('%Y-%m', applied_at) as month,
                   COUNT(*) as applications
            FROM applications
            GROUP BY strftime('%Y-%m', applied_at)
            ORDER BY month DESC
            LIMIT 6
        `);

        res.json({
            departmentStats: deptStats,
            companyStats: companyStats,
            packageStats: packageStats[0] || { min_package: 0, max_package: 0, avg_package: 0 },
            monthlyTrends: monthlyTrends
        });
    } catch (err) {
        console.error('Reports error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// ============ ANNOUNCEMENTS ============

// GET /api/admin/announcements
router.get('/announcements', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM announcements ORDER BY created_at DESC');
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// POST /api/admin/announcements
router.get('/announcements/test', (req, res) => res.send('test')); // for testing if needed

// ══════════════════════════════════════════════════════════════
// POST /api/admin/announcements
//
// REAL-TIME BROADCAST FLOW:
//   Admin posts announcement → broadcastAll() sends socket event
//   to ALL connected clients → announcement feeds update instantly
// ══════════════════════════════════════════════════════════════
router.post('/announcements', async (req, res) => {
    try {
        const { title, content, target_role } = req.body;
        if (!title || !content) return res.status(400).json({ error: 'Title and content are required.' });
        
        await db.query(
            'INSERT INTO announcements (title, content, target_role) VALUES (?, ?, ?)',
            [title, content, target_role || 'all']
        );

        // ── REAL-TIME: Broadcast announcement to all relevant users ──
        const targetRole = target_role || 'all';
        const announcementData = { title, content, target_role: targetRole };

        if (targetRole === 'all') {
            // Broadcast to everyone
            broadcastAll('announcement', announcementData);
        } else {
            // Broadcast to specific role only
            broadcast(targetRole, 'announcement', announcementData);
        }

        res.json({ message: 'Announcement posted successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// DELETE /api/admin/announcements/:id
router.delete('/announcements/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM announcements WHERE id = ?', [req.params.id]);
        res.json({ message: 'Announcement deleted.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ============ NOTIFICATIONS ============

async function loadNotifications() {
    // Handled by /api/notifications route
}

async function loadNotifCount() {
    // Handled by /api/notifications/unread-count route
}

async function markAllRead() {
    // Handled by /api/notifications/read-all route
}

function closeModal(id) {
    // Frontend function
}

// ============ SUPPORT TICKET LOGIC ============

let currentSupportTickets = [];

async function loadTickets() {
    // Handled by /api/support route
}

// ══════════════════════════════════════════════════════════════
// EMAIL DELIVERY MONITORING
// Admin endpoints to monitor dual-provider email system
// ══════════════════════════════════════════════════════════════

// GET /api/admin/email/stats — email delivery analytics
router.get('/email/stats', async (req, res) => {
    try {
        const stats = emailService.getDeliveryStats();
        res.json(stats);
    } catch (err) {
        console.error('Email stats error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/admin/email/health — provider health status
router.get('/email/health', async (req, res) => {
    try {
        const health = emailService.getProviderHealth();
        res.json(health);
    } catch (err) {
        console.error('Email health error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// POST /api/admin/email/test — send a test email
router.post('/email/test', async (req, res) => {
    try {
        const { to } = req.body;
        if (!to) return res.status(400).json({ error: 'Recipient email required.' });

        const sent = await emailService.sendMail({
            to,
            subject: 'Test Email — PlaceMe Portal',
            html: `
                <p>This is a <strong>test email</strong> from the PlaceMe Portal.</p>
                <p>If you received this, your email service is working correctly! ✅</p>
                <table style="border-collapse:collapse; margin:16px 0; width:100%;">
                    <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">Sent At</td><td style="padding:10px 16px;">${new Date().toISOString()}</td></tr>
                    <tr><td style="padding:10px 16px; font-weight:bold;">Providers</td><td style="padding:10px 16px;">${emailService.getProviderHealth().availableProviders.join(', ') || 'None'}</td></tr>
                </table>
            `
        });

        res.json({
            success: sent,
            message: sent
                ? 'Test email sent successfully! Check the recipient inbox.'
                : 'Failed to send test email. Check provider configuration.',
            health: emailService.getProviderHealth()
        });
    } catch (err) {
        console.error('Test email error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

module.exports = router;
