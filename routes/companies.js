/**
 * ══════════════════════════════════════════════════════════════
 * COMPANY ROUTES — Profile, Jobs, Applicants, Status Management
 *
 * REAL-TIME DATA FLOW (Status Change):
 *   1. Company changes applicant status (e.g., "shortlisted")
 *   2. PUT /api/companies/applications/:id/status processes it
 *   3. UPDATE applications SET status = ? → DB record updated
 *   4. If status = 'selected' → UPDATE students SET is_placed = 1
 *   5. notificationService.notify() triggers:
 *      a. DB: notification row for the student
 *      b. Socket: instant push to student dashboard (toast + badge)
 *      c. Email: real email to student's inbox with details
 *   6. Student sees the update in real time, plus gets an email
 *
 * EMAIL NOTIFICATION FLOW:
 *   - Shortlisted → "Congratulations! You've been shortlisted for..."
 *   - Selected    → "🎉 You've been selected! Interview details..."
 *   - Rejected    → "We regret to inform you... Reason: ..."
 *   - Job Posted  → Admin gets notification to approve
 *
 * API CONNECTION FLOW:
 *   GET  /api/companies/profile              → Company profile
 *   PUT  /api/companies/profile              → Update profile
 *   POST /api/companies/jobs                 → Post new job → notify admin
 *   GET  /api/companies/jobs                 → List own jobs
 *   GET  /api/companies/jobs/:id/applicants  → Applicants for a specific job
 *   PUT  /api/companies/applications/:id/status → Update status → notify student
 *   GET  /api/companies/applications         → All applicants across all jobs
 * ══════════════════════════════════════════════════════════════
 */

const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const { notify } = require('../utils/notificationService');

// All company routes require authentication
router.use(verifyToken, requireRole('company'));

