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
type UiTheme = 'light' | 'dark' | 'system';
type EffectiveTheme = 'light' | 'dark';
const THEME_STORAGE_KEY = 'lox.admin.theme';

interface TabsProps {
  active: TabKey;
  tabs: readonly TabKey[];
  onChange(tab: TabKey): void;
  onSignOut?(): void;
  currentUserName?: string;
}

export default function Tabs({ active, tabs, onChange, onSignOut, currentUserName }: TabsProps): JSX.Element {
  const [apiHost, setApiHost] = React.useState('');
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [hostHistory, setHostHistory] = React.useState<string[]>([]);
  const [systemTheme, setSystemTheme] = React.useState<EffectiveTheme>(() => resolveSystemTheme());
  const [theme, setTheme] = React.useState<UiTheme>(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem(THEME_STORAGE_KEY) : null;
    if (stored === 'dark' || stored === 'light' || stored === 'system') return stored;
    return 'system';
  });
  const accountRef = React.useRef<HTMLDivElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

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

  React.useEffect(() => {
    if (!menuOpen) return;
    window.setTimeout(() => {
      const first = menuRef.current?.querySelector<HTMLElement>('button:not(:disabled)');
      first?.focus?.();
    }, 0);
  }, [menuOpen]);

  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    if (theme !== 'system') {
      document.documentElement.dataset.theme = theme;
      return;
    }

    const applySystemTheme = () => {
      const next = resolveSystemTheme();
      setSystemTheme(next);
      document.documentElement.dataset.theme = next;
    };

    applySystemTheme();
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applySystemTheme();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    if (typeof media.addListener === 'function') {
      media.addListener(onChange);
      return () => media.removeListener(onChange);
    }
    return undefined;
  }, [theme]);

  const accountDetail = apiHost || hostHistory[0] || 'No AudioServer';
  const displayUser = currentUserName?.trim() || 'Admin';
  const menuHosts = apiHost ? [apiHost, ...hostHistory.filter((host) => host !== apiHost)] : hostHistory;
  const themeLabel =
    theme === 'system' ? `System (${systemTheme === 'dark' ? 'Dark' : 'Light'})` : theme === 'dark' ? 'Dark' : 'Light';

  return (
    <nav className="tabs" aria-label="Admin navigation">
      <div className="tabs__inner">
        <ul
          onKeyDown={(event) => {
            if (!tabs.length) return;
            const idx = tabs.findIndex((t) => t === active);
            const current = idx >= 0 ? idx : 0;
            const moveTo = (nextIndex: number) => {
              const nextTab = tabs[nextIndex];
              if (!nextTab) return;
              onChange(nextTab);
              tabRefs.current[nextIndex]?.focus?.();
            };
            if (event.key === 'ArrowRight') {
              event.preventDefault();
              moveTo((current + 1) % tabs.length);
            } else if (event.key === 'ArrowLeft') {
              event.preventDefault();
              moveTo((current - 1 + tabs.length) % tabs.length);
            } else if (event.key === 'Home') {
              event.preventDefault();
              moveTo(0);
            } else if (event.key === 'End') {
              event.preventDefault();
              moveTo(tabs.length - 1);
            }
          }}
        >
          {tabs.map((tab) => (
            <li key={tab}>
              <button
                type="button"
                className={active === tab ? 'active' : ''}
                onClick={() => onChange(tab)}
                ref={(node) => {
                  const index = tabs.findIndex((t) => t === tab);
                  if (index >= 0) tabRefs.current[index] = node;
                }}
                aria-current={active === tab ? 'page' : undefined}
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
          onClick={(event) => {
            event.stopPropagation();
            setMenuOpen((prev) => !prev);
          }}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setMenuOpen(true);
            } else if (event.key === 'Escape') {
              event.preventDefault();
              setMenuOpen(false);
            }
          }}
        >
          <span className="tabs-account__avatar" aria-hidden="true">
            <i className="ar-icon--size-x24 icon-user-circle-single" aria-hidden="true" />
          </span>
          <div className="tabs-account__meta">
            <span className="tabs-account__name">{displayUser}</span>
            <span className="tabs-account__role">{accountDetail}</span>
          </div>
        </button>
	        {menuOpen && (
	          <div
            ref={menuRef}
            className="tabs-account__menu"
            role="menu"
            onKeyDownCapture={(event) => {
              const root = menuRef.current;
              if (!root) return;
              const items = Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled)'));
              if (!items.length) return;
              const activeEl = document.activeElement as HTMLElement | null;
              const currentIndex = activeEl ? items.indexOf(activeEl) : -1;
              const focusAt = (index: number) => {
                const next = items[index];
                next?.focus?.();
              };
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                focusAt((currentIndex + 1) % items.length);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                focusAt((currentIndex - 1 + items.length) % items.length);
              } else if (event.key === 'Home') {
                event.preventDefault();
                focusAt(0);
              } else if (event.key === 'End') {
                event.preventDefault();
                focusAt(items.length - 1);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setMenuOpen(false);
              }
            }}
	          >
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
                      window.dispatchEvent(new Event('lox:auth-reset'));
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
	            <div className="tabs-account__menu-sep" role="separator" aria-hidden="true" />
	            <div className="tabs-account__menu-title">Appearance</div>
	            <button
	              type="button"
	              className="tabs-account__menu-item tabs-account__menu-item--toggle"
	              onClick={() => {
	                const next: UiTheme = theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system';
	                setTheme(next);
	                try {
	                  window.localStorage.setItem(THEME_STORAGE_KEY, next);
	                } catch {
	                  // ignore
	                }
	                if (next !== 'system') {
	                  document.documentElement.dataset.theme = next;
	                }
	              }}
	              role="menuitem"
	            >
	              <span className="tabs-account__menu-left">
	                <span className="tabs-account__menu-host">Theme</span>
	                <span className="tabs-account__menu-state">{themeLabel}</span>
	              </span>
	            </button>
              {onSignOut ? (
                <>
                  <div className="tabs-account__menu-sep" role="separator" aria-hidden="true" />
                  <button
                    type="button"
                    className="tabs-account__menu-item tabs-account__menu-item--danger"
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    role="menuitem"
                  >
                    <span className="tabs-account__menu-host">Sign out</span>
                  </button>
                </>
              ) : null}
	          </div>
	        )}
      </div>
    </nav>
  );
}

function resolveSystemTheme(): EffectiveTheme {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function formatLabel(value: string): string {
  if (!value) return '';
  if (value === 'insight') return 'Insight';
  if (value === 'audio') return 'Sessions';
  return value.charAt(0).toUpperCase() + value.slice(1);
}
