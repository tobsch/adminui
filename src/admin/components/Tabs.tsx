import React from 'react';
import './Tabs.css';
import {
  buildApiBase,
  formatApiBaseForInput,
  getApiHostHistory,
  removeApiHost,
  setApiBase,
} from '../config/apiConfig';

type TabKey = string;

interface TabsProps {
  active: TabKey;
  tabs: readonly TabKey[];
  onChange(tab: TabKey): void;
}

export default function Tabs({ active, tabs, onChange }: TabsProps): JSX.Element {
  const [apiHost, setApiHost] = React.useState('');
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [hostHistory, setHostHistory] = React.useState<string[]>([]);
  const accountRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const load = () => {
      const stored = window.localStorage.getItem('lox.admin.apiBase') ?? '';
      setApiHost(formatApiBaseForInput(stored));
      setHostHistory(getApiHostHistory());
    };
    load();
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  }, []);

  React.useEffect(() => {
    if (!menuOpen) return;
    setHostHistory(getApiHostHistory());
    const stored = window.localStorage.getItem('lox.admin.apiBase') ?? '';
    setApiHost(formatApiBaseForInput(stored));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (accountRef.current && target && accountRef.current.contains(target)) return;
      setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [menuOpen]);

  const accountDetail = apiHost || hostHistory[0] || 'Default';
  const menuHosts = apiHost ? [apiHost, ...hostHistory.filter((host) => host !== apiHost)] : hostHistory;

  return (
    <nav className="tabs" aria-label="Admin navigation">
      <div className="tabs__inner">
        <ul>
          {tabs.map((tab) => (
            <li key={tab}>
              <button
                type="button"
                className={active === tab ? 'active' : ''}
                onClick={() => onChange(tab)}
              >
                <span className="tabs__label">{formatLabel(tab)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div ref={accountRef} className="tabs-account" aria-label="Signed in account">
        <button
          type="button"
          className="tabs-account__trigger"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setMenuOpen((prev) => !prev);
          }}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <span className="tabs-account__avatar" aria-hidden="true">
            <i className="ar-icon--size-x24 icon-user-circle-single" aria-hidden="true" />
          </span>
          <div className="tabs-account__meta">
            <span className="tabs-account__name">Admin</span>
            <span className="tabs-account__role">{accountDetail}</span>
          </div>
        </button>
        {menuOpen && (
          <div className="tabs-account__menu" role="menu">
            <div className="tabs-account__menu-title">AudioServers</div>
            {menuHosts.length ? (
              menuHosts.map((host) => (
                <div key={host} className="tabs-account__menu-row">
                  <button
                    type="button"
                    className={`tabs-account__menu-item${host === apiHost ? ' is-active' : ''}`}
                    onClick={() => {
                      const next = buildApiBase(host);
                      if (!next) return;
                      setApiBase(next);
                      window.location.reload();
                    }}
                    role="menuitem"
                  >
                    <span className="tabs-account__menu-left">
                      <span className="tabs-account__menu-host">{host}</span>
                      {host === apiHost ? <span className="tabs-account__menu-state">Current</span> : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="tabs-account__menu-remove"
                    onClick={(event) => {
                      event.stopPropagation();
                      removeApiHost(host);
                      const nextHosts = getApiHostHistory();
                      setHostHistory(nextHosts);
                      if (host !== apiHost) return;
                      if (nextHosts.length > 0) {
                        const nextBase = buildApiBase(nextHosts[0]);
                        if (nextBase) {
                          setApiBase(nextBase);
                          window.location.reload();
                          return;
                        }
                      }
                      setApiBase(null);
                      setMenuOpen(false);
                      window.dispatchEvent(new Event('lox:open-api-wizard'));
                    }}
                    aria-label={`Remove ${host}`}
                    title="Remove"
                  >
                    <span className="tabs-account__menu-remove-x" aria-hidden="true">x</span>
                  </button>
                </div>
              ))
            ) : (
              <div className="tabs-account__menu-empty">No saved hosts yet</div>
            )}
            <button
              type="button"
              className="tabs-account__menu-item tabs-account__menu-item--action"
              onClick={() => {
                setMenuOpen(false);
                window.dispatchEvent(new Event('lox:open-api-wizard'));
              }}
              role="menuitem"
            >
              <span className="tabs-account__menu-host">Add AudioServer…</span>
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}

function formatLabel(value: string): string {
  if (!value) return '';
  if (value === 'insight') return 'Insight';
  if (value === 'audio') return 'Sessions';
  return value.charAt(0).toUpperCase() + value.slice(1);
}