// GET /api/companies/profile
router.get('/profile', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT id, company_name, email, website, description, is_verified, created_at FROM companies WHERE id = ?',
            [req.user.id]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Company not found.' });
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// PUT /api/companies/profile
router.put('/profile', async (req, res) => {
    try {
        const { company_name, website, description } = req.body;
        await db.query(
            'UPDATE companies SET company_name=?, website=?, description=? WHERE id=?',
            [company_name, website, description, req.user.id]
        );
        res.json({ message: 'Profile updated successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ══════════════════════════════════════════════════════════════
// POST /api/companies/jobs — Post a new job
//
// REAL-TIME FLOW:
//   Company posts job → Admin is notified instantly via
//   DB notification + Socket push + Email
// ══════════════════════════════════════════════════════════════
router.post('/jobs', async (req, res) => {
    try {
        const { role, description, package_lpa, cgpa_requirement, department, skills_required, vacancies, last_date } = req.body;

        if (!role) {
            return res.status(400).json({ error: 'Job role is required.' });
        }

        const [result] = await db.query(
            'INSERT INTO jobs (company_id, role, description, package_lpa, cgpa_requirement, department, skills_required, vacancies, last_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [req.user.id, role, description, package_lpa || 0, cgpa_requirement || 0, department || null, skills_required || null, vacancies || 1, last_date || null]
        );

        // ── REAL-TIME: Notify admin about new job posting ─────
        const [admins] = await db.query('SELECT id, email FROM admins LIMIT 1');
        if (admins.length > 0) {
            const [company] = await db.query('SELECT company_name FROM companies WHERE id = ?', [req.user.id]);
            const companyName = company[0].company_name;

            await notify({
                userId: admins[0].id,
                role: 'admin',
                message: `${companyName} posted a new job "${role}" pending approval.`,
                emailTo: admins[0].email,
                emailSubject: `New Job Posting: ${role} at ${companyName}`,
                emailHtml: `
                    <p><strong>${companyName}</strong> has posted a new job that requires your approval:</p>
                    <table style="border-collapse:collapse; margin:16px 0; width:100%;">
                        <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">Position</td><td style="padding:10px 16px;">${role}</td></tr>
                        <tr><td style="padding:10px 16px; font-weight:bold;">Package</td><td style="padding:10px 16px;">₹${package_lpa || 0} LPA</td></tr>
                        <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">Min CGPA</td><td style="padding:10px 16px;">${cgpa_requirement || 0}</td></tr>
                        <tr><td style="padding:10px 16px; font-weight:bold;">Department</td><td style="padding:10px 16px;">${department || 'All Departments'}</td></tr>
                        <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">Vacancies</td><td style="padding:10px 16px;">${vacancies || 1}</td></tr>
                    </table>
                    <p>Log in to the admin dashboard to approve or reject this posting.</p>
                `,
                socketEvent: 'notification',
                socketData: { type: 'new_job_posting', jobId: result.insertId }
            });
        }

        res.status(201).json({ message: 'Job posted successfully. Pending admin approval.', jobId: result.insertId });
    } catch (err) {
        console.error('Post job error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/companies/jobs — list own jobs
router.get('/jobs', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM jobs WHERE company_id = ? ORDER BY created_at DESC',
            [req.user.id]
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/companies/jobs/:id/applicants — view applicants for a job
router.get('/jobs/:id/applicants', async (req, res) => {
    try {
        // Verify job belongs to this company
        const [jobs] = await db.query('SELECT id FROM jobs WHERE id = ? AND company_id = ?', [req.params.id, req.user.id]);
        if (jobs.length === 0) {
            return res.status(404).json({ error: 'Job not found.' });
        }

        const [rows] = await db.query(`
            SELECT a.id as application_id, a.status, a.applied_at, a.interview_date,
                   s.id as student_id, s.name, s.email, s.department, s.cgpa, 
                   s.marks_10th, s.marks_12th, s.phone, s.resume_path
            FROM applications a
            JOIN students s ON a.student_id = s.id
            WHERE a.job_id = ?
            ORDER BY a.applied_at DESC
        `, [req.params.id]);

        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ══════════════════════════════════════════════════════════════
// PUT /api/companies/applications/:id/status — Update application status
//
// REAL-TIME + EMAIL NOTIFICATION FLOW:
//   1. Company changes status via dropdown
//   2. DB update: applications.status = new_status
//   3. If 'selected': students.is_placed = 1
//   4. notificationService.notify() sends:
//      a. DB notification for the student
//      b. Socket push → student sees toast + badge update instantly
//      c. Email with personalized content based on status:
//         - shortlisted: prep tips + interview date
//         - selected: celebration + next steps
//         - rejected: reason + encouragement
// ══════════════════════════════════════════════════════════════
router.put('/applications/:id/status', async (req, res) => {
    try {
        const { status, rejection_reason, interview_date } = req.body;
        if (!['pending', 'shortlisted', 'selected', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status.' });
        }

        // Verify application belongs to company's job
        const [apps] = await db.query(`
            SELECT a.*, j.company_id, j.role as job_role
            FROM applications a
            JOIN jobs j ON a.job_id = j.id
            WHERE a.id = ? AND j.company_id = ?
        `, [req.params.id, req.user.id]);

        if (apps.length === 0) {
            return res.status(404).json({ error: 'Application not found.' });
        }

        // ── DATABASE: Update application status ───────────────
        await db.query('UPDATE applications SET status = ?, rejection_reason = ?, interview_date = ? WHERE id = ?', 
            [status, rejection_reason || null, interview_date || null, req.params.id]);

        // If selected, mark student as placed
        if (status === 'selected') {
            await db.query('UPDATE students SET is_placed = 1 WHERE id = ?', [apps[0].student_id]);
        }

        // ── Fetch student details for email ───────────────────
        const [studentRows] = await db.query('SELECT name, email FROM students WHERE id = ?', [apps[0].student_id]);
        const studentEmail = studentRows.length > 0 ? studentRows[0].email : null;
        const studentName = studentRows.length > 0 ? studentRows[0].name : 'Student';

        // Get company name for the email
        const [companyRows] = await db.query('SELECT company_name FROM companies WHERE id = ?', [req.user.id]);
        const companyName = companyRows.length > 0 ? companyRows[0].company_name : 'Company';

        // ── Build personalized notification messages ──────────
        let dateMsg = interview_date ? ` scheduled for ${interview_date}` : '';
        const statusMessages = {
            shortlisted: `You have been shortlisted for "${apps[0].job_role}"! Prepare for the next round${dateMsg}.`,
            selected: `🎉 Congratulations! You have been selected for "${apps[0].job_role}"!${dateMsg}`,
            rejected: `Your application for "${apps[0].job_role}" was rejected.${rejection_reason ? ' Reason: ' + rejection_reason : ' Keep trying!'}`,
            pending: `Your application for "${apps[0].job_role}" status has been reset to pending.`
        };

        // ── Build personalized email HTML ─────────────────────
        const emailTemplates = {
            shortlisted: `
                <p>Hi <strong>${studentName}</strong>,</p>
                <p>Great news! You have been <strong style="color:#3B82F6;">shortlisted</strong> for the <strong>${apps[0].job_role}</strong> position at <strong>${companyName}</strong>! 🎯</p>
                ${interview_date ? `<p style="background:#EFF6FF; padding:12px 16px; border-radius:8px; border-left:4px solid #3B82F6;">📅 <strong>Interview Date:</strong> ${interview_date}</p>` : ''}
                <p><strong>Preparation Tips:</strong></p>
                <ul>
                    <li>Review the job description and required skills</li>
                    <li>Prepare for technical and HR questions</li>
                    <li>Keep your resume updated</li>
                    <li>Research about ${companyName}</li>
                </ul>
                <p>Best of luck! 🍀<br/>— The PlaceMe Team</p>
            `,
            selected: `
                <p>Hi <strong>${studentName}</strong>,</p>
                <p>🎉🎊 <strong style="color:#10B981; font-size:18px;">CONGRATULATIONS!</strong></p>
                <p>We are thrilled to inform you that you have been <strong style="color:#10B981;">SELECTED</strong> for the <strong>${apps[0].job_role}</strong> position at <strong>${companyName}</strong>!</p>
                ${interview_date ? `<p style="background:#ECFDF5; padding:12px 16px; border-radius:8px; border-left:4px solid #10B981;">📅 <strong>Next Steps:</strong> ${interview_date}</p>` : ''}
                <p>This is a major achievement. Your hard work has paid off!</p>
                <p>Your placement status has been updated in the portal. The placement cell will coordinate the next steps.</p>
                <p>Congratulations once again! 🎓✨<br/>— The PlaceMe Team</p>
            `,
            rejected: `
                <p>Hi <strong>${studentName}</strong>,</p>
                <p>We regret to inform you that your application for <strong>${apps[0].job_role}</strong> at <strong>${companyName}</strong> was not successful this time.</p>
                ${rejection_reason ? `<p style="background:#FEF2F2; padding:12px 16px; border-radius:8px; border-left:4px solid #EF4444;"><strong>Reason:</strong> ${rejection_reason}</p>` : ''}
                <p>Don't be disheartened! Here's what you can do:</p>
                <ul>
                    <li>📊 Work on improving your skills</li>
                    <li>💼 Apply for other eligible positions</li>
                    <li>🤖 Ask our AI Career Assistant for personalized advice</li>
                </ul>
                <p>Keep going — the right opportunity is waiting for you! 💪<br/>— The PlaceMe Team</p>
            `,
            pending: `
                <p>Hi <strong>${studentName}</strong>,</p>
                <p>Your application status for <strong>${apps[0].job_role}</strong> at <strong>${companyName}</strong> has been reset to <strong>pending</strong>.</p>
                <p>You will be notified when there are further updates.</p>
                <p>— The PlaceMe Team</p>
            `
        };

        // ── REAL-TIME: Notify student (DB + Socket + Email) ───
        await notify({
            userId: apps[0].student_id,
            role: 'student',
            message: statusMessages[status],
            emailTo: studentEmail,
            emailSubject: status === 'selected'
                ? `🎉 Congratulations! Selected for ${apps[0].job_role} at ${companyName}`
                : `Application Update: ${apps[0].job_role} at ${companyName}`,
            emailHtml: emailTemplates[status],
            socketEvent: 'notification',
            socketData: { type: 'application_status_change', status, applicationId: parseInt(req.params.id) }
        });

        res.json({ message: 'Application status updated successfully.' });
    } catch (err) {
        console.error('Update status error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/companies/applications — view ALL applications for the company
router.get('/applications', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT a.id as application_id, a.status, a.applied_at,
                   s.id as student_id, s.name, s.email, s.department, s.cgpa, 
                   s.marks_10th, s.marks_12th, s.phone, s.resume_path,
                   j.role as job_role, j.id as job_id
            FROM applications a
            JOIN students s ON a.student_id = s.id
            JOIN jobs j ON a.job_id = j.id
            WHERE j.company_id = ?
            ORDER BY a.applied_at DESC
        `, [req.user.id]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

module.exports = router;
