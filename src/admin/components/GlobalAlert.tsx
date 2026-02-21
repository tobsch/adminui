import React from 'react';
import './GlobalAlert.css';

export type AlertTone = 'success' | 'error' | 'warn' | 'info';

type AlertPayload =
  | {
      tone: AlertTone;
      title?: string;
      message: string;
    }
  | null;

type GlobalAlertContextValue = {
  push: (alert: { tone?: AlertTone; type?: 'success' | 'error'; title?: string; message: string }) => void;
};

const GlobalAlertContext = React.createContext<GlobalAlertContextValue | null>(null);
const ALERT_TIMEOUT_MS = 5000;

function ToneIcon({ tone }: { tone: AlertTone }): JSX.Element {
  if (tone === 'success') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 12.5 9.3 17 19 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (tone === 'error') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M8 8 16 16M16 8 8 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (tone === 'warn') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 8v5m0 3h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M10.3 3.9 2.8 17a2 2 0 0 0 1.7 3h14.9a2 2 0 0 0 1.8-3L13.7 3.9a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 10.5v6m0-10h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function GlobalAlertProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [alert, setAlert] = React.useState<AlertPayload>(null);
  const [hiding, setHiding] = React.useState(false);
  const timerRef = React.useRef<number | null>(null);
  const hideTimerRef = React.useRef<number | null>(null);
  const layerRef = React.useRef<HTMLDivElement | null>(null);

  const push = React.useCallback((payload: { tone?: AlertTone; type?: 'success' | 'error'; title?: string; message: string }) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    setHiding(false);
    const tone = payload.tone ?? payload.type ?? 'info';
    setAlert({ tone, title: payload.title, message: payload.message });
    timerRef.current = window.setTimeout(() => {
      setHiding(true);
      hideTimerRef.current = window.setTimeout(() => {
        setAlert(null);
        setHiding(false);
        hideTimerRef.current = null;
      }, 220);
      timerRef.current = null;
    }, ALERT_TIMEOUT_MS);
  }, []);

  React.useEffect(
    () => () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
      }
    },
    [],
  );

  React.useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return undefined;
    const header = document.querySelector<HTMLElement>('header.hero');
    const updateTopOffset = () => {
      const fallbackTop = 120;
      const headerBottom = header?.getBoundingClientRect().bottom;
      const nextTop =
        typeof headerBottom === 'number' && Number.isFinite(headerBottom)
          ? Math.max(fallbackTop, Math.ceil(headerBottom + 10))
          : fallbackTop;
      layer.style.setProperty('--global-alert-top', `${nextTop}px`);
    };
    updateTopOffset();
    window.addEventListener('resize', updateTopOffset, { passive: true });
    let observer: ResizeObserver | null = null;
    if (header && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateTopOffset);
      observer.observe(header);
    }
    return () => {
      window.removeEventListener('resize', updateTopOffset);
      observer?.disconnect();
    };
  }, []);

  return (
    <GlobalAlertContext.Provider value={{ push }}>
      <div ref={layerRef} className="global-alert-layer" aria-live="polite" aria-atomic="true">
        {alert && (
          <div
            className={`global-alert global-alert--${alert.tone} ${hiding ? 'is-hiding' : ''}`}
            role={alert.tone === 'error' ? 'alert' : 'status'}
          >
            <div className="global-alert__tone" aria-hidden="true">
              <ToneIcon tone={alert.tone} />
            </div>
            <div className="global-alert__content">
              {alert.title ? <div className="global-alert__title">{alert.title}</div> : null}
              <div className="global-alert__message">{alert.message}</div>
              <div className="global-alert__timer" style={{ animationDuration: `${ALERT_TIMEOUT_MS}ms` }} aria-hidden="true" />
            </div>
          </div>
        )}
      </div>
      {children}
    </GlobalAlertContext.Provider>
  );
}

export function useGlobalAlert(): GlobalAlertContextValue {
  const ctx = React.useContext(GlobalAlertContext);
  if (!ctx) {
    throw new Error('useGlobalAlert must be used within GlobalAlertProvider');
  }
  return ctx;
}
