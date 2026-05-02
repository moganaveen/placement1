/**
 * ══════════════════════════════════════════════════════════════
 * SOCKET CLIENT — Real-Time Frontend Connection
 *
 * SOCKET CONNECTION FLOW (Browser Side):
 *   1. Page loads → this script runs after DOM is ready
 *   2. Reads JWT token from localStorage (set during login)
 *   3. Connects to Socket.IO server with token in auth header
 *   4. Server validates JWT → client joins user-specific room
 *   5. Client listens for events and auto-updates the UI:
 *      - 'notification'        → shows toast + updates badge count
 *      - 'application_update'  → refreshes applications table
 *      - 'job_update'          → refreshes eligible jobs list
 *      - 'announcement'        → appends to announcement feed
 *      - 'dashboard_refresh'   → reloads dashboard stats
 *
 * RECONNECTION FLOW:
 *   - Socket.IO auto-reconnects with exponential backoff
 *   - On reconnect, badge count is re-fetched from server
 *   - Connection status shown via subtle toast messages
 *
 * IMPORTANT:
 *   - This script has ZERO impact on existing UI/CSS
 *   - It only ENHANCES existing data by pushing live updates
 *   - All functions called (loadNotifCount, showToast, etc.)
 *     are defined in student.js / company.js / admin.js
 * ══════════════════════════════════════════════════════════════
 */

(function () {
    'use strict';

    // ── Guard: Only run if user is logged in ──────────────────
    const token = localStorage.getItem('token');
    if (!token) return;

    // ── Guard: Only run on dashboard pages ────────────────────
    if (!document.getElementById('sidebar')) return;

    let socket = null;
    let reconnectAttempts = 0;
    const MAX_RECONNECT_DISPLAY = 3; // Only show first N reconnect toasts

    /**
     * Initialize Socket.IO connection with JWT authentication.
     * The token is sent in the auth handshake for server-side validation.
     */
    function connectSocket() {
        // Socket.IO client is loaded via CDN in the HTML
        if (typeof io === 'undefined') {
            console.warn('⚠️ Socket.IO client library not loaded');
            return;
        }

        // Connect to the same origin (no need to specify URL)
        socket = io({
            auth: { token: token },
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 10000,
            reconnectionAttempts: Infinity,
            timeout: 20000
        });

        // ── Connection Established ────────────────────────────
        socket.on('connect', () => {
            console.log('🔌 Real-time connection established');
            reconnectAttempts = 0;

            // Refresh notification badge on connection/reconnection
            if (typeof loadNotifCount === 'function') {
                loadNotifCount();
            }
        });

        // ── Connection Error ──────────────────────────────────
        socket.on('connect_error', (err) => {
            reconnectAttempts++;
            console.error('🔌 Connection error:', err.message);

            // Only show toast for first few attempts (avoid spam)
            if (reconnectAttempts <= MAX_RECONNECT_DISPLAY && typeof showToast === 'function') {
                showToast('Reconnecting to live updates...', 'warning');
            }
        });

        // ── Disconnected ──────────────────────────────────────
        socket.on('disconnect', (reason) => {
            console.log('🔌 Disconnected:', reason);
        });

        // ══════════════════════════════════════════════════════
        // REAL-TIME EVENT HANDLERS
        // These listen for server-pushed events and update the UI
        // without any page reload or manual refresh.
        // ══════════════════════════════════════════════════════

        /**
         * EVENT: 'notification'
         * Triggered when a new notification is created for this user.
         * Updates the badge count and shows a toast message.
         *
         * Data: { message, timestamp, type, ... }
         */
        socket.on('notification', (data) => {
            console.log('🔔 Real-time notification:', data);

            // Show toast with the notification message
            if (typeof showToast === 'function' && data.message) {
                showToast(data.message, 'info');
            }

            // Update notification badge count
            if (typeof loadNotifCount === 'function') {
                loadNotifCount();
            }

            // If notifications panel is currently visible, refresh it
            const notifPanel = document.getElementById('panel-notifications');
            if (notifPanel && notifPanel.classList.contains('active')) {
                if (typeof loadNotifications === 'function') {
                    loadNotifications();
                }
            }

            // If the notification is about application status change,
            // refresh the applications panel if it's currently visible
            if (data.type === 'application_status_change') {
                const appsPanel = document.getElementById('panel-applications');
                if (appsPanel && appsPanel.classList.contains('active')) {
                    if (typeof loadApplications === 'function') {
                        loadApplications();
                    }
                }

                // Also refresh dashboard stats (chart)
                if (typeof renderStatsChart === 'function') {
                    renderStatsChart();
                }
            }

            // If it's a new application notification (for company),
            // refresh the applicants panel
            if (data.type === 'new_application') {
                const applicantsPanel = document.getElementById('panel-applicants');
                if (applicantsPanel && applicantsPanel.classList.contains('active')) {
                    if (typeof loadAllApplications === 'function') {
                        loadAllApplications();
                    }
                }
            }

            // For admin: refresh dashboard on any notification
            const dashPanel = document.getElementById('panel-dashboard');
            if (dashPanel && dashPanel.classList.contains('active')) {
                if (typeof loadDashboard === 'function') {
                    loadDashboard();
                } else if (typeof renderCompanyDashboard === 'function') {
                    renderCompanyDashboard();
                }
            }
        });

        /**
         * EVENT: 'job_update'
         * Triggered when a new job is approved/posted.
         * Refreshes the jobs listing for students.
         *
         * Data: { message, jobId }
         */
        socket.on('job_update', (data) => {
            console.log('💼 Job update:', data);

            // Refresh jobs panel if currently visible (student)
            const jobsPanel = document.getElementById('panel-jobs');
            if (jobsPanel && jobsPanel.classList.contains('active')) {
                if (typeof loadEligibleJobs === 'function') {
                    loadEligibleJobs();
                }
            }

            // Show subtle toast
            if (typeof showToast === 'function' && data.message) {
                showToast(data.message, 'info');
            }
        });

        /**
         * EVENT: 'announcement'
         * Triggered when admin posts a new announcement.
         * Updates the announcement feed on all dashboards.
         *
         * Data: { title, content, target_role, timestamp }
         */
        socket.on('announcement', (data) => {
            console.log('📢 New announcement:', data);

            // Refresh announcement feed if visible
            if (typeof loadAnnouncements === 'function') {
                loadAnnouncements();
            }

            // Show toast about new announcement
            if (typeof showToast === 'function') {
                showToast(`📢 New Notice: ${data.title}`, 'info');
            }
        });
    }

    // ── Initialize on DOM ready ───────────────────────────────
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', connectSocket);
    } else {
        // DOM already loaded, connect immediately
        connectSocket();
    }
})();
