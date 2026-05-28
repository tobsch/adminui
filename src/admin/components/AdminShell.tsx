import React from 'react';
import Shell from './Shell';
import PairingModal from './PairingModal';
import type { TabConfig } from '../tabsConfig';
import type { StatusResponse } from '../types/api';

const TAB_STORAGE_KEY = 'lox.admin.activeTab';

type AdminShellProps = {
  tabs: readonly TabConfig[];
  apiStatus: StatusResponse | null;
  refreshApiStatus: () => Promise<StatusResponse | null>;
  currentUserName?: string;
  onSignOut?: () => void;
};

function readStoredTab(tabs: readonly TabConfig[]): string {
  const fallback = tabs[0]?.key ?? '';
  if (typeof window === 'undefined') return fallback;
  const stored = window.localStorage.getItem(TAB_STORAGE_KEY);
  if (stored && tabs.some((t) => t.key === stored)) return stored;
  return fallback;
}

export default function AdminShell({
  tabs,
  apiStatus,
  refreshApiStatus,
  currentUserName,
  onSignOut,
}: AdminShellProps): JSX.Element {
  const [tabKey, setTabKey] = React.useState<string>(() => readStoredTab(tabs));
  const [tabPulse, setTabPulse] = React.useState(false);
  const [pairingModalOpen, setPairingModalOpen] = React.useState<boolean>(
    () => apiStatus?.paired === false,
  );

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TAB_STORAGE_KEY, tabKey);
    }
  }, [tabKey]);

  React.useEffect(() => {
    if (apiStatus?.paired === false) setPairingModalOpen(true);
  }, [apiStatus?.paired]);

  React.useEffect(() => {
    if (!pairingModalOpen) return;
    if (apiStatus?.paired !== false) return;
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      await refreshApiStatus();
    };
    const interval = window.setInterval(poll, 5000);
    poll();
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [pairingModalOpen, apiStatus?.paired, refreshApiStatus]);

  const handleTabChange = React.useCallback(
    (next: string) => {
      if (next === tabKey) return;
      setTabKey(next);
      setTabPulse((prev) => !prev);
    },
    [tabKey],
  );

  const activeTab = tabs.find((t) => t.key === tabKey) ?? tabs[0];
  const ActiveView = activeTab?.component;

  return (
    <>
      <Shell
        tabs={tabs}
        activeTab={tabKey}
        onTabChange={handleTabChange}
        currentUserName={currentUserName}
        onSignOut={onSignOut}
      >
        <div className="tab-shell">
          <div
            className={`tab-shell__inner ${tabPulse ? 'tab-shell__inner--pulse-a' : 'tab-shell__inner--pulse-b'}`}
          >
            {ActiveView ? <ActiveView /> : null}
          </div>
        </div>
      </Shell>
      <PairingModal
        open={pairingModalOpen}
        status={apiStatus}
        onContinue={() => setPairingModalOpen(false)}
      />
    </>
  );
}
