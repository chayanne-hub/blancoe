const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_FILE = process.env.DATABASE_FILE || './data/blancoe.db';
const resolvedPath = path.resolve(DB_FILE);

// Make sure the containing folder exists (e.g. ./data)
fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

const db = new Database(resolvedPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Run schema on every boot — all statements use CREATE TABLE IF NOT EXISTS,
// so this is safe to run repeatedly and requires no separate migration step.
const schemaPath = path.join(__dirname, 'schema.sql');
const schema = fs.readFileSync(schemaPath, 'utf8');
db.exec(schema);

module.exports = db;
