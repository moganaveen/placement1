/**
 * ══════════════════════════════════════════════════════════════
 * COLLEGE PLACEMENT PORTAL — Main Server Entry Point
 *
 * SERVER ARCHITECTURE:
 *   1. Express.js handles REST API routes (HTTP request/response)
 *   2. Socket.IO runs on the SAME HTTP server for WebSocket connections
 *   3. Both share the same port — no separate WebSocket server needed
 *
 * STARTUP FLOW:
 *   a. Load environment variables from .env
 *   b. Initialize Express app + middleware (CORS, JSON, static)
 *   c. Mount API route handlers
 *   d. Create http.Server wrapping the Express app
 *   e. Initialize Socket.IO on the http.Server (with JWT auth)
 *   f. Initialize email service (SMTP connection + email_logs table)
 *   g. Start listening on PORT
 *
 * DATABASE CONNECTION FLOW:
 *   - database/db.js opens a SQLite connection on first require()
 *   - All routes share the same db instance (singleton pattern)
 *   - WAL mode enabled for concurrent read/write performance
 *
 * API CONNECTION FLOW:
 *   Client → fetch('/api/...') → Express router → route handler
 *   → db.query() → SQLite → response JSON → Client
 *
 * SOCKET CONNECTION FLOW:
 *   Client → Socket.IO connect (ws://) with JWT token
 *   → socketManager authenticates → joins user room
 *   → Server pushes events → Client receives + updates UI
 * ══════════════════════════════════════════════════════════════
 */

const express = require('express');
const http = require('http');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

// ── Import real-time services ─────────────────────────────────
const socketManager = require('./utils/socketManager');
const emailService = require('./utils/emailService');
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Create HTTP server (required for Socket.IO to attach) ─────
// Express app is passed as the request handler to http.createServer
const server = http.createServer(app);

// ── Initialize Socket.IO on the HTTP server ───────────────────
// This enables WebSocket connections on the same port as HTTP
socketManager.init(server);

// ── Initialize Email Service ──────────────────────────────────
// Connects SMTP transport, creates email_logs table if missing
emailService.init(db);

// ── Middleware ─────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Static files ──────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ── API Routes ────────────────────────────────────────────────
// Each route file is a self-contained Express Router
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/students', require('./routes/students'));
app.use('/api/companies', require('./routes/companies'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/stats', require('./routes/stats'));
app.use('/api/support', require('./routes/support'));
app.use('/api/announcements', require('./routes/announcements'));

// ── SPA Fallback ──────────────────────────────────────────────
// Serve index.html for non-API, non-file routes (single page app)
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Global Error Handler ──────────────────────────────────────
app.use((err, req, res, next) => {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

// ── Start Server ──────────────────────────────────────────────
// Use server.listen() instead of app.listen() so Socket.IO works
server.listen(PORT, () => {
    console.log(`\n🚀 College Placement Portal running at port ${PORT}`);
    console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`   Socket.IO:   Enabled (real-time notifications)`);
    console.log(`   Email:       ${process.env.SMTP_USER ? 'Enabled (' + process.env.SMTP_USER + ')' : 'Disabled (set SMTP_USER in .env)'}`);
    console.log('');
});

module.exports = app;
