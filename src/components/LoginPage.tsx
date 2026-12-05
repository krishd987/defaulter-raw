import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Eye, EyeOff, ArrowRight, AlertCircle, KeyRound } from 'lucide-react';

interface LoginPageProps {
  onLogin: () => void;
}

const ACCESS_PASSCODE = '6969';

export const LoginPage: React.FC<LoginPageProps> = ({ onLogin }) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.trim() === ACCESS_PASSCODE) {
      setError('');
      onLogin();
    } else {
      setError('Incorrect passcode.');
      setShakeKey((k) => k + 1);
      setPassword('');
    }
  };

  return (
    <div className="login-shell">
      <motion.div
        key={shakeKey}
        initial={{ opacity: 0, y: 8 }}
        animate={
          error
            ? { opacity: 1, y: 0, x: [0, -6, 6, -4, 4, 0] }
            : { opacity: 1, y: 0 }
        }
        transition={{ duration: error ? 0.3 : 0.25, ease: 'easeOut' }}
        className="login-card"
      >
        <div className="login-header">
          <div className="login-eyebrow">
            <KeyRound size={13} strokeWidth={1.15} />
            <span>RAW · 2026–2027</span>
          </div>
          <h1>Attendance Ledger</h1>
          <p>Enter the team passcode to access attendance records and exports.</p>
        </div>

        <form onSubmit={handleSubmit} className="login-form">
          <label htmlFor="access-password" className="login-label">
            Passcode
          </label>
          <div className={`login-input-wrap ${error ? 'has-error' : ''}`}>
            <Lock size={16} strokeWidth={1.15} className="login-input-icon" />
            <input
              id="access-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="••••"
              autoFocus
              autoComplete="current-password"
              className="login-input"
            />
            <button
              type="button"
              className="login-eye-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide passcode' : 'Show passcode'}
            >
              {showPassword ? (
                <EyeOff size={16} strokeWidth={1.15} />
              ) : (
                <Eye size={16} strokeWidth={1.15} />
              )}
            </button>
          </div>

          {error && (
            <div className="login-error" role="alert">
              <AlertCircle size={14} strokeWidth={1.15} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="login-submit-btn">
            <span>Unlock</span>
            <ArrowRight size={16} strokeWidth={1.15} />
          </button>
        </form>
      </motion.div>
    </div>
  );
};
