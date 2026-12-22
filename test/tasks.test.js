const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database');
const { createApp } = require('../server');

const sample = { task_title: 'Lab report', due_date: '2028-02-29' };

async function setup(t) {
  const db = await openDatabase(':memory:');
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });

  async function request(method, route, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch('http://127.0.0.1:' + server.address().port + route, {
      method,
      headers,
      body: JSON.stringify(body),
    });
    const data = response.status === 204 ? null : await response.json();
    return { status: response.status, data };
  }

  async function register(name) {
    const credentials = {
      name,
      email: name + '@example.test',
      password: randomBytes(16).toString('hex'),
    };
    const created = await request('POST', '/register', credentials);
    assert.equal(created.status, 201);
    const login = await request('POST', '/login', credentials);
    assert.equal(login.status, 200);
    assert.equal(login.data.userId, created.data.userId);
    return { ...login.data, credentials };
  }

  return { db, request, register };
}

test('Registration stores a hash and rejects duplicate addresses', async (t) => {
  const { register, request, db } = await setup(t);
  const { credentials } = await register('Alice');
  const [user] = await db.all('SELECT password FROM Users');
  assert.notEqual(user.password, credentials.password);
  assert.equal((await request('POST', '/register', credentials)).status, 409);
  assert.equal(
    (await request('POST', '/login', { ...credentials, password: 'incorrect' })).status,
    401
  );
});

test('Registration validates email, name and password length', async (t) => {
  const { request } = await setup(t);
  const input = { name: 'Sam', email: 'sam@example.test', password: randomBytes(16).toString('hex') };
  for (const change of [
    { name: '  ' },
    { email: 'invalid' },
    { password: 'short' },
    { password: 'x'.repeat(73) },
  ]) {
    assert.equal((await request('POST', '/register', { ...input, ...change })).status, 400);
  }
});

test('Every task operation requires a session', async (t) => {
  const { request } = await setup(t);
  for (const [method, route] of [
    ['POST', '/tasks'],
    ['GET', '/tasks'],
    ['GET', '/tasks/1'],
    ['PUT', '/tasks/1'],
    ['PATCH', '/tasks/1'],
    ['DELETE', '/tasks/1'],
  ]) {
    assert.equal((await request(method, route, method === 'GET' ? undefined : {})).status, 401);
  }
  assert.equal((await request('GET', '/tasks', undefined, 'invalid')).status, 401);
});

test('Create, view in date order, complete, reopen and delete', async (t) => {
  const { register, request } = await setup(t);
  const { token, userId } = await register('Sam');
  const view = async () => (await request('GET', '/tasks', undefined, token)).data.tasks;
  const result = await request('POST', '/tasks', sample, token);
  assert.equal(result.status, 201);
  const route = '/tasks/' + result.data.taskId;
  await request(
    'POST',
    '/tasks',
    { ...sample, task_title: 'Earlier', due_date: '2028-01-01', priority: 'High' },
    token
  );
  const tasks = await view();
  assert.deepEqual(
    tasks.map((task) => task.task_title),
    ['Earlier', 'Lab report']
  );
  assert.equal(tasks[1].priority, 'Medium');
  assert.equal(tasks[1].user_id, userId);
  for (const status of ['Completed', 'Pending']) {
    assert.equal((await request('PUT', route, { status }, token)).status, 204);
    assert.equal((await view())[1].status, status);
  }
  assert.equal((await request('DELETE', route, undefined, token)).status, 204);
  assert.equal((await view()).length, 1);
  assert.equal((await request('DELETE', route, undefined, token)).status, 404);
});

test('Two accounts keep their task lists and changes separate', async (t) => {
  const { register, request } = await setup(t);
  const owner = await register('Sam');
  const guest = await register('Priya');
  const created = await request('POST', '/tasks', sample, owner.token);
  const route = '/tasks/' + created.data.taskId;
  const guestList = await request('GET', '/tasks', undefined, guest.token);
  assert.deepEqual(guestList.data.tasks, []);
  assert.equal((await request('GET', '/tasks/' + owner.userId, undefined, guest.token)).status, 403);
  assert.equal(
    (await request('POST', '/tasks', { ...sample, user_id: owner.userId }, guest.token)).status,
    403
  );
  assert.equal((await request('PUT', route, { status: 'Completed' }, guest.token)).status, 404);
  assert.equal(
    (await request('PATCH', route, { ...sample, task_title: 'Other' }, guest.token)).status,
    404
  );
  assert.equal((await request('DELETE', route, undefined, guest.token)).status, 404);
  const list = await request('GET', '/tasks/' + owner.userId, undefined, owner.token);
  assert.equal(list.data.tasks.length, 1);
  assert.equal(list.data.tasks[0].status, 'Pending');
  assert.equal(list.data.tasks[0].task_title, sample.task_title);
});

test('Invalid task data is rejected without saving changes', async (t) => {
  const { register, request } = await setup(t);
  const { token } = await register('Lee');
  for (const change of [
    { task_title: ' ' },
    { priority: 'Urgent' },
    { due_date: '2027-02-29' },
    { due_date: 'today' },
    { description: 'a'.repeat(1001) },
  ]) {
    assert.equal((await request('POST', '/tasks', { ...sample, ...change }, token)).status, 400);
  }
  assert.equal((await request('PUT', '/tasks/1', { status: 'Unknown' }, token)).status, 400);
  assert.deepEqual((await request('GET', '/tasks', undefined, token)).data.tasks, []);
});

test('Reopening an older SQLite file preserves tasks and adds priority only once', async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'student-tasks-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'test.db');
  const db = await openDatabase(file);
  await db.run('ALTER TABLE Tasks DROP COLUMN priority');
  await db.run(
    "INSERT INTO Users (name, email, password) VALUES ('Sam', 'sam@example.test', 'unused')"
  );
  await db.run("INSERT INTO Tasks (user_id, task_title) VALUES (1, 'Study')");
  await db.close();
  for (let i = 0; i < 2; i++) {
    const reopened = await openDatabase(file);
    try {
      const [task] = await reopened.all('SELECT * FROM Tasks');
      assert.equal(task.task_title, 'Study');
      assert.equal(task.priority, 'Medium');
    } finally {
      await reopened.close();
    }
  }
});

test('Edit details and reschedule a completed task without changing its status or owner', async (t) => {
  const { register, request } = await setup(t);
  const owner = await register('Alex');
  const { token, userId } = owner;
  const created = await request('POST', '/tasks', sample, token);
  const route = '/tasks/' + created.data.taskId;
  assert.equal((await request('PUT', route, { status: 'Completed' }, token)).status, 204);
  const edit = {
    task_title: 'Final lab record',
    description: 'Include figures',
    priority: 'High',
    due_date: '2028-03-12',
  };
  assert.equal((await request('PATCH', route, { ...edit, user_id: userId + 1 }, token)).status, 403);
  assert.equal((await request('PATCH', route, edit, token)).status, 204);
  assert.equal((await request('PATCH', route, { ...edit, priority: 'bad' }, token)).status, 400);
  assert.equal((await request('PATCH', route, { ...edit, due_date: '2028-02-31' }, token)).status, 400);
  const list = await request('GET', '/tasks', undefined, token);
  assert.deepEqual(list.data.tasks, [
    { ...edit, id: created.data.taskId, status: 'Completed', user_id: userId },
  ]);
});
