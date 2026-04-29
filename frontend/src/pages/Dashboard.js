import React, { useState, useEffect, useContext } from 'react';
import { LogOut, Trash2, CheckCircle, Search } from 'lucide-react';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import './Dashboard.css';

const Dashboard = () => {
  const { user, logout } = useContext(AuthContext);
  const [tasks, setTasks] = useState([]);
  const [newTask, setNewTask] = useState({ task_title: '', description: '', due_date: '', priority: 'Medium' });
  const [filter, setFilter] = useState('All'); 
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (user && user.userId) fetchTasks();
  }, [user]);

  const fetchTasks = async () => {
    try {
      const { data } = await api.get(`/tasks/${user.userId}`);
      if (data.tasks) setTasks(data.tasks);
    } catch (err) {
      console.error('Error fetching tasks:', err);
    }
  };

  const handleInputChange = (e) => {
    setNewTask({ ...newTask, [e.target.name]: e.target.value });
  };

  const handleAddTask = async (e) => {
    e.preventDefault();
    try {
      await api.post('/tasks', { ...newTask, user_id: user.userId });
      setNewTask({ task_title: '', description: '', due_date: '', priority: 'Medium' });
      fetchTasks();
    } catch (err) {
      console.error('Error adding task:', err);
    }
  };

  const handleDelete = async (taskId) => {
    try {
      await api.delete(`/tasks/${taskId}`);
      fetchTasks(); 
    } catch (err) {
      console.error('Error deleting task:', err);
    }
  };

  const handleToggleStatus = async (taskId, currentStatus) => {
    try {
      const newStatus = currentStatus === 'Pending' ? 'Completed' : 'Pending';
      await api.put(`/tasks/${taskId}`, { status: newStatus });
      fetchTasks();
    } catch (err) {
      console.error('Error updating task:', err);
    }
  };

  const getSmartDate = (dateString) => {
    if (!dateString) return { text: '', className: '' };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dateString);
    due.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((due - today) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return { text: `Overdue (${dateString})`, className: 'date-overdue' };
    if (diffDays === 0) return { text: 'Due Today', className: 'date-today' };
    if (diffDays === 1) return { text: 'Due Tomorrow', className: '' };
    return { text: `Due: ${dateString}`, className: '' };
  };

  const filteredTasks = tasks.filter(task => {
    const matchesFilter = filter === 'All' || task.status === filter;
    const matchesSearch = task.task_title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          (task.description && task.description.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesFilter && matchesSearch;
  }).sort((a, b) => new Date(a.due_date) - new Date(b.due_date));

  const completedCount = tasks.filter(t => t.status === 'Completed').length;
  const progressPercentage = tasks.length === 0 ? 0 : Math.round((completedCount / tasks.length) * 100);

  return (
    <div className="dashboard-container">
      <header className="dashboard-header">
        <h1>My Tasks</h1>
        <button onClick={logout} className="btn btn-icon">
          <LogOut size={18} /> Logout
        </button>
      </header>

      <div className="progress-wrapper">
        <div className="progress-fill" style={{ width: `${progressPercentage}%` }}></div>
      </div>

      <div className="dashboard-grid">
        <div className="task-form-section">
          <form onSubmit={handleAddTask} className="task-form-card auth-form">
            <h3>Add New Task</h3>
            <div className="input-group">
              <input type="text" name="task_title" placeholder="Task Title" value={newTask.task_title} onChange={handleInputChange} required />
            </div>
            <div className="input-group">
              <input type="text" name="description" placeholder="Description (Optional)" value={newTask.description} onChange={handleInputChange} />
            </div>
            <div className="input-group">
              <input type="date" name="due_date" value={newTask.due_date} onChange={handleInputChange} required />
            </div>
            <div className="input-group">
              <select name="priority" value={newTask.priority} onChange={handleInputChange} className="input-group select" style={{ width: '100%', padding: '0.75rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1' }}>
                <option value="Low">Low Priority</option>
                <option value="Medium">Medium Priority</option>
                <option value="High">High Priority</option>
              </select>
            </div>
            <button type="submit" className="btn btn-primary btn-full">Add Task</button>
          </form>
        </div>

        <div className="task-list-section">
          <div className="search-container">
            <Search size={18} color="#94a3b8" />
            <input 
              type="text" 
              placeholder="Search tasks..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="task-filters">
            {['All', 'Pending', 'Completed'].map(f => (
              <button 
                key={f} 
                className={`filter-tab ${filter === f ? 'active' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="task-list">
            {filteredTasks.length === 0 ? (
              <p style={{ color: '#64748b' }}>No tasks found.</p>
            ) : (
              filteredTasks.map((task) => {
                const smartDate = getSmartDate(task.due_date);
                return (
                  <div key={task.id} className={`task-card ${task.status === 'Completed' ? 'completed' : ''}`}>
                    <div className="task-content">
                      <h4>
                        {task.task_title}
                        <span className={`priority-badge priority-${task.priority || 'Medium'}`}>
                          {task.priority || 'Medium'}
                        </span>
                      </h4>
                      <p>{task.description}</p>
                      <span className={`task-meta ${smartDate.className}`}>{smartDate.text}</span>
                    </div>
                    <div className="task-actions">
                      <button onClick={() => handleToggleStatus(task.id, task.status || 'Pending')} className="action-btn complete">
                        <CheckCircle size={20} />
                      </button>
                      <button onClick={() => handleDelete(task.id)} className="action-btn delete">
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;