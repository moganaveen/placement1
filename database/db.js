const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, '..', 'placement.db');

const db = new Database(DB_PATH);

// Enable WAL mode for better performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

console.log('✅ SQLite database connected:', DB_PATH);

// Helper to mimic mysql2 pool interface so routes don't need major changes
// Returns [rows] for SELECT, or [{ insertId, changes }] for INSERT/UPDATE/DELETE
const pool = {
    async query(sql, params = []) {
        // Replace MySQL-specific syntax with SQLite equivalents
        let fixedSql = sql
            .replace(/CURDATE\(\)/g, "date('now')")
            .replace(/DATE_ADD\(CURDATE\(\),\s*INTERVAL\s+(\d+)\s+DAY\)/g, "date('now', '+$1 days')")
            .replace(/DATE_FORMAT\((\w+),\s*'%Y-%m'\)/g, "strftime('%Y-%m', $1)")
            .replace(/FIND_IN_SET\(\s*\?\s*,\s*(\w+\.?\w*)\s*\)/g, "(',' || $1 || ',' LIKE '%,' || ? || ',%')")
            .replace(/AUTO_INCREMENT/gi, 'AUTOINCREMENT')
            .replace(/TINYINT\(1\)/gi, 'INTEGER')
            .replace(/\bENUM\([^)]+\)/gi, 'TEXT')
            .replace(/\bDECIMAL\(\d+,\s*\d+\)/gi, 'REAL')
            .replace(/\bVARCHAR\(\d+\)/gi, 'TEXT')
            .replace(/\bTEXT DEFAULT NULL/gi, 'TEXT')
            .replace(/\bTIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP/gi, 'TEXT DEFAULT CURRENT_TIMESTAMP')
            .replace(/\bTIMESTAMP DEFAULT CURRENT_TIMESTAMP/gi, 'TEXT DEFAULT CURRENT_TIMESTAMP')
            .replace(/\bTIMESTAMP/gi, 'TEXT');

        const trimmed = fixedSql.trim().toUpperCase();
        
        if (trimmed.startsWith('SELECT') || trimmed.startsWith('WITH')) {
            const stmt = db.prepare(fixedSql);
            const rows = stmt.all(...params);
            return [rows];
        } else if (trimmed.startsWith('INSERT')) {
            const stmt = db.prepare(fixedSql);
            const result = stmt.run(...params);
            return [{ insertId: result.lastInsertRowid, changes: result.changes }];
        } else {
            const stmt = db.prepare(fixedSql);
            const result = stmt.run(...params);
            return [{ changes: result.changes }];
        }
    }
};

// Export the pool-like interface
module.exports = pool;
// Also export raw db for seed script
module.exports.rawDb = db;
