import React from 'react';
import './Tabs.css';

export type TabDescriptor = {
  key: string;
  label: string;
};

interface TabsProps {
  active: string;
  tabs: readonly TabDescriptor[];
  onChange(tab: string): void;
  onSignOut?(): void;
  currentUserName?: string;
}

export default function Tabs({ active, tabs, onChange, onSignOut, currentUserName }: TabsProps): JSX.Element {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const accountRef = React.useRef<HTMLDivElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  React.useEffect(() => {
    if (!menuOpen) return;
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

  const displayUser = currentUserName?.trim() || 'Admin';

  return (
    <nav className="tabs" aria-label="Admin navigation">
      <div className="tabs__inner">
        <ul
          onKeyDown={(event) => {
            if (!tabs.length) return;
            const idx = tabs.findIndex((t) => t.key === active);
            const current = idx >= 0 ? idx : 0;
            const moveTo = (nextIndex: number) => {
              const nextTab = tabs[nextIndex];
              if (!nextTab) return;
              onChange(nextTab.key);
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
          {tabs.map((tab, index) => (
            <li key={tab.key}>
              <button
                type="button"
                className={active === tab.key ? 'active' : ''}
                onClick={() => onChange(tab.key)}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                aria-current={active === tab.key ? 'page' : undefined}
              >
                <span className="tabs__label">{tab.label}</span>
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
            if (!onSignOut) return;
            setMenuOpen((prev) => !prev);
          }}
          aria-haspopup={onSignOut ? 'menu' : undefined}
          aria-expanded={onSignOut ? menuOpen : undefined}
          disabled={!onSignOut}
          onKeyDown={(event) => {
            if (!onSignOut) return;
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
          </div>
        </button>
        {menuOpen && onSignOut && (
          <div
            ref={menuRef}
            className="tabs-account__menu"
            role="menu"
            onKeyDownCapture={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setMenuOpen(false);
              }
            }}
          >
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
          </div>
        )}
      </div>
    </nav>
  );
}
