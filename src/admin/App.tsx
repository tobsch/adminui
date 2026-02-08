import React from 'react';
import Hero from './components/Hero';
import Tabs from './components/Tabs';
import SectionCard from './components/SectionCard';
import SetupView from './features/SetupView';
import ContentView from './features/ContentView';
import ZonesView from './features/ZonesView';
import AudioView from './features/AudioView';
import LogsView from './features/LogsView';
import { GlobalAlertProvider } from './components/GlobalAlert';
import ApiBaseModal from './components/ApiBaseModal';
import { ConfirmProvider } from './components/ConfirmDialog';
import { addApiHost, buildApiBase, DEFAULT_API_BASE, formatApiBaseForInput, setApiBase } from './config/apiConfig';
import { fetchStatus } from './services/statusApi';
import type { StatusResponse } from './types/api';

const TAB_ORDER = ['setup', 'content', 'zones', 'audio', 'logs'] as const;
type TabKey = (typeof TAB_ORDER)[number];
const TAB_STORAGE_KEY = 'lox.admin.activeTab';

export function App(): JSX.Element {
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

  const checkApiStatus = React.useCallback(async (): Promise<StatusResponse | null> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const status = await fetchStatus(controller.signal);
      setApiStatus(status);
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
    window.addEventListener('lox:open-api-wizard', handler);
    return () => window.removeEventListener('lox:open-api-wizard', handler);
  }, []);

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

  return (
    <GlobalAlertProvider>
      <ConfirmProvider>
        <header className={`hero${headerScrolled ? ' is-scrolled' : ''}`}>
          <Hero />
          <Tabs active={tab} tabs={TAB_ORDER} onChange={handleTabChange} />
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
