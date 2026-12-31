import { useEffect, useState } from 'react';
import { Moon, Settings, Sun, WifiOff } from 'lucide-react';
import { AddEntrySheet } from './components/AddEntrySheet';
import { AddMemberSheet } from './components/AddMemberSheet';
import { AuthOnboarding } from './components/AuthOnboarding';
import { BalancesScreen } from './components/BalancesScreen';
import { BottomNav, type NavTab } from './components/BottomNav';
import { HistoryScreen } from './components/HistoryScreen';
import { HomeScreen } from './components/HomeScreen';
import { MemberAvatar } from './components/MemberAvatar';
import { ReportsScreen } from './components/ReportsScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { HisaabProvider, useHisaab } from './store/HisaabContext';

export function getMemberInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || 'ME';
}

const TAB_HEADER_META: Record<
  NavTab,
  { subtitle: (groupName: string, memberCount: number) => string; title: (groupName: string) => string }
> = {
  home: {
    subtitle: () => 'Hello,',
    title: (groupName) => groupName,
  },
  balances: {
    subtitle: (groupName, count) =>
      `${groupName} · ${count} ${count === 1 ? 'member' : 'friends'}`,
    title: () => 'Balances & Settle Up',
  },
  history: {
    subtitle: (groupName, count) =>
      `${groupName} · ${count} ${count === 1 ? 'member' : 'friends'}`,
    title: () => 'History & Change Log',
  },
  reports: {
    subtitle: (groupName, count) =>
      `${groupName} · ${count} ${count === 1 ? 'member' : 'friends'}`,
    title: () => 'Weekly Reports',
  },
  group: {
    subtitle: (groupName, count) =>
      `${groupName} · ${count} ${count === 1 ? 'member' : 'friends'}`,
    title: () => 'Settings',
  },
  settings: {
    subtitle: (groupName, count) =>
      `${groupName} · ${count} ${count === 1 ? 'member' : 'friends'}`,
    title: () => 'Settings',
  },
};

function HisaabShell() {
  const {
    group,
    activeMembers,
    currentMember,
    needsOnboarding,
    theme,
    toggleTheme,
    isOnline,
    pendingSyncCount,
  } = useHisaab();

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  if (needsOnboarding) {
    return <AuthOnboarding />;
  }

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  };

  const headerMeta = TAB_HEADER_META[activeTab];
  const isSettingsActive = activeTab === 'settings' || activeTab === 'group';

  return (
    <div className="min-h-dvh bg-[var(--color-canvas)] text-[var(--color-ink)]">
      {/* Stitch Top Bar */}
      <header className="sticky top-0 z-20 bg-[var(--color-canvas)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0">
            <p className="truncate text-[14px] font-medium text-[var(--color-ink-secondary)]">
              {headerMeta.subtitle(group.name, activeMembers.length)}
            </p>
            <h1 className="truncate text-[22px] leading-7 font-bold tracking-tight text-[var(--color-ink)]">
              {headerMeta.title(group.name)}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              id="theme-toggle"
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-muted)]"
            >
              {theme === 'dark' ? (
                <Sun className="h-5 w-5" />
              ) : (
                <Moon className="h-5 w-5" />
              )}
            </button>

            <button
              id="nav-settings"
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label="Settings"
              aria-current={isSettingsActive ? 'page' : undefined}
              className={`inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border transition-colors ${
                isSettingsActive
                  ? 'border-[var(--color-teal-primary)] bg-[var(--color-teal-primary)] text-white shadow-sm'
                  : 'border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]'
              }`}
            >
              <Settings className="h-5 w-5" />
            </button>

            <button
              id="nav-group"
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label="Profile and settings"
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full overflow-hidden transition-transform active:scale-95"
            >
              <MemberAvatar
                member={currentMember}
                size="md"
                variant={isSettingsActive ? 'primary' : 'soft'}
              />
            </button>
          </div>
        </div>

        {/* Offline / Pending Sync Banner */}
        {(!isOnline || pendingSyncCount > 0) && (
          <div className="border-y border-[var(--color-border-subtle)] bg-[var(--color-warn-soft)] px-4 py-1.5 text-center text-xs font-medium text-[var(--color-warn)]">
            <span className="inline-flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5" />
              {!isOnline
                ? 'Offline mode — new entries will sync automatically without duplicates'
                : `${pendingSyncCount} offline ${pendingSyncCount === 1 ? 'entry' : 'entries'} pending sync`}
            </span>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-md px-5 pt-2 pb-28">
        {activeTab === 'home' && (
          <HomeScreen
            onOpenAdd={() => setIsAddOpen(true)}
            onOpenAddMember={() => setIsAddMemberOpen(true)}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'balances' && <BalancesScreen onNotify={showToast} />}

        {activeTab === 'history' && <HistoryScreen onNotify={showToast} />}

        {activeTab === 'reports' && <ReportsScreen onNotify={showToast} />}

        {(activeTab === 'settings' || activeTab === 'group') && (
          <SettingsScreen
            onNotify={showToast}
            onNavigateBalances={() => setActiveTab('balances')}
          />
        )}
      </main>

      {/* Confirmation Toast */}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-sm rounded-full bg-[var(--color-ink)] px-5 py-3 text-center text-sm font-semibold text-[var(--color-surface)] shadow-lg"
        >
          {toast}
        </div>
      )}

      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenAdd={() => setIsAddOpen(true)}
      />

      <AddEntrySheet
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onSaved={showToast}
      />

      <AddMemberSheet
        isOpen={isAddMemberOpen}
        onClose={() => setIsAddMemberOpen(false)}
        onAdded={showToast}
      />
    </div>
  );
}

export default function App() {
  return (
    <HisaabProvider>
      <HisaabShell />
    </HisaabProvider>
  );
}
