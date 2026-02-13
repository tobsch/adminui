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
  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = stored === 'dark' || stored === 'light' ? stored : prefersDark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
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
