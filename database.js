const sqlite3 = require('sqlite3').verbose();

const db = new sqlite3.Database('./taskmanager.db', (err) => {
    if (err) console.error(err.message);
    console.log('Connected to the SQLite database.');
});

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS Users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS Tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        task_title TEXT NOT NULL,
        description TEXT,
        status TEXT DEFAULT 'Pending',
        due_date TEXT,
        priority TEXT DEFAULT 'Medium',
        FOREIGN KEY (user_id) REFERENCES Users(id)
    )`);

    db.run("ALTER TABLE Tasks ADD COLUMN priority TEXT DEFAULT 'Medium'", (err) => {
        if (!err) {
            console.log("Migration Success");
        }
    });
});

module.exports = db;