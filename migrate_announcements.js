const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, 'placement.db');
const db = new Database(DB_PATH);

console.log('Migrating: Adding announcements table...');

try {
    db.exec(`
        CREATE TABLE IF NOT EXISTS announcements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            target_role TEXT NOT NULL DEFAULT 'all', -- 'student', 'company', 'all'
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
    `);
    console.log('✅ Announcements table created successfully.');
} catch (err) {
    console.error('❌ Migration failed:', err.message);
} finally {
    db.close();
}
