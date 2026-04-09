import React from 'react';
import Hero from './components/Hero';
import Tabs from './components/Tabs';
import SetupView from './features/SetupView';
import ContentView from './features/ContentView';
import ZonesView from './features/ZonesView';
import AudioView from './features/AudioView';
import LogsView from './features/LogsView';
import LoginView from './features/LoginView';
import { GlobalAlertProvider } from './components/GlobalAlert';
import ApiBaseModal from './components/ApiBaseModal';
import { ConfirmProvider } from './components/ConfirmDialog';
import { addApiHost, buildApiBase, DEFAULT_API_BASE, formatApiBaseForInput, setApiBase } from './config/apiConfig';
import { fetchAdminSession, getLastAdminUsername, loginAdmin, logoutAdmin } from './services/auth';
import type { AdminSession } from './services/auth';
import { fetchStatus } from './services/statusApi';
import type { StatusResponse } from './types/api';

const TAB_ORDER = ['setup', 'content', 'zones', 'audio', 'logs'] as const;
type TabKey = (typeof TAB_ORDER)[number];
const TAB_STORAGE_KEY = 'lox.admin.activeTab';

export function App(): JSX.Element {
  const getCurrentApiHost = React.useCallback((): string => {
    if (typeof window === 'undefined') return '';
    const stored = window.localStorage.getItem('lox.admin.apiBase') ?? '';
    return formatApiBaseForInput(stored).trim();
  }, []);
  const [currentApiHost, setCurrentApiHost] = React.useState(() => getCurrentApiHost());
  const [session, setSession] = React.useState<AdminSession | null>(null);
  const [authChecking, setAuthChecking] = React.useState(false);
  const [authSubmitting, setAuthSubmitting] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [authNotice, setAuthNotice] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<TabKey>(() => {
    if (typeof window === 'undefined') {
      return 'setup';
    }
    const stored = window.localStorage.getItem(TAB_STORAGE_KEY);
    if (stored && TAB_ORDER.includes(stored as TabKey)) {
      return stored as TabKey;
    }
    return 'setup';
  });
  const [tabPulse, setTabPulse] = React.useState(false);
  const [apiModalOpen, setApiModalOpen] = React.useState(false);
  const [apiInput, setApiInput] = React.useState('');
  const [apiError, setApiError] = React.useState<string | null>(null);
  const [apiSaving, setApiSaving] = React.useState(false);
  const [apiStatus, setApiStatus] = React.useState<StatusResponse | null>(null);
  const [headerScrolled, setHeaderScrolled] = React.useState(false);
  const [forceLogin, setForceLogin] = React.useState(false);
  const isAuthenticated = Boolean(session);
  const requiresLogin = forceLogin || (apiStatus?.paired === true && apiStatus?.authEnabled !== false);

  const checkApiStatus = React.useCallback(async (): Promise<StatusResponse | null> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const status = await fetchStatus(controller.signal);
      setApiStatus(status);
      if (status.paired === false) {
        setForceLogin(false);
      }
      return status;
    } catch {
      setApiStatus(null);
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = window.localStorage.getItem('lox.admin.apiBase') ?? '';
    const formatted = formatApiBaseForInput(stored);
    setApiInput(formatted);
    if (!stored) {
      checkApiStatus()
        .then((status) => {
          if (status) {
            window.localStorage.setItem('lox.admin.apiBase', DEFAULT_API_BASE);
            const localHost = window.location?.hostname ?? '';
            if (localHost) {
              addApiHost(localHost);
            }
            if (status.paired === false && localHost) {
              setApiInput(localHost);
            }
            setApiModalOpen(status.paired === false);
            setApiError(null);
          } else {
            setApiModalOpen(true);
            setApiError(null);
          }
        })
        .catch(() => {
          setApiModalOpen(true);
          setApiError(null);
        });
      return;
    }
    checkApiStatus()
      .then((status) => {
        if (!status) {
          setApiModalOpen(true);
          setApiError(null);
          return;
        }
        if (stored === DEFAULT_API_BASE) {
          const localHost = window.location?.hostname ?? '';
          if (localHost) {
            addApiHost(localHost);
            if (status.paired === false) {
              setApiInput(localHost);
            }
          }
        }
        setApiModalOpen(status.paired === false);
      })
      .catch(() => {
        setApiModalOpen(true);
        setApiError(null);
      });
  }, [checkApiStatus]);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TAB_STORAGE_KEY, tab);
    }
  }, [tab]);

  React.useEffect(() => {
    setSession(null);
    setAuthError(null);
    setAuthNotice(null);
    setAuthChecking(false);
    setForceLogin(false);
  }, [currentApiHost]);

  React.useEffect(() => {
    if (!requiresLogin) {
      setAuthChecking(false);
      return;
    }
    let cancelled = false;
    setAuthChecking(true);
    fetchAdminSession()
      .then((next) => {
        if (cancelled) return;
        setSession(next);
      })
      .catch(() => {
        if (cancelled) return;
        setSession(null);
      })
      .finally(() => {
        if (cancelled) return;
        setAuthChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [requiresLogin, currentApiHost]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => setHeaderScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  React.useEffect(() => {
    if (!apiModalOpen) return;
    if (apiStatus?.paired !== false) return;
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      await checkApiStatus();
    };
    const interval = window.setInterval(poll, 5000);
    poll();
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [apiModalOpen, apiStatus?.paired, checkApiStatus]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = () => {
      setApiStatus(null);
      setApiError(null);
      setApiModalOpen(true);
    };
    const resetAuth = () => {
      logoutAdmin().catch(() => undefined);
      setSession(null);
      setAuthError(null);
      setAuthNotice('Reauthentication required after server restart.');
      setForceLogin(true);
      setCurrentApiHost(getCurrentApiHost());
    };
    window.addEventListener('lox:open-api-wizard', handler);
    window.addEventListener('lox:auth-reset', resetAuth);
    return () => {
      window.removeEventListener('lox:open-api-wizard', handler);
      window.removeEventListener('lox:auth-reset', resetAuth);
    };
  }, [getCurrentApiHost]);

  const handleTabChange = React.useCallback(
    (next: TabKey) => {
      if (next === tab) return;
      setTab(next);
      setTabPulse((prev) => !prev);
    },
    [tab],
  );

  let content: JSX.Element | null = null;
  if (tab === 'setup') content = <SetupView />;
  if (tab === 'content') content = <ContentView />;
  if (tab === 'zones') content = <ZonesView />;
  if (tab === 'audio') content = <AudioView />;
  if (tab === 'logs') content = <LogsView />;

  if (requiresLogin && !isAuthenticated) {
    return (
      <>
        <LoginView
          initialUsername={getLastAdminUsername()}
          submitting={authSubmitting || authChecking}
          notice={authNotice}
          error={authError}
          onSubmit={async ({ username, password }) => {
            setAuthError(null);
            setAuthSubmitting(true);
            try {
              const nextSession = await loginAdmin(username, password);
              setSession(nextSession);
              setAuthNotice(null);
              setForceLogin(false);
            } catch (err) {
              setAuthError(err instanceof Error ? err.message : 'Unable to sign in. Try again.');
            } finally {
              setAuthSubmitting(false);
            }
          }}
        />
        <div className="app-version">Admin UI v{__APP_VERSION__}</div>
      </>
    );
  }

  return (
    <GlobalAlertProvider>
      <ConfirmProvider>
        <header className={`hero${headerScrolled ? ' is-scrolled' : ''}`}>
          <Hero />
          <Tabs
            active={tab}
            tabs={TAB_ORDER}
            onChange={handleTabChange}
            currentUserName={session?.username}
            onSignOut={
              isAuthenticated
                ? () => {
                    logoutAdmin().catch(() => undefined);
                    setSession(null);
                    setAuthError(null);
                    setAuthNotice(null);
                    setForceLogin(false);
                    setApiModalOpen(false);
                  }
                : undefined
            }
          />
        </header>

        <main id="app">
          <div className="tab-shell">
            <div
              className={`tab-shell__inner ${tabPulse ? 'tab-shell__inner--pulse-a' : 'tab-shell__inner--pulse-b'}`}
            >
              {content}
            </div>
          </div>
        </main>
        <div className="app-version">Admin UI v{__APP_VERSION__}</div>
        <ApiBaseModal
          open={apiModalOpen}
          value={apiInput}
          error={apiError}
          saving={apiSaving}
          status={apiStatus}
          onChange={setApiInput}
          onSubmit={async () => {
            setApiError(null);
            const next = buildApiBase(apiInput);
            if (!next) {
              setApiError('Please enter a valid IP or hostname.');
              return;
            }
            setApiSaving(true);
            setApiBase(next);
            setCurrentApiHost(formatApiBaseForInput(next));
            const status = await checkApiStatus();
            if (!status) {
              setApiError('Unable to reach AudioServer at that address.');
            } else if (status.paired === false) {
              setApiModalOpen(true);
              setApiError(null);
            } else {
              const host = formatApiBaseForInput(next);
              if (host) {
                addApiHost(host);
              }
              logoutAdmin().catch(() => undefined);
              setSession(null);
              setAuthError(null);
              setAuthNotice(null);
              setForceLogin(false);
              setApiModalOpen(false);
              setApiError(null);
              window.location.reload();
            }
            setApiSaving(false);
          }}
          onContinue={() => setApiModalOpen(false)}
        />
      </ConfirmProvider>
    </GlobalAlertProvider>
  );
}
