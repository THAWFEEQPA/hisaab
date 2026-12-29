import {
  BarChart3,
  Home,
  Plus,
  ReceiptText,
  Wallet,
} from 'lucide-react';

export type NavTab = 'home' | 'balances' | 'history' | 'reports' | 'group' | 'settings';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenAdd: () => void;
}

export function BottomNav({
  activeTab,
  onSelectTab,
  onOpenAdd,
}: BottomNavProps) {
  const navButtonClass = (tab: NavTab) =>
    `flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[12px] font-semibold transition-colors ${
      activeTab === tab
        ? 'text-[var(--color-teal-primary)]'
        : 'text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]'
    }`;

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface)]/95 backdrop-blur-sm pb-safe"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-center px-2 pt-1.5">
        <button
          id="nav-home"
          type="button"
          onClick={() => onSelectTab('home')}
          className={navButtonClass('home')}
          aria-current={activeTab === 'home' ? 'page' : undefined}
        >
          <Home className="h-5 w-5" />
          <span>Home</span>
        </button>

        <button
          id="nav-balances"
          type="button"
          onClick={() => onSelectTab('balances')}
          className={navButtonClass('balances')}
          aria-current={activeTab === 'balances' ? 'page' : undefined}
        >
          <Wallet className="h-5 w-5" />
          <span>Balances</span>
        </button>

        <div className="flex items-center justify-center">
          <button
            id="nav-add-button"
            type="button"
            onClick={onOpenAdd}
            aria-label="Add money entry"
            className="glow-fab flex h-14 w-14 -translate-y-2 items-center justify-center rounded-full text-white transition-transform active:scale-95"
          >
            <Plus className="h-7 w-7 stroke-[2.5]" />
          </button>
        </div>

        <button
          id="nav-history"
          type="button"
          onClick={() => onSelectTab('history')}
          className={navButtonClass('history')}
          aria-current={activeTab === 'history' ? 'page' : undefined}
        >
          <ReceiptText className="h-5 w-5" />
          <span>History</span>
        </button>

        <button
          id="nav-reports"
          type="button"
          onClick={() => onSelectTab('reports')}
          className={navButtonClass('reports')}
          aria-current={activeTab === 'reports' ? 'page' : undefined}
        >
          <BarChart3 className="h-5 w-5" />
          <span>Reports</span>
        </button>
      </div>
    </nav>
  );
}
