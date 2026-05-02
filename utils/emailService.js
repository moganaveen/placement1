/**
 * ══════════════════════════════════════════════════════════════
 * EMAIL SERVICE — Dual-Provider with Automatic Failover
 *
 * PROVIDER ARCHITECTURE:
 *   Primary:   Nodemailer (Gmail SMTP) — direct SMTP delivery
 *   Fallback:  SendGrid API — cloud-based email delivery
 *
 * FAILOVER FLOW:
 *   1. sendMail() is called by notificationService.notify()
 *   2. Try PRIMARY provider (Nodemailer/Gmail SMTP)
 *   3. If SMTP fails (timeout, auth error, etc.):
 *      → Automatically retry via FALLBACK (SendGrid API)
 *   4. If both fail → log error, return false (non-blocking)
 *
 * PROVIDER HEALTH TRACKING:
 *   - Each provider tracks consecutive failures
 *   - After 3 consecutive failures, provider is "unhealthy"
 *   - Unhealthy providers are skipped (tried last)
 *   - Health resets after a successful send
 *
 * EMAIL LOGGING:
 *   - Every send attempt is logged in `email_logs` table
 *   - Columns: recipient, subject, status, provider, error, created_at
 *   - Admin API can query delivery stats per provider
 *
 * CONFIGURATION (.env):
 *   # Gmail SMTP (Primary)
 *   SMTP_HOST=smtp.gmail.com
 *   SMTP_PORT=587
 *   SMTP_USER=your-email@gmail.com
 *   SMTP_PASS=your-app-password
 *   SMTP_FROM="PlaceMe Portal <your-email@gmail.com>"
 *
 *   # SendGrid (Fallback)
 *   SENDGRID_API_KEY=SG.xxxxxxxxxxxxxxxxxxxxxxxx
 *   SENDGRID_FROM=your-verified-email@domain.com
 *
 *   # Provider Priority (optional)
 *   EMAIL_PRIMARY=smtp   (or "sendgrid" to swap order)
 * ══════════════════════════════════════════════════════════════
 */

const nodemailer = require('nodemailer');
require('dotenv').config();

// ── Provider Health State ─────────────────────────────────────
const providerHealth = {
    smtp: { failures: 0, lastError: null, available: false },
    sendgrid: { failures: 0, lastError: null, available: false }
};
const MAX_FAILURES = 3; // Mark unhealthy after N consecutive failures

// ══════════════════════════════════════════════════════════════
// PROVIDER 1: NODEMAILER (Gmail SMTP)
// ══════════════════════════════════════════════════════════════
let transporter = null;

if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT) || 587,
        secure: parseInt(process.env.SMTP_PORT) === 465,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        },
        // Connection pool for better performance under load
        pool: true,
        maxConnections: 3,
        maxMessages: 50,
        // Timeout settings
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
    });

    // Verify SMTP connection on startup
    transporter.verify()
        .then(() => {
            providerHealth.smtp.available = true;
            console.log('✅ SMTP email service connected and ready (Gmail)');
        })
        .catch(err => {
            providerHealth.smtp.available = false;
            providerHealth.smtp.lastError = err.message;
            console.error('❌ SMTP connection failed:', err.message,
                '\n   → SMTP provider will be retried on each send attempt');
        });
} else {
    console.warn('⚠️  SMTP credentials not configured — Gmail provider disabled');
    console.warn('   → Set SMTP_USER and SMTP_PASS in .env to enable');
}

// ══════════════════════════════════════════════════════════════
// PROVIDER 2: SENDGRID API
// ══════════════════════════════════════════════════════════════
let sgMail = null;
const sendgridFrom = process.env.SENDGRID_FROM || process.env.SMTP_USER || null;

if (process.env.SENDGRID_API_KEY) {
    try {
        sgMail = require('@sendgrid/mail');
        sgMail.setApiKey(process.env.SENDGRID_API_KEY);
        providerHealth.sendgrid.available = true;
        console.log('✅ SendGrid email service configured and ready');
    } catch (err) {
        console.error('❌ SendGrid initialization failed:', err.message);
        providerHealth.sendgrid.available = false;
    }
} else {
    console.warn('⚠️  SENDGRID_API_KEY not configured — SendGrid provider disabled');
    console.warn('   → Set SENDGRID_API_KEY in .env to enable failover');
}

// ── Log available providers ───────────────────────────────────
const availableProviders = [];
if (transporter) availableProviders.push('SMTP (Gmail)');
if (sgMail) availableProviders.push('SendGrid');
if (availableProviders.length === 0) {
    console.warn('⚠️  NO email providers configured — all email notifications disabled');
} else {
    console.log(`📧 Email providers available: ${availableProviders.join(' → ')} (failover order)`);
}

// ── Database Reference ────────────────────────────────────────
let db = null;

/**
 * Initialize the email service with a database connection for logging.
 * Creates `email_logs` table with provider column if it doesn't exist.
 * @param {object} dbPool - The database pool from database/db.js
 */
