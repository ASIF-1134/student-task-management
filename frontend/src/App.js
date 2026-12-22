import React, { useContext } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, AuthContext } from './context/AuthContext';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';

function AppRoutes() {
  const { user } = useContext(AuthContext);
  const redirect = <Navigate to={user ? '/dashboard' : '/login'} replace />;
  return (
    <Routes>
      <Route path="/login" element={user ? redirect : <Login />} />
      <Route path="/register" element={user ? redirect : <Register />} />
      <Route path="/dashboard" element={user ? <Dashboard /> : redirect} />
      <Route path="*" element={redirect} />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
