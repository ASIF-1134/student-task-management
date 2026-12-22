import React, { useState, useEffect, useContext, useCallback, useRef } from 'react';
import {
  LogOut,
  Trash2,
  CircleCheck,
  Circle,
  Search,
  CalendarDays,
  ListChecks,
  Plus,
  Pencil,
  Check,
} from 'lucide-react';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import './Dashboard.css';

const blankTask = { task_title: '', description: '', due_date: '', priority: 'Medium' };

function dueLabel(task, today) {
  if (!task.due_date) return { label: 'No due date', style: '' };
  const due = new Date(task.due_date + 'T00:00:00');
  const days =
    (Date.UTC(due.getFullYear(), due.getMonth(), due.getDate()) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
    86400000;
  const label = due.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: due.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
  });
  if (task.status === 'Completed') return { label, style: '' };
  if (days < 0) return { label: 'Overdue · ' + label, style: 'late' };
  if (days === 0) return { label: 'Today', style: 'today' };
  if (days === 1) return { label: 'Tomorrow', style: '' };
  return { label, style: '' };
}

function Dashboard() {
  const { logout } = useContext(AuthContext);
  const [tasks, setTasks] = useState([]);
  const [newTask, setNewTask] = useState(blankTask);
  const [editing, setEditing] = useState(null);
  const titleInput = useRef(null);
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);

  const handleFailure = useCallback(
    (err) => {
      if (err.response?.status === 401) return logout(true);
      setError(
        err.response?.data?.error ||
          'Could not reach the task server. Check your connection and try again.'
      );
    },
    [logout]
  );

  const refresh = useCallback(
    async (signal) => {
      setBusy(true);
      setError('');
      try {
        const { data } = await api.get('/tasks', { signal });
        if (!signal?.aborted) setTasks(data.tasks);
      } catch (err) {
        if (!signal?.aborted) handleFailure(err);
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [handleFailure]
  );

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  async function change(operation, afterSave) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await operation();
      afterSave?.();
      setDeleting(null);
      await refresh();
    } catch (err) {
      handleFailure(err);
      setBusy(false);
    }
  }

  function handleInput(event) {
    const { name, value } = event.target;
    setNewTask((previous) => ({ ...previous, [name]: value }));
  }

  function startEdit(task) {
    setEditing({ id: task.id, draft: newTask });
    setNewTask({
      task_title: task.task_title,
      description: task.description || '',
      due_date: task.due_date || '',
      priority: task.priority || 'Medium',
    });
    setDeleting(null);
    setError('');
    titleInput.current?.focus();
    titleInput.current?.scrollIntoView({ block: 'center' });
  }

  function finishEdit() {
    setNewTask(editing.draft);
    setEditing(null);
    setError('');
  }

  function saveTask(event) {
    event.preventDefault();
    if (!newTask.task_title.trim()) return setError('Enter a task title.');
    if (editing) {
      return change(
        () => api.patch('/tasks/' + editing.id, newTask),
        () => {
          finishEdit();
          setQuery('');
        }
      );
    }
    change(
      () => api.post('/tasks', newTask),
      () => {
        setNewTask(blankTask);
        setFilter('All');
        setQuery('');
      }
    );
  }

  const today = new Date();
  const term = query.trim().toLowerCase();
  const visible = tasks
    .filter((task) => filter === 'All' || task.status === filter)
    .filter((task) =>
      [task.task_title, task.description].some((value) => value?.toLowerCase().includes(term))
    )
    .sort((a, b) => Number(a.status === 'Completed') - Number(b.status === 'Completed'));
  const completed = tasks.filter((task) => task.status === 'Completed').length;
  const counts = { All: tasks.length, Pending: tasks.length - completed, Completed: completed };
  const percent = tasks.length ? Math.round((100 * completed) / tasks.length) : 0;

  return (
    <>
      <header className="topbar">
        <div className="container nav">
          <span className="brand">
            <ListChecks aria-hidden="true" /> Student Planner
          </span>
          <button className="signout" onClick={() => logout()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </header>
      <main className="container dashboard">
        <section className="heading">
          <div>
            <p className="dateline">
              {today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
            <h1>My tasks</h1>
          </div>
          <div className="progress">
            <div>
              <span>
                {completed} of {tasks.length} completed
              </span>
              <strong>{percent}%</strong>
            </div>
            <progress aria-label="Task completion" max="100" value={percent} />
          </div>
        </section>
        {error && (
          <div role="alert" className="alert">
            {error}
            <button type="button" disabled={busy} onClick={() => refresh()}>
              Refresh tasks
            </button>
          </div>
        )}
        <div className="dashboard-grid">
          <form onSubmit={saveTask} className="panel add-form">
            <h2>{editing ? 'Edit task' : 'New task'}</h2>
            <label>
              Title
              <input
                ref={titleInput}
                name="task_title"
                placeholder="e.g. Submit lab report"
                value={newTask.task_title}
                onChange={handleInput}
                maxLength={120}
                required
              />
            </label>
            <label>
              Notes <span>(optional)</span>
              <textarea
                name="description"
                placeholder="Add details"
                rows="3"
                maxLength={1000}
                value={newTask.description}
                onChange={handleInput}
              />
            </label>
            <div className="schedule">
              <label>
                Due date
                <input
                  type="date"
                  name="due_date"
                  min="0001-01-01"
                  max="9999-12-31"
                  value={newTask.due_date}
                  onChange={handleInput}
                  required
                />
              </label>
              <label>
                Priority
                <select name="priority" value={newTask.priority} onChange={handleInput}>
                  {['Low', 'Medium', 'High'].map((level) => (
                    <option key={level}>{level}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-actions">
              {editing && (
                <button type="button" className="cancel-edit" disabled={busy} onClick={finishEdit}>
                  Cancel
                </button>
              )}
              <button className="primary" disabled={busy}>
                {editing ? (
                  <>
                    <Check size={18} /> Save changes
                  </>
                ) : (
                  <>
                    <Plus size={18} /> Add task
                  </>
                )}
              </button>
            </div>
          </form>
          <section aria-label="Task list" className="tasks">
            <label className="search">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search tasks"
                placeholder="Search titles and notes"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="tabs" aria-label="Filter tasks">
              {Object.keys(counts).map((name) => (
                <button
                  key={name}
                  aria-pressed={filter === name}
                  onClick={() => {
                    setFilter(name);
                    setDeleting(null);
                  }}
                >
                  {name} <span>{counts[name]}</span>
                </button>
              ))}
            </div>
            <div aria-live="polite" aria-busy={busy} className="task-list">
              {!visible.length && (
                <p className="panel empty">
                  {busy
                    ? 'Loading tasks…'
                    : error
                      ? 'Refresh to load your tasks.'
                      : tasks.length
                        ? 'No tasks match this view.'
                        : 'Add your first task to start planning.'}
                </p>
              )}
              {visible.map((task) => {
                const done = task.status === 'Completed';
                const due = dueLabel(task, today);
                const action = done ? 'Reopen ' : 'Complete ';
                return (
                  <article
                    key={task.id}
                    className={done ? 'panel task done' : 'panel task'}
                    data-editing={editing?.id === task.id}
                  >
                    <button
                      className="toggle"
                      aria-label={action + task.task_title}
                      disabled={busy}
                      onClick={() =>
                        change(() =>
                          api.put('/tasks/' + task.id, { status: done ? 'Pending' : 'Completed' })
                        )
                      }
                    >
                      {done ? <CircleCheck size={22} /> : <Circle size={22} />}
                    </button>
                    <div className="content">
                      <h3>{task.task_title}</h3>
                      {task.description && <p>{task.description}</p>}
                      <div className="meta">
                        <span className={'badge ' + task.priority}>{task.priority}</span>
                        <span className={'due ' + due.style}>
                          <CalendarDays size={14} />
                          {due.label}
                        </span>
                      </div>
                      {deleting === task.id && (
                        <div className="confirm">
                          <span>Delete this task?</span>
                          <button disabled={busy} onClick={() => setDeleting(null)}>
                            Cancel
                          </button>
                          <button
                            className="remove"
                            disabled={busy}
                            onClick={() => change(() => api.delete('/tasks/' + task.id))}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="task-actions">
                      <button
                        type="button"
                        className="edit"
                        disabled={busy || Boolean(editing)}
                        onClick={() => startEdit(task)}
                        aria-label={'Edit ' + task.task_title}
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        className="trash"
                        disabled={busy || Boolean(editing)}
                        onClick={() => setDeleting(task.id)}
                        aria-label={'Delete ' + task.task_title}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}

export default Dashboard;
