/**
 * ══════════════════════════════════════════════════════════════
 * AUTH ROUTES — Login, Registration, Token Verification
 *
 * API CONNECTION FLOW:
 *   POST /api/auth/login         → Validates credentials → Returns JWT
 *   POST /api/auth/register/student → Creates student → Sends welcome email
 *   POST /api/auth/register/company → Creates company → Notifies admin (DB+Socket+Email)
 *   GET  /api/auth/me            → Returns current user from JWT
 *
 * REAL-TIME DATA FLOW (Registration):
 *   1. New company registers → row inserted in companies table
 *   2. notificationService.notify() triggers:
 *      a. DB: notification row for admin
 *      b. Socket: instant push to admin dashboard
 *      c. Email: real email sent to admin's inbox
 *   3. Admin sees the notification immediately without page refresh
 *
 * EMAIL NOTIFICATION FLOW (Registration):
 *   - Student registers → welcome email to student
 *   - Company registers → alert email to admin + confirmation to company
 * ══════════════════════════════════════════════════════════════
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../database/db');
const { verifyToken } = require('../middleware/auth');
const { notify } = require('../utils/notificationService');
const emailService = require('../utils/emailService');

const JWT_SECRET = process.env.JWT_SECRET || 'placement_portal_secret';

// Initialize OTP Table
db.query(`CREATE TABLE IF NOT EXISTS otp_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    otp_code TEXT NOT NULL,
    payload TEXT NOT NULL,
    role TEXT NOT NULL,
    expires_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)`).catch(err => console.error('Failed to init otp_codes:', err));

// POST /api/auth/login
router.post('/login', async (req, res) => {
    try {
        const { email, password, role } = req.body;

        if (!email || !password || !role) {
            return res.status(400).json({ error: 'Email, password, and role are required.' });
        }

        let table, idField;
        switch (role) {
            case 'admin':
                table = 'admins'; idField = 'id'; break;
            case 'student':
                table = 'students'; idField = 'id'; break;
            case 'company':
                table = 'companies'; idField = 'id'; break;
            default:
                return res.status(400).json({ error: 'Invalid role.' });
        }

        const [rows] = await db.query(`SELECT * FROM ${table} WHERE email = ?`, [email]);
        if (rows.length === 0) {
            return res.status(401).json({ error: 'Invalid email or password.' });
        }

        const user = rows[0];
        const validPassword = await bcrypt.compare(password, user.password);
        if (!validPassword) {
            return res.status(401).json({ error: 'Invalid email or password.' });
        }

        // Check verification for students & companies
        if (role === 'company' && !user.is_verified) {
            return res.status(403).json({ error: 'Your company account is pending verification by admin.' });
        }

        const token = jwt.sign(
            { id: user[idField], role, email: user.email },
            JWT_SECRET,
            { expiresIn: '24h' }
        );

        // Remove password from response
        delete user.password;

        res.json({
            message: 'Login successful',
            token,
            user: { ...user, role }
        });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'Server error during login.' });
    }
});

// POST /api/auth/register/student
router.post('/register/student', async (req, res) => {
    try {
        const { name, email, password, department, cgpa, marks_10th, marks_12th, phone } = req.body;

        if (!name || !email || !password || !department) {
            return res.status(400).json({ error: 'Name, email, password, and department are required.' });
        }

        // Check if email already exists across all tables
        const [existing] = await db.query(
            'SELECT id FROM students WHERE email = ? UNION SELECT id FROM admins WHERE email = ? UNION SELECT id FROM companies WHERE email = ?',
            [email, email, email]
        );
        if (existing.length > 0) {
            return res.status(409).json({ error: 'Email already registered.' });
        }

        // ── GENERATE OTP ──
        const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
        
        // Clean up any old OTPs for this email to prevent spam
        await db.query('DELETE FROM otp_codes WHERE email = ?', [email]);
        
        // Save payload temporarily
        const reqPayload = JSON.stringify(req.body);
        await db.query(
            'INSERT INTO otp_codes (email, otp_code, payload, role) VALUES (?, ?, ?, ?)',
            [email, otpCode, reqPayload, 'student']
        );

        // Email the OTP
        emailService.sendMail({
            to: email,
            subject: `${otpCode} is your PlaceMe Verification Code`,
            html: `
                <p>Hi <strong>${name}</strong>,</p>
                <p>Thank you for registering on PlaceMe Portal!</p>
                <h2>Your verification code is: <strong>${otpCode}</strong></h2>
                <p>Please enter this code in the registration window to verify your email and complete your account creation.</p>
            `
        }).catch(err => console.error('OTP email failed:', err.message));

        res.status(202).json({
            message: 'OTP sent to your email. Please verify to continue.',
            email: email,
            role: 'student'
        });
    } catch (err) {
        console.error('Student registration error:', err);
        res.status(500).json({ error: 'Server error during registration.' });
    }
});

// POST /api/auth/register/company
router.post('/register/company', async (req, res) => {
    try {
        const { company_name, email, password, website, description } = req.body;

        if (!company_name || !email || !password) {
            return res.status(400).json({ error: 'Company name, email, and password are required.' });
        }

        const [existing] = await db.query(
            'SELECT id FROM companies WHERE email = ? UNION SELECT id FROM admins WHERE email = ? UNION SELECT id FROM students WHERE email = ?',
            [email, email, email]
        );
        if (existing.length > 0) {
            return res.status(409).json({ error: 'Email already registered.' });
        }

        // ── GENERATE OTP ──
        const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
        
        await db.query('DELETE FROM otp_codes WHERE email = ?', [email]);
        
        const reqPayload = JSON.stringify(req.body);
        await db.query(
            'INSERT INTO otp_codes (email, otp_code, payload, role) VALUES (?, ?, ?, ?)',
            [email, otpCode, reqPayload, 'company']
        );

        // Email the OTP
        emailService.sendMail({
            to: email,
            subject: `${otpCode} is your PlaceMe Verification Code`,
            html: `
                <p>Hi <strong>${company_name}</strong>,</p>
                <p>Thank you for registering your company on PlaceMe Portal!</p>
                <h2>Your verification code is: <strong>${otpCode}</strong></h2>
                <p>Please enter this code in the registration window to verify your corporate email and apply for admin verification.</p>
            `
        }).catch(err => console.error('OTP email failed:', err.message));

        res.status(202).json({
            message: 'OTP sent to your email. Please verify to continue.',
            email: email,
            role: 'company'
        });
    } catch (err) {
        console.error('Company registration error:', err);
        res.status(500).json({ error: 'Server error during registration.' });
    }
});

// GET /api/auth/me — get current user from token
router.get('/me', verifyToken, async (req, res) => {
    try {
        let table;
        switch (req.user.role) {
            case 'admin': table = 'admins'; break;
            case 'student': table = 'students'; break;
            case 'company': table = 'companies'; break;
        }

        const [rows] = await db.query(`SELECT * FROM ${table} WHERE id = ?`, [req.user.id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const user = rows[0];
        delete user.password;
        res.json({ ...user, role: req.user.role });
    } catch (err) {
        console.error('Get user error:', err);
        res.status(500).json({ error: 'Server error.' });
    }
});

// POST /api/auth/verify-otp
router.post('/verify-otp', async (req, res) => {
    try {
        const { email, otp } = req.body;

        if (!email || !otp) {
            return res.status(400).json({ error: 'Email and OTP are required.' });
        }

        // Check against otp_codes table
        const [rows] = await db.query('SELECT * FROM otp_codes WHERE email = ? AND otp_code = ?', [email, otp]);
        if (rows.length === 0) {
            return res.status(401).json({ error: 'Invalid or expired OTP.' });
        }

        const record = rows[0];
        const payload = JSON.parse(record.payload);
        const rawPassword = payload.password;
        const hashedPassword = await bcrypt.hash(rawPassword, 10);

        let resultId, responseData, token;

        if (record.role === 'student') {
            const [insertResult] = await db.query(
                'INSERT INTO students (name, email, password, department, cgpa, marks_10th, marks_12th, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [payload.name, email, hashedPassword, payload.department, payload.cgpa || 0, payload.marks_10th || 0, payload.marks_12th || 0, payload.phone || null]
            );
            resultId = insertResult.insertId;

            emailService.sendMail({
                to: email, subject: 'Welcome to PlaceMe Portal!',
                html: `<p>Hi <strong>${payload.name}</strong>,</p><p>Welcome to PlaceMe — your college placement portal! 🎉</p>`
            }).catch(console.error);

            token = jwt.sign({ id: resultId, role: 'student', email }, JWT_SECRET, { expiresIn: '24h' });
            responseData = { message: 'Verification successful. Welcome!', token, user: { id: resultId, name: payload.name, email, role: 'student' } };

        } else if (record.role === 'company') {
            const [insertResult] = await db.query(
                'INSERT INTO companies (company_name, email, password, website, description) VALUES (?, ?, ?, ?, ?)',
                [payload.company_name, email, hashedPassword, payload.website || null, payload.description || null]
            );
            resultId = insertResult.insertId;

            // Notify Admin
            const [admins] = await db.query('SELECT id, email FROM admins LIMIT 1');
            if (admins.length > 0) {
                await notify({
                    userId: admins[0].id, role: 'admin',
                    message: `New company "${payload.company_name}" has verified their email and is pending admin approval.`,
                    socketEvent: 'notification', socketData: { type: 'company_registration' }
                });
            }

            emailService.sendMail({
                to: email, subject: 'Email Verified — Pending Admin Approval',
                html: `<p>Hi <strong>${payload.company_name}</strong>,</p><p>Your email has been verified! Your account is currently <strong>pending verification</strong> by our placement administrator.</p>`
            }).catch(console.error);

            responseData = { message: 'Email verified successfully! Pending admin verification before login.', user: { id: resultId, company_name: payload.company_name, email, role: 'company' } };
        }

        // Clean up OTP record
        await db.query('DELETE FROM otp_codes WHERE email = ?', [email]);

        res.status(201).json(responseData);
    } catch (err) {
        console.error('OTP Verification error:', err);
        res.status(500).json({ error: 'Server error during OTP verification.' });
    }
});

module.exports = router;
