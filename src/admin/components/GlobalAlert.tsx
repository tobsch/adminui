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

export function GlobalAlertProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [alert, setAlert] = React.useState<AlertPayload>(null);
  const [hiding, setHiding] = React.useState(false);
  const timerRef = React.useRef<number | null>(null);
  const hideTimerRef = React.useRef<number | null>(null);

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
    }, 5000);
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

  return (
    <GlobalAlertContext.Provider value={{ push }}>
      <div className="global-alert-layer" aria-live="polite" aria-atomic="true">
        {alert && (
          <div
            className={`global-alert global-alert--${alert.tone} ${hiding ? 'is-hiding' : ''}`}
            role={alert.tone === 'error' ? 'alert' : 'status'}
          >
            <div className="global-alert__content">
              {alert.title ? <div className="global-alert__title">{alert.title}</div> : null}
              <div className="global-alert__message">{alert.message}</div>
            </div>
            <button
              type="button"
              className="global-alert__dismiss"
              aria-label="Dismiss notification"
              onClick={() => {
                if (timerRef.current) window.clearTimeout(timerRef.current);
                if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
                setAlert(null);
                setHiding(false);
                timerRef.current = null;
                hideTimerRef.current = null;
              }}
            >
              ×
            </button>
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
