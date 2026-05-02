/**
 * ══════════════════════════════════════════════════════════════
 * STUDENT ROUTES — Profile, Resume, Jobs, Applications, AI Chatbot
 *
 * DATABASE CONNECTION FLOW:
 *   All routes use require('../database/db') which returns a
 *   pool-like interface wrapping better-sqlite3. Queries run
 *   synchronously under the hood but are wrapped in async for
 *   compatibility. WAL mode is enabled for concurrent reads.
 *
 * REAL-TIME DATA FLOW (Job Application):
 *   1. Student clicks "Apply Now" → POST /api/students/apply/:jobId
 *   2. Route validates eligibility (CGPA, placement status, duplicates)
 *   3. INSERT INTO applications → permanent DB record
 *   4. notificationService.notify() triggers 3 channels:
 *      a. DB: notification row for the company
 *      b. Socket: instant push to company dashboard
 *      c. Email: real email to company HR's inbox
 *   5. Company sees new applicant instantly without page refresh
 *
 * API CONNECTION FLOW:
 *   GET  /api/students/profile       → Fetch student's own profile
 *   PUT  /api/students/profile       → Update profile fields
 *   POST /api/students/resume        → Upload resume file (multer)
 *   GET  /api/students/eligible-jobs → Jobs matching CGPA & department
 *   POST /api/students/apply/:jobId  → Submit application + notify company
 *   GET  /api/students/applications  → Track all application statuses
 *   GET  /api/students/stats         → Aggregated status counts for chart
 *   POST /api/students/ai/chatbot    → AI career assistant (Gemini)
 * ══════════════════════════════════════════════════════════════
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const db = require('../database/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const aiService = require('../utils/aiService');
const { notify, broadcast } = require('../utils/notificationService');
const fs = require('fs');

// Multer config for resume uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', 'uploads')),
    filename: (req, file, cb) => {
        const uniqueName = `resume_${req.user.id}_${Date.now()}${path.extname(file.originalname)}`;
        cb(null, uniqueName);
    }
});
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    fileFilter: (req, file, cb) => {
        const allowed = ['.pdf', '.doc', '.docx'];
        const ext = path.extname(file.originalname).toLowerCase();
        if (allowed.includes(ext)) {
            cb(null, true);
        } else {
            cb(new Error('Only PDF, DOC, DOCX files are allowed'));
        }
    }
});

// All student routes require authentication
router.use(verifyToken, requireRole('student'));

// GET /api/students/profile
router.get('/profile', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT id, name, email, department, cgpa, marks_10th, marks_12th, phone, resume_path, is_verified, is_placed, created_at FROM students WHERE id = ?',
            [req.user.id]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Student not found.' });
        res.json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// PUT /api/students/profile
router.put('/profile', async (req, res) => {
    try {
        const { name, department, cgpa, marks_10th, marks_12th, phone } = req.body;
        await db.query(
            'UPDATE students SET name=?, department=?, cgpa=?, marks_10th=?, marks_12th=?, phone=? WHERE id=?',
            [name, department, cgpa, marks_10th, marks_12th, phone, req.user.id]
        );
        res.json({ message: 'Profile updated successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// POST /api/students/resume — upload resume
router.post('/resume', upload.single('resume'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded.' });
        }
        const resumePath = `/uploads/${req.file.filename}`;
        await db.query('UPDATE students SET resume_path = ? WHERE id = ?', [resumePath, req.user.id]);
        res.json({ message: 'Resume uploaded successfully.', resume_path: resumePath });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/students/eligible-jobs — filtered by CGPA & department
router.get('/eligible-jobs', async (req, res) => {
    try {
        // Get student's CGPA and department from DB
        const [students] = await db.query('SELECT cgpa, department, is_placed FROM students WHERE id = ?', [req.user.id]);
        if (students.length === 0) return res.status(404).json({ error: 'Student not found.' });

        const student = students[0];

        // If placed, no more jobs
        if (student.is_placed) {
            return res.json([]);
        }

        // Get eligible jobs:
        // 1. Job is approved
        // 2. Last date hasn't passed
        // 3. Student CGPA >= job requirement
        // 4. Department matches (or job has no department restriction)
        const [jobs] = await db.query(`
            SELECT j.*, c.company_name, c.website as company_website,
                   (SELECT COUNT(*) FROM applications WHERE job_id = j.id AND student_id = ?) as already_applied
            FROM jobs j
            JOIN companies c ON j.company_id = c.id
            WHERE j.is_approved = 1
              AND (j.last_date IS NULL OR j.last_date >= CURDATE())
              AND j.cgpa_requirement <= ?
              AND (j.department IS NULL OR j.department = '' OR FIND_IN_SET(?, j.department) > 0)
            ORDER BY j.created_at DESC
        `, [req.user.id, student.cgpa, student.department]);

        res.json(jobs);
    } catch (err) {
        console.error('Eligible jobs error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// ══════════════════════════════════════════════════════════════
// POST /api/students/apply/:jobId
//
// REAL-TIME NOTIFICATION FLOW:
//   Student applies → notify company via DB + Socket + Email
//   The company dashboard updates instantly with a toast
//   and the applicants list refreshes in real time.
// ══════════════════════════════════════════════════════════════
router.post('/apply/:jobId', async (req, res) => {
    try {
        const jobId = req.params.jobId;

        // Check if student is placed
        const [students] = await db.query('SELECT name, email, is_placed, cgpa, department FROM students WHERE id = ?', [req.user.id]);
        if (students[0].is_placed) {
            return res.status(400).json({ error: 'You are already placed.' });
        }

        // Check if job exists and is eligible
        const [jobs] = await db.query('SELECT * FROM jobs WHERE id = ? AND is_approved = 1', [jobId]);
        if (jobs.length === 0) {
            return res.status(404).json({ error: 'Job not found or not approved.' });
        }

        const job = jobs[0];
        if (students[0].cgpa < job.cgpa_requirement) {
            return res.status(400).json({ error: 'You do not meet the CGPA requirement.' });
        }

        // Check already applied
        const [existing] = await db.query('SELECT id FROM applications WHERE student_id = ? AND job_id = ?', [req.user.id, jobId]);
        if (existing.length > 0) {
            return res.status(409).json({ error: 'Already applied for this job.' });
        }

        // ── DATABASE: Insert the application ──────────────────
        await db.query('INSERT INTO applications (student_id, job_id) VALUES (?, ?)', [req.user.id, jobId]);

        // ── Fetch company email for notification ──────────────
        const [company] = await db.query('SELECT email, company_name FROM companies WHERE id = ?', [job.company_id]);
        const companyEmail = company.length > 0 ? company[0].email : null;
        const studentName = students[0].name;

        // ── REAL-TIME: Notify company (DB + Socket + Email) ───
        await notify({
            userId: job.company_id,
            role: 'company',
            message: `${studentName} has applied for the "${job.role}" position.`,
            emailTo: companyEmail,
            emailSubject: `New Application: ${studentName} for ${job.role}`,
            emailHtml: `
                <p>A new student has applied for your job posting:</p>
                <table style="border-collapse:collapse; margin:16px 0; width:100%;">
                    <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">Student</td><td style="padding:10px 16px;">${studentName}</td></tr>
                    <tr><td style="padding:10px 16px; font-weight:bold;">Department</td><td style="padding:10px 16px;">${students[0].department}</td></tr>
                    <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">CGPA</td><td style="padding:10px 16px;">${students[0].cgpa}</td></tr>
                    <tr><td style="padding:10px 16px; font-weight:bold;">Position</td><td style="padding:10px 16px;">${job.role}</td></tr>
                    <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">Package</td><td style="padding:10px 16px;">₹${job.package_lpa} LPA</td></tr>
                </table>
                <p>Log in to your company dashboard to review this application.</p>
            `,
            socketEvent: 'notification',
            socketData: { type: 'new_application', jobId: job.id }
        });

        res.status(201).json({ message: 'Application submitted successfully.' });
    } catch (err) {
        console.error('Apply error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/students/applications — track application status
router.get('/applications', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT a.*, j.role as job_role, j.package_lpa, j.description as job_description,
                   c.company_name, c.website as company_website
            FROM applications a
            JOIN jobs j ON a.job_id = j.id
            JOIN companies c ON j.company_id = c.id
            WHERE a.student_id = ?
            ORDER BY a.applied_at DESC
        `, [req.user.id]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/students/stats — for analytics chart
router.get('/stats', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT status, COUNT(*) as count 
            FROM applications 
            WHERE student_id = ? 
            GROUP BY status
        `, [req.user.id]);
        
        // Format data for easier frontend consumption
        const stats = {
            pending: 0,
            shortlisted: 0,
            selected: 0,
            rejected: 0
        };
        
        rows.forEach(r => {
            if (stats.hasOwnProperty(r.status)) {
                stats[r.status] = r.count;
            }
        });

        res.json(stats);
    } catch (err) {
        console.error('Stats error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});


// POST /api/students/ai/chatbot
router.post('/ai/chatbot', async (req, res) => {
    try {
        const { message } = req.body;
        const studentId = req.user.id;

        // 1. Fetch Student Profile
        const [students] = await db.query('SELECT name, department, cgpa FROM students WHERE id = ?', [studentId]);
        const student = students[0];

        // 2. Fetch Eligible Jobs (Simplified logic from eligible-jobs route)
        const [eligibleJobs] = await db.query(`
            SELECT j.role, c.company_name, j.package_lpa 
            FROM jobs j 
            JOIN companies c ON j.company_id = c.id
            WHERE j.is_approved = 1 
              AND j.cgpa_requirement <= ?
              AND (j.department IS NULL OR j.department = '' OR FIND_IN_SET(?, j.department) > 0)
            LIMIT 5
        `, [student.cgpa, student.department]);

        // 3. Fetch Applications
        const [applications] = await db.query(`
            SELECT a.status, a.rejection_reason, a.interview_date, c.company_name
            FROM applications a
            JOIN jobs j ON a.job_id = j.id
            JOIN companies c ON j.company_id = c.id
            WHERE a.student_id = ?
        `, [studentId]);

        const reply = await aiService.getChatResponse({ student, eligibleJobs, applications }, message);
        res.json({ reply });
    } catch (err) {
        console.error('Chatbot route error:', err);
        res.status(500).json({ error: 'Failed to generate AI response.' });
    }
});

module.exports = router;
