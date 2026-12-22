import React, { createContext, useCallback, useState } from 'react';
import { sessionKey } from '../services/api';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => sessionStorage.getItem(sessionKey));
  const [expired, setExpired] = useState(false);

  const login = (token) => {
    sessionStorage.setItem(sessionKey, token);
    setExpired(false);
    setUser(token);
  };

  const logout = useCallback((sessionExpired = false) => {
    sessionStorage.removeItem(sessionKey);
    setExpired(sessionExpired);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, expired, login, logout }}>{children}</AuthContext.Provider>
  );
};
