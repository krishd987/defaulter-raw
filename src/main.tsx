import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LoginPage } from './components/LoginPage';
import './index.css';

const AUTH_STORAGE_KEY = 'raw_auth_unlocked';

function AuthGate() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(AUTH_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  if (!unlocked) {
    return (
      <LoginPage
        onLogin={() => {
          try {
            sessionStorage.setItem(AUTH_STORAGE_KEY, 'true');
          } catch {
            // ignore storage errors
          }
          setUnlocked(true);
        }}
      />
    );
  }

  const handleLock = () => {
    try {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setUnlocked(false);
  };

  return <App onLock={handleLock} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate />
  </StrictMode>
);
