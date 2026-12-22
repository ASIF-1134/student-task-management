# Student Task Management

A full-stack planner for assignments, lab work and project deadlines. The dashboard puts unfinished tasks first, in due-date order. Marking a task complete moves it to the bottom of the list and updates the progress bar. You can also edit a title, change a deadline or adjust priority without losing the task’s completion status.

**React · Node.js · Express · SQLite**

[Setup](#run-locally) · [API](#how-a-task-is-saved) · [Tests](#tests) · [Stock Price Prediction using LSTM](docs/stock-price-prediction/)

![Student Planner showing four sample tasks, priority labels and 25% completion](docs/dashboard.png)

## Run locally

Use Node.js 22 or 24 with npm. The API and React app run in separate terminals.

**Terminal 1** — from the repository root

```sh
npm ci
npm start
```

**Terminal 2** — from the same root

```sh
cd frontend
npm ci
npm start
```

Open [localhost:3000](http://localhost:3000). Choose **Sign up**, create a local account with a test email and an eight-character or longer password, then sign in. The API listens on `127.0.0.1:4000` and creates `taskmanager.db` on first use.

Try adding “Submit lab record” with a due date of today. Add a second task, complete one of them, then switch to **Pending**. The progress bar stays at 50% because it counts all your tasks, even when a filter hides one. Search matches both titles and notes. Use the pencil to reschedule a task. The form restores any unfinished new task when you save or cancel the edit.

## How a task is saved

1. React sends the title, notes, priority and due date to the Express API through Axios.
2. The API verifies the signed session, gets the account ID from it and validates the task fields.
3. SQLite stores the task with that account ID. The API checks ownership again before any update or deletion.
4. The dashboard reloads the list and calculates progress. A deadline is a calendar date, so the app compares it with the local date without converting it to a UTC timestamp.

| Request | Purpose |
| --- | --- |
| `POST /register` | Create a local account with a bcrypt password hash |
| `POST /login` | Start a one-hour session |
| `GET /tasks` | Get the signed-in account’s tasks |
| `POST /tasks` | Add a task with Low, Medium or High priority |
| `PATCH /tasks/:id` | Save the title, notes, due date and priority together |
| `PUT /tasks/:id` | Change the status to Pending or Completed |
| `DELETE /tasks/:id` | Remove one task |

## Tests

Run these commands from the root.

```sh
npm test
npm run build --prefix frontend
```

The test command runs the [API tests](test/tasks.test.js) and the separate [forecasting checks](docs/stock-price-prediction/). The API tests use isolated databases. One test creates two accounts and checks that the second account cannot see, change or remove the first account’s task. Another reopens an older database twice to check that adding task priorities preserves existing records.

## Local configuration

The default signing key is generated in memory. Restarting the API ends active sessions and keeps saved tasks. Set a random `JWT_SECRET` of at least 32 bytes in the server environment if sessions need to survive restarts. Use `DB_PATH` to choose a different SQLite file. If you change the API’s `PORT`, set `REACT_APP_API_URL` in the frontend to match.

This is a local project. The browser holds the session token in tab storage. Sign-out removes the local token. A production deployment would also need HTTPS, sign-in rate limits and a session revocation strategy. Keep databases, environment files and real account data out of Git.
