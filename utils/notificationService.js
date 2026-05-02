/**
 * ══════════════════════════════════════════════════════════════
 * UNIFIED NOTIFICATION SERVICE — Central Hub
 *
 * PURPOSE:
 *   Single entry point for ALL notification dispatching.
 *   Every route calls notify() instead of raw DB inserts.
 *
 * NOTIFICATION FLOW (executed in parallel):
 *   1. DATABASE: INSERT INTO notifications → permanent record
 *   2. SOCKET:   socketManager.emitToUser() → instant push to browser
 *   3. EMAIL:    emailService.sendMail() → real email to inbox
 *
 * DESIGN DECISIONS:
 *   - Email/socket failures are non-blocking (fire-and-forget)
 *   - DB insert is the source of truth (always awaited)
 *   - All three channels are triggered from a single function call
 *   - Routes never need to import socket/email directly
 *
 * USAGE IN ROUTES:
 *   const { notify } = require('../utils/notificationService');
 *   await notify({
 *     userId: 5,
 *     role: 'student',
 *     message: 'You have been shortlisted!',
 *     emailTo: 'student@email.com',
 *     emailSubject: 'Shortlisted for Software Developer',
 *     emailHtml: '<p>Congratulations! You have been shortlisted...</p>'
 *   });
 * ══════════════════════════════════════════════════════════════
 */

const db = require('../database/db');
const socketManager = require('./socketManager');
const emailService = require('./emailService');

/**
 * Dispatch a notification across all three channels:
 * Database (persistent) + Socket.IO (real-time) + Email (inbox delivery)
 *
 * @param {object} options
 * @param {number} options.userId - Target user's DB ID
 * @param {string} options.role - Target user's role (student/company/admin)
 * @param {string} options.message - Notification text (stored in DB, shown in UI)
 * @param {string} [options.emailTo] - Recipient email address (skipped if empty)
 * @param {string} [options.emailSubject] - Email subject line
 * @param {string} [options.emailHtml] - HTML email body content
 * @param {string} [options.socketEvent] - Custom socket event name (default: 'notification')
 * @param {object} [options.socketData] - Extra data to send via socket (merged with message)
 */
async function notify({
    userId,
    role,
    message,
    emailTo = null,
    emailSubject = null,
    emailHtml = null,
    socketEvent = 'notification',
    socketData = {}
}) {
    // ── Step 1: DATABASE INSERT (source of truth) ─────────────
    // This is always awaited — it's the permanent record
    try {
        await db.query(
            'INSERT INTO notifications (user_id, user_role, message) VALUES (?, ?, ?)',
            [userId, role, message]
        );
    } catch (err) {
        console.error(`❌ [DB] Failed to insert notification for ${role}:${userId}:`, err.message);
        // Don't return — still try socket and email
    }

    // ── Step 2: SOCKET.IO PUSH (real-time browser update) ─────
    // Fire-and-forget: emits instantly to connected client
    try {
        socketManager.emitToUser(userId, role, socketEvent, {
            message,
            timestamp: new Date().toISOString(),
            ...socketData
        });
    } catch (err) {
        console.error(`❌ [Socket] Failed to emit to ${role}:${userId}:`, err.message);
    }

    // ── Step 3: EMAIL DELIVERY (inbox notification) ───────────
    // Fire-and-forget: non-blocking, failure won't affect the response
    if (emailTo && emailSubject) {
        // Don't await — let it run in background
        emailService.sendMail({
            to: emailTo,
            subject: emailSubject,
            html: emailHtml || `<p>${message}</p>`
        }).catch(err => {
            console.error(`❌ [Email] Failed to send to ${emailTo}:`, err.message);
        });
    }
}

/**
 * Broadcast a notification to ALL users of a specific role.
 * Useful for announcements—sends socket broadcast but skips individual emails.
 *
 * @param {string} role - Target role (student/company/admin)
 * @param {string} event - Socket event name
 * @param {object} data - Payload data
 */
function broadcast(role, event, data) {
    try {
        socketManager.emitToRole(role, event, {
            ...data,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error(`❌ [Broadcast] Failed to broadcast to role ${role}:`, err.message);
    }
}

/**
 * Broadcast to ALL connected clients regardless of role.
 * @param {string} event - Socket event name
 * @param {object} data - Payload
 */
function broadcastAll(event, data) {
    try {
        socketManager.emitToAll(event, {
            ...data,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error(`❌ [BroadcastAll] Failed:`, err.message);
    }
}

module.exports = { notify, broadcast, broadcastAll };
