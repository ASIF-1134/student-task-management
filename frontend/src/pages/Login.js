import React, { useState, useContext } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogIn, Eye, EyeOff } from 'lucide-react';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import './Auth.css';

const Login = () => {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const { state } = useLocation();
  const { login, expired } = useContext(AuthContext);
  const [error, setError] = useState(expired ? 'Your session expired. Please sign in again.' : '');
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/login', {
        email: formData.email,
        password: formData.password,
      });
      login(data.token);
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to sign in. Check the API connection.');
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="auth-header">
          <LogIn className="auth-icon" />
          <h2>Student Planner</h2>
          <p>
            {state?.registered
              ? 'Account created. Sign in to get started.'
              : 'Sign in to manage your tasks.'}
          </p>
        </div>

        {error && (
          <div role="alert" className="auth-error">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="input-group">
            <input
              type="email"
              name="email"
              aria-label="Email address"
              autoComplete="email"
              placeholder="Email address"
              value={formData.email}
              onChange={handleChange}
              required
            />
          </div>
          <div className="input-group password-input-container">
            <input
              type={showPassword ? 'text' : 'password'}
              name="password"
              aria-label="Password"
              autoComplete="current-password"
              placeholder="Password"
              value={formData.password}
              onChange={handleChange}
              required
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
          <button type="submit" className="btn btn-primary btn-full">
            Sign In
          </button>
        </form>

        <div className="auth-footer">
          Don't have an account? <Link to="/register">Sign up</Link>
        </div>
      </div>
    </div>
  );
};

export default Login;
