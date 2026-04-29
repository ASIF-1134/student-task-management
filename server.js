const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database');

const app = express();
app.use(cors());
app.use(express.json()); 

const SECRET_KEY = "your_secret_key"; 

// --- 1. AUTHENTICATION APIs ---

// Register User
app.post('/register', async (req, res) => {
    const { name, email, password } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const sql = `INSERT INTO Users (name, email, password) VALUES (?, ?, ?)`;
        db.run(sql, [name, email, hashedPassword], function(err) {
            if (err) return res.status(400).json({ error: "Email already exists or invalid data" });
            res.json({ message: "User registered successfully!", userId: this.lastID });
        });
    } catch (error) {
        res.status(500).json({ error: "Server error" });
    }
});

// Login User
app.post('/login', (req, res) => {
    const { email, password } = req.body;
    const sql = `SELECT * FROM Users WHERE email = ?`;
    
    db.get(sql, [email], async (err, user) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!user) return res.status(400).json({ error: "User not found" });

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(400).json({ error: "Invalid password" });

        const token = jwt.sign({ id: user.id, email: user.email }, SECRET_KEY, { expiresIn: '1h' });
        res.json({ message: "Login successful", token, userId: user.id });
    });
});

// --- 2. TASK APIs ---

// Add a New Task
app.post('/tasks', (req, res) => {
    const { user_id, task_title, description, due_date, priority } = req.body;
    const taskPriority = priority || 'Medium';
    const sql = `INSERT INTO Tasks (user_id, task_title, description, due_date, priority) VALUES (?, ?, ?, ?, ?)`;
    
    db.run(sql, [user_id, task_title, description, due_date, taskPriority], function(err) {
        if (err) return res.status(400).json({ error: err.message });
        res.json({ message: "Task added successfully!", taskId: this.lastID });
    });
});
// Get All Tasks for a Specific User
app.get('/tasks/:user_id', (req, res) => {
    const sql = `SELECT * FROM Tasks WHERE user_id = ?`;
    db.all(sql, [req.params.user_id], (err, rows) => {
        if (err) return res.status(400).json({ error: err.message });
        res.json({ tasks: rows });
    });
});

// Update Task Status (e.g., Pending to Completed)
app.put('/tasks/:id', (req, res) => {
    const { status } = req.body;
    const sql = `UPDATE Tasks SET status = ? WHERE id = ?`;
    db.run(sql, [status, req.params.id], function(err) {
        if (err) return res.status(400).json({ error: err.message });
        res.json({ message: "Task updated successfully!" });
    });
});

// Delete a Task
app.delete('/tasks/:id', (req, res) => {
    const sql = `DELETE FROM Tasks WHERE id = ?`;
    db.run(sql, [req.params.id], function(err) {
        if (err) return res.status(400).json({ error: err.message });
        res.json({ message: "Task deleted successfully!" });
    });
});

// Start the Server
app.listen(3000, () => {
    console.log('Server is running on http://localhost:3000');
});