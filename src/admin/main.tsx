import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import ErrorBoundary from './components/ErrorBoundary';
import './styles/lexend.css';
import './styles/theme.css';
import './components/Hero.css';
import './components/Tabs.css';
import './components/SectionCard.css';
import './styles/primitives.css';
import './features/LoginView.css';

/**
 * Bootstraps the lightweight admin SPA.
 */
const root = document.getElementById('root');

if (!root) {
  throw new Error('Unable to find admin root element');
}

// Theme: allow switching between light/dark, persisted in localStorage.
// Apply as early as possible to avoid a flash of the wrong theme.
if (typeof document !== 'undefined') {
  const key = 'lox.admin.theme';
  const stored = typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  const mode = stored === 'dark' || stored === 'light' || stored === 'system' ? stored : 'system';
  if (stored !== 'dark' && stored !== 'light' && stored !== 'system') {
    try {
      window.localStorage.setItem(key, 'system');
    } catch {
      // ignore
    }
  }
  const getSystemTheme = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  const apply = () => {
    const theme = mode === 'system' ? getSystemTheme() : mode;
    document.documentElement.dataset.theme = theme;
  };
  apply();
  if (mode === 'system' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
    } else if (typeof media.addListener === 'function') {
      media.addListener(onChange);
    }
  }
}

// Admin density: compact-only (historically called `dense`).
if (typeof document !== 'undefined') {
  document.documentElement.dataset.density = 'dense';
  try {
    window.localStorage.removeItem('lox.admin.density');
  } catch {
    // ignore
  }
}

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
