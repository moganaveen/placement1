/**
 * ══════════════════════════════════════════════════════════════
 * SUPPORT ROUTES — Student Ticket Submission, Admin Reply
 *
 * REAL-TIME DATA FLOW (Ticket Reply):
 *   1. Admin writes reply → PUT /api/support/tickets/:id/reply
 *   2. UPDATE support_tickets SET admin_reply = ?, status = 'closed'
 *   3. notificationService.notify() triggers:
 *      a. DB: notification row for the student
 *      b. Socket: instant push to student dashboard
 *      c. Email: real email with the admin's response
 *   4. Student sees the ticket update instantly + gets email
 *
 * EMAIL NOTIFICATION FLOW:
 *   - Ticket submitted → admin gets notification (DB + Socket)
 *   - Ticket replied   → student gets personalized email with response
 * ══════════════════════════════════════════════════════════════
 */

const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const { notify } = require('../utils/notificationService');

// ============ STUDENT SUPPORT ROUTES ============

// POST /api/support/tickets — Create a new ticket
router.post('/tickets', verifyToken, requireRole('student'), async (req, res) => {
    try {
        const { subject, message } = req.body;
        if (!subject || !message) {
            return res.status(400).json({ error: 'Subject and message are required.' });
        }

        await db.query(
            'INSERT INTO support_tickets (student_id, subject, message) VALUES (?, ?, ?)',
            [req.user.id, subject, message]
        );

        // ── REAL-TIME: Notify admin about new support ticket ──
        const [admins] = await db.query('SELECT id, email FROM admins LIMIT 1');
        const [studentRows] = await db.query('SELECT name, email, department FROM students WHERE id = ?', [req.user.id]);
        const studentName = studentRows.length > 0 ? studentRows[0].name : 'Student';

        if (admins.length > 0) {
            await notify({
                userId: admins[0].id,
                role: 'admin',
                message: `New support ticket from ${studentName}: "${subject}"`,
                emailTo: admins[0].email,
                emailSubject: `Support Ticket: ${subject}`,
                emailHtml: `
                    <p>A new support ticket has been submitted:</p>
                    <table style="border-collapse:collapse; margin:16px 0; width:100%;">
                        <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">From</td><td style="padding:10px 16px;">${studentName} (${studentRows[0]?.department || 'N/A'})</td></tr>
                        <tr><td style="padding:10px 16px; font-weight:bold;">Subject</td><td style="padding:10px 16px;">${subject}</td></tr>
                        <tr style="background:#f9fafb;"><td style="padding:10px 16px; font-weight:bold;">Message</td><td style="padding:10px 16px;">${message}</td></tr>
                    </table>
                    <p>Log in to the admin dashboard to respond.</p>
                `,
                socketEvent: 'notification',
                socketData: { type: 'support_ticket' }
            });
        }

        res.status(201).json({ message: 'Ticket submitted successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// GET /api/support/tickets/student — List own tickets
router.get('/tickets/student', verifyToken, requireRole('student'), async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM support_tickets WHERE student_id = ? ORDER BY created_at DESC',
            [req.user.id]
        );
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ============ ADMIN SUPPORT ROUTES ============

// GET /api/support/tickets/admin — View all tickets
router.get('/tickets/admin', verifyToken, requireRole('admin'), async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT t.*, s.name as student_name, s.email as student_email, s.department
            FROM support_tickets t
            JOIN students s ON t.student_id = s.id
            ORDER BY t.created_at DESC
        `);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

// ══════════════════════════════════════════════════════════════
// PUT /api/support/tickets/:id/reply — Admin reply and close
//
// REAL-TIME + EMAIL FLOW:
//   Admin replies → student gets DB + Socket + Email with response
// ══════════════════════════════════════════════════════════════
router.put('/tickets/:id/reply', verifyToken, requireRole('admin'), async (req, res) => {
    try {
        const { reply } = req.body;
        if (!reply) return res.status(400).json({ error: 'Reply message is required.' });

        await db.query(
            'UPDATE support_tickets SET admin_reply = ?, status = "closed", updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [reply, req.params.id]
        );

        // Fetch ticket and student details for notification
        const [tickets] = await db.query(`
            SELECT t.student_id, t.subject, t.message, s.name as student_name, s.email as student_email
            FROM support_tickets t
            JOIN students s ON t.student_id = s.id
            WHERE t.id = ?
        `, [req.params.id]);

        if (tickets.length > 0) {
            const ticket = tickets[0];

            // ── REAL-TIME: Notify student (DB + Socket + Email) ──
            await notify({
                userId: ticket.student_id,
                role: 'student',
                message: `Support Ticket Update: Your ticket "${ticket.subject}" has been resolved. Check the Helpdesk for the admin response.`,
                emailTo: ticket.student_email,
                emailSubject: `Support Ticket Resolved: ${ticket.subject}`,
                emailHtml: `
                    <p>Hi <strong>${ticket.student_name}</strong>,</p>
                    <p>Your support ticket has been reviewed and resolved by the placement administrator:</p>
                    <div style="background:#f9fafb; padding:16px; border-radius:8px; margin:16px 0;">
                        <p style="font-weight:bold; color:#6C63FF; margin:0 0 8px;">Your Question:</p>
                        <p style="margin:0; color:#374151;">${ticket.message}</p>
                    </div>
                    <div style="background:#EFF6FF; padding:16px; border-radius:8px; border-left:4px solid #6C63FF; margin:16px 0;">
                        <p style="font-weight:bold; color:#6C63FF; margin:0 0 8px;">Admin Response:</p>
                        <p style="margin:0; color:#374151;">${reply}</p>
                    </div>
                    <p>If you need further assistance, submit a new ticket from the Helpdesk.</p>
                    <p>— The PlaceMe Team</p>
                `,
                socketEvent: 'notification',
                socketData: { type: 'support_reply', ticketId: parseInt(req.params.id) }
            });
        }

        res.json({ message: 'Ticket resolved and reply sent.' });
    } catch (err) {
        res.status(500).json({ error: 'Server error.' });
    }
});

module.exports = router;
