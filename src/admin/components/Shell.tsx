import React from 'react';
import Hero from './Hero';
import Tabs from './Tabs';
import type { TabDescriptor } from './Tabs';

type ShellProps = {
  children: React.ReactNode;
  tabs?: readonly TabDescriptor[];
  activeTab?: string;
  onTabChange?: (next: string) => void;
  currentUserName?: string;
  onSignOut?: () => void;
};

export default function Shell({
  children,
  tabs,
  activeTab,
  onTabChange,
  currentUserName,
  onSignOut,
}: ShellProps): JSX.Element {
  const [headerScrolled, setHeaderScrolled] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => setHeaderScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <header className={`hero${headerScrolled ? ' is-scrolled' : ''}`}>
        <Hero />
        {tabs && activeTab && onTabChange ? (
          <Tabs
            active={activeTab}
            tabs={tabs}
            onChange={onTabChange}
            currentUserName={currentUserName}
            onSignOut={onSignOut}
          />
        ) : null}
      </header>
      <main id="app">{children}</main>
      <div className="app-version">Admin UI v{__APP_VERSION__}</div>
    </>
  );
}
