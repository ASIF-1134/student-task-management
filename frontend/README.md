# Student Planner frontend

Use the [root setup instructions](../README.md#run-locally) to start both the API and the React app.

The dashboard lives in [Dashboard.js](src/pages/Dashboard.js). It searches titles and notes, filters by status and groups unfinished work above completed tasks. [AuthContext.js](src/context/AuthContext.js) manages sign-in and expiry. The [Axios client](src/services/api.js) sends the current session token on task requests.

Run `npm run build` from this directory to create the production bundle in `build/`. When serving it locally, route unknown frontend paths to `index.html` so refreshing the dashboard works with React Router.
