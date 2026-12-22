const sqlite3 = require('sqlite3');
const path = require('node:path');

async function openDatabase(filename = path.join(__dirname, 'taskmanager.db')) {
  const connection = await new Promise((resolve, reject) => {
    const db = new sqlite3.Database(filename, (error) => (error ? reject(error) : resolve(db)));
  });

  // sqlite3 returns lastID and changes on its callback context.
  const db = {
    run(sql, params = []) {
      return new Promise((resolve, reject) => {
        connection.run(sql, params, function (error) {
          if (error) reject(error);
          else resolve({ id: this.lastID, changes: this.changes });
        });
      });
    },
    all(sql, params = []) {
      return new Promise((resolve, reject) => {
        connection.all(sql, params, (error, rows) => (error ? reject(error) : resolve(rows)));
      });
    },
    close() {
      return new Promise((resolve, reject) => {
        connection.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };

  try {
    await db.run('PRAGMA foreign_keys = ON');
    await db.run(`CREATE TABLE IF NOT EXISTS Users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL
    )`);
    await db.run(`CREATE TABLE IF NOT EXISTS Tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES Users(id),
      task_title TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'Pending',
      due_date TEXT,
      priority TEXT DEFAULT 'Medium'
    )`);
    const columns = await db.all('PRAGMA table_info(Tasks)');
    if (!columns.some((column) => column.name === 'priority')) {
      await db.run("ALTER TABLE Tasks ADD COLUMN priority TEXT DEFAULT 'Medium'");
    }
    await db.run('CREATE INDEX IF NOT EXISTS tasks_by_user ON Tasks (user_id, due_date)');
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

module.exports = { openDatabase };
