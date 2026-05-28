import React from 'react';
import AdminShell from './components/AdminShell';
import Shell from './components/Shell';
import { GlobalAlertProvider } from './components/GlobalAlert';
import { ConfirmProvider } from './components/ConfirmDialog';
import LoginView from './features/LoginView';
import InterfaceChooserView from './features/InterfaceChooserView';
import { ADMIN_TABS } from './tabsConfig';
import { fetchAdminSession, getLastAdminUsername, loginAdmin, logoutAdmin } from './services/auth';
import type { AdminSession } from './services/auth';
import { fetchStatus } from './services/statusApi';
import type { StatusResponse } from './types/api';

type Mode = 'login' | 'chooser' | 'shell';

function readChooserFlag(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('chooser') === '1';
}

export function App(): JSX.Element {
  const [session, setSession] = React.useState<AdminSession | null>(null);
  const [authChecking, setAuthChecking] = React.useState(false);
  const [authSubmitting, setAuthSubmitting] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [authNotice, setAuthNotice] = React.useState<string | null>(null);
  const [forceLogin, setForceLogin] = React.useState(false);
  const [apiStatus, setApiStatus] = React.useState<StatusResponse | null>(null);
  const [showChooser, setShowChooser] = React.useState<boolean>(() => readChooserFlag());

  const isAuthenticated = Boolean(session);
  const requiresLogin = forceLogin || (apiStatus?.paired === true && apiStatus?.authEnabled !== false);

  const refreshApiStatus = React.useCallback(async (): Promise<StatusResponse | null> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const status = await fetchStatus(controller.signal);
      setApiStatus(status);
      if (status.paired === false) setForceLogin(false);
      return status;
    } catch {
      setApiStatus(null);
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  React.useEffect(() => {
    void refreshApiStatus();
  }, [refreshApiStatus]);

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
  }, [requiresLogin]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const resetAuth = () => {
      logoutAdmin().catch(() => undefined);
      setSession(null);
      setAuthError(null);
      setAuthNotice('Reauthentication required after server restart.');
      setForceLogin(true);
    };
    window.addEventListener('lox:auth-reset', resetAuth);
    return () => window.removeEventListener('lox:auth-reset', resetAuth);
  }, []);

  const chooseAdmin = React.useCallback(() => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('chooser');
      const search = url.searchParams.toString();
      window.history.replaceState(null, '', `${url.pathname}${search ? `?${search}` : ''}${url.hash}`);
    }
    setShowChooser(false);
  }, []);

  const handleLogin = React.useCallback(async ({ username, password }: { username: string; password: string }) => {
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
  }, []);

  const handleSignOut = React.useCallback(() => {
    logoutAdmin().catch(() => undefined);
    setSession(null);
    setAuthError(null);
    setAuthNotice(null);
    setForceLogin(false);
  }, []);

  const mode: Mode = (() => {
    if (requiresLogin && !isAuthenticated) return 'login';
    if (showChooser) return 'chooser';
    return 'shell';
  })();

  let body: JSX.Element;
  if (mode === 'login') {
    body = (
      <Shell>
        <LoginView
          initialUsername={getLastAdminUsername()}
          submitting={authSubmitting || authChecking}
          notice={authNotice}
          error={authError}
          onSubmit={handleLogin}
        />
      </Shell>
    );
  } else if (mode === 'chooser') {
    body = (
      <Shell>
        <InterfaceChooserView onChooseAdmin={chooseAdmin} />
      </Shell>
    );
  } else {
    body = (
      <AdminShell
        tabs={ADMIN_TABS}
        apiStatus={apiStatus}
        refreshApiStatus={refreshApiStatus}
        currentUserName={session?.username}
        onSignOut={isAuthenticated ? handleSignOut : undefined}
      />
    );
  }

  return (
    <GlobalAlertProvider>
      <ConfirmProvider>{body}</ConfirmProvider>
    </GlobalAlertProvider>
  );
}
