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

// Admin density: default to `dense`, but allow user preference via localStorage.
if (typeof document !== 'undefined') {
  const key = 'lox.admin.density';
  const stored = typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  const density = stored === 'comfortable' ? 'comfortable' : 'dense';
  document.documentElement.dataset.density = density;
}

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