function init(dbPool) {
    db = dbPool;
    
    // Create email_logs table with provider tracking
    db.query(`CREATE TABLE IF NOT EXISTS email_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        recipient TEXT NOT NULL,
        subject TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'sent',
        provider TEXT DEFAULT 'unknown',
        error TEXT DEFAULT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`)
    .then(() => {
        // Add provider column if table already exists without it
        return db.query(`ALTER TABLE email_logs ADD COLUMN provider TEXT DEFAULT 'unknown'`).catch(() => {
            // Column already exists — safe to ignore
        });
    })
    .catch(err => {
        console.error('Failed to initialize email_logs table:', err.message);
    });
}

// ══════════════════════════════════════════════════════════════
// CORE: Send email via SMTP (Nodemailer/Gmail)
// ══════════════════════════════════════════════════════════════
async function sendViaSMTP({ to, subject, html, text }) {
    if (!transporter) throw new Error('SMTP not configured');

    const fromAddress = process.env.SMTP_FROM || `"PlaceMe Portal" <${process.env.SMTP_USER}>`;

    const info = await transporter.sendMail({
        from: fromAddress,
        to: to,
        subject: `[PlaceMe] ${subject}`,
        html: wrapInTemplate(subject, html),
        text: text || stripHtml(html)
    });

    return info.messageId;
}

// ══════════════════════════════════════════════════════════════
// CORE: Send email via SendGrid API
// ══════════════════════════════════════════════════════════════
async function sendViaSendGrid({ to, subject, html, text }) {
    if (!sgMail) throw new Error('SendGrid not configured');
    if (!sendgridFrom) throw new Error('SendGrid sender email not configured');

    const msg = {
        to: to,
        from: {
            email: sendgridFrom,
            name: 'PlaceMe Portal'
        },
        subject: `[PlaceMe] ${subject}`,
        html: wrapInTemplate(subject, html),
        text: text || stripHtml(html)
    };

    const [response] = await sgMail.send(msg);
    return response.headers['x-message-id'] || `sg-${Date.now()}`;
}

// ══════════════════════════════════════════════════════════════
// PUBLIC: Send email with automatic failover
// ══════════════════════════════════════════════════════════════
/**
 * Send an email using the dual-provider system with failover.
 *
 * FLOW:
 *   1. Determine provider order (healthy providers first)
 *   2. Try primary provider
 *   3. If primary fails → automatically try fallback
 *   4. Log result (provider, status, error) in email_logs
 *
 * @param {object} options
 * @param {string} options.to - Recipient email address
 * @param {string} options.subject - Email subject line
 * @param {string} options.html - HTML body content
 * @param {string} [options.text] - Plain text fallback
 * @returns {Promise<boolean>} true if sent via any provider
 */
async function sendMail({ to, subject, html, text }) {
    // Skip if no providers configured
    if (!transporter && !sgMail) {
        console.log(`📧 [SKIPPED] Email to ${to}: "${subject}" — No providers configured`);
        return false;
    }

    if (!to || !subject) {
        console.warn('📧 [SKIPPED] Missing recipient or subject');
        return false;
    }

    // ── Determine provider order (prefer healthy, respect config) ──
    const primaryPref = (process.env.EMAIL_PRIMARY || 'smtp').toLowerCase();
    const providers = getProviderOrder(primaryPref);

    if (providers.length === 0) {
        console.log(`📧 [SKIPPED] Email to ${to}: "${subject}" — No providers available`);
        return false;
    }

    // ── Try each provider in order ────────────────────────────
    for (const provider of providers) {
        try {
            let messageId;

            if (provider === 'smtp') {
                messageId = await sendViaSMTP({ to, subject, html, text });
            } else {
                messageId = await sendViaSendGrid({ to, subject, html, text });
            }

            // ── Success! ──────────────────────────────────────
            providerHealth[provider].failures = 0;
            providerHealth[provider].lastError = null;

            console.log(`📧 [SENT] via ${provider.toUpperCase()} → ${to}: "${subject}" — ID: ${messageId}`);

            // Log success in database
            logEmail(to, subject, 'sent', provider, null);

            return true;

        } catch (err) {
            // ── This provider failed ──────────────────────────
            providerHealth[provider].failures++;
            providerHealth[provider].lastError = err.message;

            console.error(`📧 [FAIL] ${provider.toUpperCase()} → ${to}: "${subject}" — ${err.message}`);

            // Log failure
            logEmail(to, subject, 'failed', provider, err.message);

            // Continue to next provider (failover)
        }
    }

    // ── All providers failed ──────────────────────────────────
    console.error(`📧 [ALL FAILED] Could not send email to ${to}: "${subject}" — All providers exhausted`);
    return false;
}

/**
 * Get ordered list of providers to try (healthy first).
 * @param {string} primary - Preferred primary ('smtp' or 'sendgrid')
 * @returns {string[]} Provider names in order
 */
