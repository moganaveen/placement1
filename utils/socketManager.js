/**
 * ══════════════════════════════════════════════════════════════
 * SOCKET CONNECTION FLOW:
 *   1. Client loads dashboard page → socket-client.js connects
 *      to the server via WebSocket (ws://) with JWT token
 *   2. Server validates the JWT in the handshake middleware
 *   3. On successful auth, socket joins a private room:
 *      "student:5", "company:3", "admin:1" etc.
 *   4. Server can now push events to specific users via their room
 *   5. On disconnect, the socket leaves the room automatically
 *
 * ROOM STRUCTURE:
 *   - Each user gets a unique room: "{role}:{userId}"
 *   - Role-wide broadcasts use: "role:{role}" rooms
 *   - This allows both targeted and broadcast messaging
 * ══════════════════════════════════════════════════════════════
 */

const jwt = require('jsonwebtoken');
const JWT_SECRET = process.env.JWT_SECRET || 'placement_portal_secret';

let io = null;

/**
 * Initialize Socket.IO with the HTTP server.
 * Attaches JWT authentication middleware and connection handlers.
 * @param {http.Server} server - Node.js HTTP server instance
 * @returns {SocketIO.Server} The initialized Socket.IO server
 */
function init(server) {
    const { Server } = require('socket.io');

    // Create Socket.IO server with CORS enabled for all origins (dev-friendly)
    io = new Server(server, {
        cors: { origin: '*', methods: ['GET', 'POST'] },
        // Ping every 25 seconds, timeout after 60 seconds of silence
        pingInterval: 25000,
        pingTimeout: 60000
    });

    // ── Authentication Middleware ──────────────────────────────
    // Validates JWT token sent in the handshake query params.
    // Rejects connections with missing or invalid tokens.
    io.use((socket, next) => {
        const token = socket.handshake.auth.token || socket.handshake.query.token;
        if (!token) {
            return next(new Error('Authentication required — no token provided'));
        }
        try {
            const decoded = jwt.verify(token, JWT_SECRET);
            // Attach user info to the socket for later use
            socket.user = decoded; // { id, role, email }
            next();
        } catch (err) {
            return next(new Error('Invalid or expired token'));
        }
    });

    // ── Connection Handler ────────────────────────────────────
    io.on('connection', (socket) => {
        const { id, role, email } = socket.user;

        // Join the user's private room (e.g., "student:5")
        const userRoom = `${role}:${id}`;
        socket.join(userRoom);

        // Also join a role-wide room for broadcasts (e.g., "role:student")
        socket.join(`role:${role}`);

        console.log(`🔌 Socket connected: ${email} (${userRoom}) — Socket ID: ${socket.id}`);

        // Handle explicit disconnection
        socket.on('disconnect', (reason) => {
            console.log(`🔌 Socket disconnected: ${email} (${userRoom}) — Reason: ${reason}`);
        });

        // Handle client-side errors
        socket.on('error', (err) => {
            console.error(`🔌 Socket error for ${email}:`, err.message);
        });
    });

    console.log('✅ Socket.IO initialized with JWT authentication');
    return io;
}

/**
 * Emit an event to a specific user by their ID and role.
 * The user must be connected and in their private room.
 *
 * REAL-TIME DATA FLOW:
 *   notificationService.notify() → socketManager.emitToUser()
 *   → io.to("student:5").emit("notification", data)
 *   → Client receives event → UI auto-updates (toast + badge)
 *
 * @param {number} userId - Target user's database ID
 * @param {string} role - Target user's role (student/company/admin)
 * @param {string} event - Event name (e.g., "notification", "application_update")
 * @param {object} data - Payload to send
 */
function emitToUser(userId, role, event, data) {
    if (!io) {
        console.warn('⚠️ Socket.IO not initialized — cannot emit to user');
        return;
    }
    const room = `${role}:${userId}`;
    io.to(room).emit(event, data);
}

/**
 * Broadcast an event to ALL users of a specific role.
 * Useful for announcements, new job postings, etc.
 *
 * @param {string} role - Target role (student/company/admin)
 * @param {string} event - Event name
 * @param {object} data - Payload to broadcast
 */
function emitToRole(role, event, data) {
    if (!io) {
        console.warn('⚠️ Socket.IO not initialized — cannot emit to role');
        return;
    }
    io.to(`role:${role}`).emit(event, data);
}

/**
 * Broadcast an event to ALL connected clients.
 * @param {string} event - Event name
 * @param {object} data - Payload
 */
function emitToAll(event, data) {
    if (!io) return;
    io.emit(event, data);
}

/**
 * Get the raw Socket.IO server instance.
 * @returns {SocketIO.Server|null}
 */
function getIO() {
    return io;
}

module.exports = { init, emitToUser, emitToRole, emitToAll, getIO };
