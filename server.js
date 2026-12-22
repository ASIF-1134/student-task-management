const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomBytes } = require('node:crypto');
const { openDatabase } = require('./database');

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function createApp(db, secret = randomBytes(32)) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: ['http://localhost:3000', 'http://127.0.0.1:3000'] }));
  app.use(express.json({ limit: '16kb' }));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && (!req.body || Array.isArray(req.body))) {
      return res.status(400).json({ error: 'Send a JSON object.' });
    }
    next();
  });

  app.post('/register', async (req, res) => {
    const name = text(req.body.name);
    const email = text(req.body.email).toLowerCase();
    const { password } = req.body;
    if (!name || name.length > 80 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a name and a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
      return res
        .status(400)
        .json({ error: 'Use at least 8 characters and at most 72 bytes for your password.' });
    }
    const hash = await bcrypt.hash(password, 10);
    try {
      const user = await db.run('INSERT INTO Users (name, email, password) VALUES (?, ?, ?)', [
        name,
        email,
        hash,
      ]);
      res.status(201).json({ userId: user.id });
    } catch (error) {
      if (error.code !== 'SQLITE_CONSTRAINT') throw error;
      res.status(409).json({ error: 'That email address is already registered.' });
    }
  });

  app.post('/login', async (req, res) => {
    const email = text(req.body.email);
    const { password } = req.body;
    const [user] = await db.all('SELECT id, password FROM Users WHERE email = ?', [email]);
    const account =
      user ||
      (await db.all('SELECT id, password FROM Users WHERE email = ?', [email.toLowerCase()]))[0];
    if (
      !account ||
      typeof password !== 'string' ||
      !(await bcrypt.compare(password, account.password))
    ) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    const token = jwt.sign({ id: account.id }, secret, { expiresIn: '1h', algorithm: 'HS256' });
    res.json({ token, userId: account.id });
  });

  // The signed session determines the account for every task operation.
  app.use('/tasks', async (req, res, next) => {
    const bearer = /^Bearer (\S+)$/i.exec(req.get('Authorization') || '');
    if (!bearer) return res.status(401).json({ error: 'Sign in to view your tasks.' });
    try {
      const claims = jwt.verify(bearer[1], secret, { algorithms: ['HS256'] });
      if (!Number.isSafeInteger(claims.id) || !claims.exp) throw new Error('Invalid session');
      req.userId = claims.id;
    } catch {
      return res.status(401).json({ error: 'Session expired. Sign in again.' });
    }
    const [owner] = await db.all('SELECT id FROM Users WHERE id = ?', [req.userId]);
    if (!owner) return res.status(401).json({ error: 'Sign in again.' });
    next();
  });

  app.get(['/tasks', '/tasks/:user_id'], async (req, res) => {
    if (req.params.user_id && req.params.user_id !== String(req.userId)) {
      return res.status(403).json({ error: 'You can only view your own tasks.' });
    }
    const tasks = await db.all('SELECT * FROM Tasks WHERE user_id = ? ORDER BY due_date, id', [
      req.userId,
    ]);
    res.json({ tasks });
  });

  function validateTask(req, res, next) {
    const { due_date, priority = 'Medium', user_id, description = '' } = req.body;
    if (user_id !== undefined && String(user_id) !== String(req.userId)) {
      return res.status(403).json({ error: 'You can only change your own tasks.' });
    }
    const title = text(req.body.task_title);
    if (!title || title.length > 120 || typeof description !== 'string' || description.length > 1000) {
      return res.status(400).json({
        error: 'Use a title of 1–120 characters and a description of up to 1,000 characters.',
      });
    }
    if (!validDate(due_date) || !['Low', 'Medium', 'High'].includes(priority)) {
      return res.status(400).json({ error: 'Choose a valid due date and priority.' });
    }
    req.taskFields = [title, description.trim(), due_date, priority];
    next();
  }

  app.post('/tasks', validateTask, async (req, res) => {
    const result = await db.run(
      'INSERT INTO Tasks (user_id, task_title, description, due_date, priority) VALUES (?, ?, ?, ?, ?)',
      [req.userId, ...req.taskFields]
    );
    res.status(201).json({ taskId: result.id });
  });

  // Editing a task should never implicitly change its completion status.
  app.patch('/tasks/:id', validateTask, async (req, res) => {
    const result = await db.run(
      'UPDATE Tasks SET task_title = ?, description = ?, due_date = ?, priority = ? WHERE id = ? AND user_id = ?',
      [...req.taskFields, req.params.id, req.userId]
    );
    if (!result.changes) return res.status(404).json({ error: 'Task not found.' });
    res.sendStatus(204);
  });

  app.put('/tasks/:id', async (req, res) => {
    const { status } = req.body;
    if (!['Pending', 'Completed'].includes(status)) {
      return res.status(400).json({ error: 'Choose Pending or Completed.' });
    }
    const result = await db.run('UPDATE Tasks SET status = ? WHERE id = ? AND user_id = ?', [
      status,
      req.params.id,
      req.userId,
    ]);
    if (!result.changes) return res.status(404).json({ error: 'Task not found.' });
    res.sendStatus(204);
  });

  app.delete('/tasks/:id', async (req, res) => {
    const result = await db.run('DELETE FROM Tasks WHERE id = ? AND user_id = ?', [
      req.params.id,
      req.userId,
    ]);
    if (!result.changes) return res.status(404).json({ error: 'Task not found.' });
    res.sendStatus(204);
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 413) return res.status(413).json({ error: 'Request too large.' });
    if (error.status === 400) return res.status(400).json({ error: 'Invalid request.' });
    res.status(500).json({ error: 'Unable to complete your request.' });
  });
  return app;
}

async function start() {
  const secret = process.env.JWT_SECRET;
  if (secret !== undefined && Buffer.byteLength(secret) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes. Unset it for a new local key.');
  }
  const db = await openDatabase(process.env.DB_PATH);
  const port = Number(process.env.PORT || 4000);
  const server = createApp(db, secret).listen(port, '127.0.0.1', () => {
    console.log(`Task API running at http://127.0.0.1:${port}`);
  });
  const stop = () => server.close(() => db.close());
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Could not start the API.', error.message);
    process.exitCode = 1;
  });
}

module.exports = { createApp };