function getProviderOrder(primary) {
    const allProviders = primary === 'sendgrid'
        ? ['sendgrid', 'smtp']
        : ['smtp', 'sendgrid'];

    // Filter to only configured providers
    const configured = allProviders.filter(p =>
        (p === 'smtp' && transporter) || (p === 'sendgrid' && sgMail)
    );

    // Sort: healthy providers first (fewer failures = higher priority)
    const healthy = configured.filter(p => providerHealth[p].failures < MAX_FAILURES);
    const unhealthy = configured.filter(p => providerHealth[p].failures >= MAX_FAILURES);

    // Still include unhealthy providers (they might recover), but try them last
    return [...healthy, ...unhealthy];
}

/**
 * Log an email send attempt in the database.
 */
function logEmail(recipient, subject, status, provider, error) {
    if (!db) return;
    try {
        db.query(
            'INSERT INTO email_logs (recipient, subject, status, provider, error) VALUES (?, ?, ?, ?, ?)',
            [recipient, subject, status, provider, error || null]
        );
    } catch (logErr) {
        console.error('Failed to log email:', logErr.message);
    }
}

// ══════════════════════════════════════════════════════════════
// ADMIN API: Get email delivery statistics
// ══════════════════════════════════════════════════════════════

/**
 * Get delivery statistics for the admin dashboard.
 * @returns {object} Stats broken down by provider and status
 */
function getDeliveryStats() {
    if (!db) return { providers: providerHealth, logs: [] };

    try {
        // Overall stats by provider
        const [providerStats] = db.query(`
            SELECT provider, status, COUNT(*) as count
            FROM email_logs
            GROUP BY provider, status
            ORDER BY provider, status
        `);

        // Recent emails (last 50)
        const [recentEmails] = db.query(`
            SELECT id, recipient, subject, status, provider, error, created_at
            FROM email_logs
            ORDER BY created_at DESC
            LIMIT 50
        `);

        // Stats by hour (last 24 hours)
        const [hourlyStats] = db.query(`
            SELECT strftime('%Y-%m-%d %H:00', created_at) as hour,
                   provider, status, COUNT(*) as count
            FROM email_logs
            WHERE created_at >= datetime('now', '-24 hours')
            GROUP BY hour, provider, status
            ORDER BY hour DESC
        `);

        return {
            providers: providerHealth,
            stats: providerStats || [],
            recent: recentEmails || [],
            hourly: hourlyStats || [],
            configuredProviders: availableProviders
        };
    } catch (err) {
        console.error('Failed to get delivery stats:', err.message);
        return { providers: providerHealth, error: err.message };
    }
}

/**
 * Get current health status of all providers.
 * @returns {object} Provider health state
 */
function getProviderHealth() {
    return {
        smtp: {
            configured: !!transporter,
            healthy: providerHealth.smtp.failures < MAX_FAILURES,
            consecutiveFailures: providerHealth.smtp.failures,
            lastError: providerHealth.smtp.lastError
        },
        sendgrid: {
            configured: !!sgMail,
            healthy: providerHealth.sendgrid.failures < MAX_FAILURES,
            consecutiveFailures: providerHealth.sendgrid.failures,
            lastError: providerHealth.sendgrid.lastError
        },
        primary: process.env.EMAIL_PRIMARY || 'smtp',
        availableProviders: availableProviders
    };
}

// ══════════════════════════════════════════════════════════════
// TEMPLATE: Branded HTML email wrapper
// ══════════════════════════════════════════════════════════════

/**
 * Wrap email content in a branded HTML template.
 * Consistent PlaceMe branding across all emails.
 */
function wrapInTemplate(subject, bodyHtml) {
    return `
    <!DOCTYPE html>
    <html lang="en">
    <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
    <body style="margin:0; padding:0; background:#f4f5f7; font-family: 'Segoe UI', Arial, sans-serif;">
        <div style="max-width:600px; margin:0 auto; padding:20px;">
            <!-- Header -->
            <div style="background: linear-gradient(135deg, #6C63FF 0%, #5A52E0 100%); padding:24px 32px; border-radius:12px 12px 0 0; text-align:center;">
                <h1 style="color:#fff; margin:0; font-size:24px; letter-spacing:1px;">🎓 PlaceMe</h1>
                <p style="color:rgba(255,255,255,0.85); margin:4px 0 0; font-size:13px;">College Placement Portal</p>
            </div>

            <!-- Body -->
            <div style="background:#fff; padding:32px; border-left:1px solid #e5e7eb; border-right:1px solid #e5e7eb;">
                <h2 style="color:#1a1a2e; margin:0 0 16px; font-size:18px;">${subject}</h2>
                <div style="color:#374151; font-size:15px; line-height:1.7;">
                    ${bodyHtml}
                </div>
            </div>

            <!-- Footer -->
            <div style="background:#f9fafb; padding:20px 32px; border-radius:0 0 12px 12px; border:1px solid #e5e7eb; border-top:0; text-align:center;">
                <p style="color:#9ca3af; font-size:12px; margin:0;">This is an automated notification from PlaceMe Portal.</p>
                <p style="color:#9ca3af; font-size:12px; margin:4px 0 0;">Please do not reply to this email.</p>
            </div>
        </div>
    </body>
    </html>`;
}

/**
 * Strip HTML tags for plain-text email fallback
 */
function stripHtml(html) {
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

module.exports = { init, sendMail, getDeliveryStats, getProviderHealth };
