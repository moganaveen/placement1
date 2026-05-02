const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'placement.db');
const db = new Database(DB_PATH);

try {
    db.prepare('ALTER TABLE applications ADD COLUMN interview_date TEXT DEFAULT NULL').run();
    console.log('✅ Successfully added interview_date column to applications table.');
} catch (err) {
    if (err.message.includes('duplicate column name')) {
        console.log('ℹ️ Column interview_date already exists.');
    } else {
        console.error('❌ Error adding column:', err.message);
    }
} finally {
    db.close();
}
