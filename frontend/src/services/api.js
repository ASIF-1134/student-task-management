import axios from 'axios';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://127.0.0.1:4000',
  timeout: 12000,
});

export const sessionKey = 'student-planner.session';

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(sessionKey);
  if (token && config.url.startsWith('/tasks')) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
