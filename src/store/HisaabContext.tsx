import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  EntryAuditLog,
  Fils,
  Group,
  GroupLedgerSummary,
  GroupMember,
  MoneyEntry,
} from '../types/hisaab';
import {
  getDubaiWeekRange,
  getTodayDubai,
  type WeekRange,
} from '../lib/dubaiDate';
import {
  calculateGroupLedger,
  calculatePeriodSpend,
  canMemberLeave,
} from '../lib/ledger';
import { formatAed } from '../lib/money';
import {
  enqueueOfflineEntry,
  loadOfflineQueue,
  removeQueuedEntries,
} from '../lib/offlineQueue';
import type { User } from '@supabase/supabase-js';
import {
  canEditOrDeleteEntry,
  canRecordExpenseAsPayer,
  canRecordPoolRefund,
  canRecordPoolTopUp,
} from '../lib/permissions';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  createSupabaseGroup,
  fetchUserGroupBundle,
  joinSupabaseGroupByCode,
  markMemberLeftInSupabase,
  updateGroupInSupabase,
  updateMemberAvatarInSupabase,
  upsertMoneyEntryToSupabase,
} from '../lib/supabaseService';
import { createSeedState } from './seedData';

const STORAGE_KEY = 'hisaab_local_state_v1';
const THEME_KEY = 'hisaab_theme_v1';

interface PersistedState {
  group: Group;
  members: GroupMember[];
  entries: MoneyEntry[];
  auditLogs: EntryAuditLog[];
  currentMemberId: string;
}

export type NewMoneyEntryInput =
  | Omit<
      Extract<MoneyEntry, { type: 'expense' }>,
      'id' | 'clientId' | 'groupId' | 'createdBy' | 'createdAt' | 'updatedAt' | 'deletedAt'
    >
  | Omit<
      Extract<MoneyEntry, { type: 'pool_topup' }>,
      'id' | 'clientId' | 'groupId' | 'createdBy' | 'createdAt' | 'updatedAt' | 'deletedAt'
    >
  | Omit<
      Extract<MoneyEntry, { type: 'pool_refund' }>,
      'id' | 'clientId' | 'groupId' | 'createdBy' | 'createdAt' | 'updatedAt' | 'deletedAt'
    >
  | Omit<
      Extract<MoneyEntry, { type: 'settlement' }>,
      | 'id'
      | 'clientId'
      | 'groupId'
      | 'createdBy'
      | 'createdAt'
      | 'updatedAt'
      | 'deletedAt'
      | 'status'
      | 'confirmedAt'
      | 'confirmedBy'
    >;

interface HisaabContextValue {
  group: Group;
  members: GroupMember[];
  activeMembers: GroupMember[];
  entries: MoneyEntry[];
  activeEntries: MoneyEntry[];
  auditLogs: EntryAuditLog[];
  currentMember: GroupMember;
  setCurrentMemberId: (id: string) => void;
  ledger: GroupLedgerSummary;
  currentWeek: WeekRange;
  weeklySpend: ReturnType<typeof calculatePeriodSpend>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  isOnline: boolean;
  pendingSyncCount: number;
  isSupabaseMode: boolean;
  authUser: User | null;
  needsOnboarding: boolean;
  createLiveGroup: (
    groupName: string,
    displayName: string,
    weeklyBudgetFils: Fils | null,
  ) => Promise<void>;
  joinLiveGroup: (inviteCode: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  clearError: () => void;
  addEntry: (input: NewMoneyEntryInput) => MoneyEntry;
  updateEntry: (entryId: string, updated: MoneyEntry, changeSummary: string) => void;
  deleteEntry: (entryId: string) => void;
  confirmSettlement: (entryId: string) => void;
  rejectSettlement: (entryId: string) => void;
  updateGroupSettings: (patch: {
    name?: string;
    poolHolderMemberId?: string;
    weeklyBudgetFils?: Fils | null;
  }) => void;
  addMember: (displayName: string, phone?: string) => void;
  updateMemberAvatar: (memberId: string, avatarUrl: string | undefined) => void;
  leaveGroup: (memberId: string) => { ok: boolean; reason?: string };
  getMemberName: (memberId: string) => string;
  resetDemoData: () => void;
}

const HisaabContext = createContext<HisaabContextValue | null>(null);

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed?.group && Array.isArray(parsed.members) && Array.isArray(parsed.entries)) {
        return parsed;
      }
    }
  } catch {
    // Fall back to fresh seed state
  }
  const seed = createSeedState();
  return {
    ...seed,
    currentMemberId: seed.members[0].id,
  };
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function HisaabProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // default light
    }
    return 'light';
  });
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => loadOfflineQueue().length,
  );
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [hasLiveGroup, setHasLiveGroup] = useState<boolean>(!isSupabaseConfigured);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  const reloadLiveGroup = useCallback(async (userId: string) => {
    try {
      const bundle = await fetchUserGroupBundle(userId);
      if (bundle) {
        setState(bundle);
        setHasLiveGroup(true);
      } else {
        setHasLiveGroup(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to sync group from Supabase',
      );
    }
  }, []);

  // Supabase Auth session + initial group load
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      const user = data.session?.user ?? null;
      setAuthUser(user);
      if (user) {
        await reloadLiveGroup(user.id);
      } else {
        setHasLiveGroup(false);
      }
      if (active) setIsLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (!active) return;
        const user = session?.user ?? null;
        setAuthUser(user);
        if (user) {
          setIsLoading(true);
          await reloadLiveGroup(user.id);
          if (active) setIsLoading(false);
        } else {
          setHasLiveGroup(false);
          setIsLoading(false);
        }
      },
    );

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [reloadLiveGroup]);

  // Supabase Realtime subscription for live updates across all group members
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !authUser || !hasLiveGroup) return;
    const groupId = state.group.id;

    const channel = supabase
      .channel(`hisaab-group-${groupId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'money_entries', filter: `group_id=eq.${groupId}` },
        () => {
          void reloadLiveGroup(authUser.id);
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` },
        () => {
          void reloadLiveGroup(authUser.id);
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'groups', filter: `id=eq.${groupId}` },
        () => {
          void reloadLiveGroup(authUser.id);
        },
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [authUser, hasLiveGroup, state.group.id, reloadLiveGroup]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Persist local state (demo mode cache)
  useEffect(() => {
    if (isSupabaseConfigured) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  // Listen to online/offline events & flush queued offline entries without duplicates
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      const queued = loadOfflineQueue();
      if (queued.length === 0) return;

      if (!isSupabaseConfigured) {
        removeQueuedEntries(queued.map((q) => q.clientId));
        setPendingSyncCount(0);
        return;
      }

      const syncedIds: string[] = [];
      for (const item of queued) {
        try {
          await upsertMoneyEntryToSupabase(item.entry);
          syncedIds.push(item.clientId);
        } catch {
          // Keep in queue for next retry
        }
      }
      if (syncedIds.length > 0) {
        const remaining = removeQueuedEntries(syncedIds);
        setPendingSyncCount(remaining.length);
        if (authUser) void reloadLiveGroup(authUser.id);
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [authUser, reloadLiveGroup]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setCurrentMemberId = useCallback((id: string) => {
    setState((prev) => ({ ...prev, currentMemberId: id }));
  }, []);

  const activeMembers = useMemo(
    () => state.members.filter((m) => m.leftAt === null),
    [state.members],
  );

  const activeEntries = useMemo(
    () => state.entries.filter((e) => e.deletedAt === null),
    [state.entries],
  );

  const currentMember = useMemo(() => {
    return (
      state.members.find((m) => m.id === state.currentMemberId) ??
      state.members[0]
    );
  }, [state.members, state.currentMemberId]);

  const getMemberName = useCallback(
    (memberId: string) =>
      state.members.find((m) => m.id === memberId)?.displayName ?? 'Member',
    [state.members],
  );

  const ledger = useMemo(() => {
    return calculateGroupLedger(
      state.members,
      state.entries,
      state.group.poolHolderMemberId,
    );
  }, [state.members, state.entries, state.group.poolHolderMemberId]);

  const currentWeek = useMemo(() => getDubaiWeekRange(getTodayDubai()), []);

  const weeklySpend = useMemo(
    () =>
      calculatePeriodSpend(
        state.entries,
        activeMembers.length,
        currentWeek.start,
        currentWeek.end,
      ),
    [state.entries, activeMembers.length, currentWeek.start, currentWeek.end],
  );

  const addEntry = useCallback(
    (input: NewMoneyEntryInput): MoneyEntry => {
      const now = new Date().toISOString();
      const id = generateUuid();
      const clientId = generateUuid();

      let entry: MoneyEntry;
      let summary: string;

      if (input.type === 'expense') {
        if (
          !canRecordExpenseAsPayer(input.paidBy, currentMember.id, state.group)
        ) {
          const msg =
            input.paidBy.kind === 'pool'
              ? `Only the pool holder (${getMemberName(state.group.poolHolderMemberId)}) can spend from the shared pool.`
              : `You can only add expenses paid by yourself (${currentMember.displayName}).`;
          setError(msg);
          throw new Error(msg);
        }
        entry = {
          ...input,
          id,
          clientId,
          groupId: state.group.id,
          createdBy: currentMember.id,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        const shopPart = input.shop.trim() ? ` at ${input.shop.trim()}` : '';
        summary = `Added ${input.title} (${formatAed(input.amountFils)})${shopPart}`;
      } else if (input.type === 'pool_topup') {
        if (!canRecordPoolTopUp(input.memberId, currentMember.id)) {
          const msg = `You can only record a pool top-up in your own name (${currentMember.displayName}).`;
          setError(msg);
          throw new Error(msg);
        }
        entry = {
          ...input,
          id,
          clientId,
          groupId: state.group.id,
          createdBy: currentMember.id,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        summary = `${getMemberName(input.memberId)} topped up pool (${formatAed(input.amountFils)})`;
      } else if (input.type === 'pool_refund') {
        if (!canRecordPoolRefund(currentMember.id, state.group)) {
          const msg = `Only the pool holder (${getMemberName(state.group.poolHolderMemberId)}) can issue a pool refund.`;
          setError(msg);
          throw new Error(msg);
        }
        entry = {
          ...input,
          id,
          clientId,
          groupId: state.group.id,
          createdBy: currentMember.id,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        summary = `Pool refunded ${formatAed(input.amountFils)} to ${getMemberName(input.memberId)}`;
      } else {
        const myBalanceFils =
          ledger.memberBalances.find((m) => m.memberId === currentMember.id)
            ?.balanceFils ?? 0;
        if (input.toMemberId !== currentMember.id || myBalanceFils <= 0) {
          const msg =
            'Only the person receiving the money can mark a payment as paid.';
          setError(msg);
          throw new Error(msg);
        }
        entry = {
          ...input,
          id,
          clientId,
          groupId: state.group.id,
          status: 'confirmed',
          confirmedAt: now,
          confirmedBy: currentMember.id,
          createdBy: currentMember.id,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        summary = `${getMemberName(input.toMemberId)} marked ${formatAed(input.amountFils)} received from ${getMemberName(input.fromMemberId)}`;
      }

      const log: EntryAuditLog = {
        id: generateUuid(),
        groupId: state.group.id,
        entryId: entry.id,
        entryType: entry.type,
        action: 'created',
        actorMemberId: currentMember.id,
        summary,
        beforeSnapshot: null,
        afterSnapshot: {
          amountFils: entry.amountFils,
          type: entry.type,
        },
        createdAt: now,
      };

      setState((prev) => {
        // Deduplicate by clientId
        if (prev.entries.some((e) => e.clientId === entry.clientId)) {
          return prev;
        }
        return {
          ...prev,
          entries: [entry, ...prev.entries],
          auditLogs: [log, ...prev.auditLogs],
        };
      });

      if (!isOnline) {
        const queue = enqueueOfflineEntry(entry);
        setPendingSyncCount(queue.length);
      } else if (isSupabaseConfigured) {
        void upsertMoneyEntryToSupabase(entry, log).catch(() => {
          const queue = enqueueOfflineEntry(entry);
          setPendingSyncCount(queue.length);
        });
      }

      return entry;
    },
    [state.group.id, currentMember.id, getMemberName, isOnline],
  );

  const confirmSettlement = useCallback(
    (entryId: string) => {
      const target = state.entries.find(
        (e) => e.id === entryId && e.type === 'settlement' && e.deletedAt === null,
      );
      if (!target || target.type !== 'settlement') return;
      if (target.toMemberId !== currentMember.id) {
        setError(
          `Only ${getMemberName(target.toMemberId)} (the receiver) can confirm this settlement.`,
        );
        return;
      }

      const now = new Date().toISOString();
      const log: EntryAuditLog = {
        id: generateUuid(),
        groupId: state.group.id,
        entryId: target.id,
        entryType: 'settlement',
        action: 'confirmed',
        actorMemberId: currentMember.id,
        summary: `${getMemberName(currentMember.id)} confirmed receiving ${formatAed(target.amountFils)} from ${getMemberName(target.fromMemberId)}`,
        beforeSnapshot: { status: target.status },
        afterSnapshot: { status: 'confirmed' },
        createdAt: now,
      };

      setState((prev) => ({
        ...prev,
        entries: prev.entries.map((e) =>
          e.id === entryId && e.type === 'settlement'
            ? {
                ...e,
                status: 'confirmed',
                confirmedAt: now,
                confirmedBy: currentMember.id,
                updatedAt: now,
              }
            : e,
        ),
        auditLogs: [log, ...prev.auditLogs],
      }));
    },
    [state.entries, state.group.id, currentMember.id, getMemberName],
  );

  const rejectSettlement = useCallback(
    (entryId: string) => {
      const target = state.entries.find(
        (e) => e.id === entryId && e.type === 'settlement' && e.deletedAt === null,
      );
      if (!target || target.type !== 'settlement') return;
      if (target.toMemberId !== currentMember.id) {
        setError(
          `Only ${getMemberName(target.toMemberId)} (the receiver) can reject this settlement.`,
        );
        return;
      }

      const now = new Date().toISOString();
      const log: EntryAuditLog = {
        id: generateUuid(),
        groupId: state.group.id,
        entryId: target.id,
        entryType: 'settlement',
        action: 'rejected',
        actorMemberId: currentMember.id,
        summary: `${getMemberName(currentMember.id)} rejected settlement of ${formatAed(target.amountFils)} from ${getMemberName(target.fromMemberId)}`,
        beforeSnapshot: { status: target.status },
        afterSnapshot: { status: 'rejected' },
        createdAt: now,
      };

      setState((prev) => ({
        ...prev,
        entries: prev.entries.map((e) =>
          e.id === entryId && e.type === 'settlement'
            ? {
                ...e,
                status: 'rejected',
                updatedAt: now,
              }
            : e,
        ),
        auditLogs: [log, ...prev.auditLogs],
      }));
    },
    [state.entries, state.group.id, currentMember.id, getMemberName],
  );

  const updateEntry = useCallback(
    (entryId: string, updated: MoneyEntry, changeSummary: string) => {
      const existing = state.entries.find(
        (e) => e.id === entryId && e.deletedAt === null,
      );
      if (!existing) return;
      if (!canEditOrDeleteEntry(existing, currentMember.id)) {
        setError(
          `Only ${getMemberName(existing.createdBy)} can edit this entry.`,
        );
        return;
      }

      const now = new Date().toISOString();
      const nextEntry: MoneyEntry = {
        ...updated,
        id: existing.id,
        clientId: existing.clientId,
        groupId: existing.groupId,
        createdBy: existing.createdBy,
        createdAt: existing.createdAt,
        updatedAt: now,
        deletedAt: null,
      };

      const log: EntryAuditLog = {
        id: generateUuid(),
        groupId: state.group.id,
        entryId: existing.id,
        entryType: existing.type,
        action: 'updated',
        actorMemberId: currentMember.id,
        summary: changeSummary,
        beforeSnapshot: {
          amountFils: existing.amountFils,
          entryDate: existing.entryDate,
          ...(existing.type === 'expense'
            ? { title: existing.title, shop: existing.shop, category: existing.category }
            : {}),
        },
        afterSnapshot: {
          amountFils: nextEntry.amountFils,
          entryDate: nextEntry.entryDate,
          ...(nextEntry.type === 'expense'
            ? { title: nextEntry.title, shop: nextEntry.shop, category: nextEntry.category }
            : {}),
        },
        createdAt: now,
      };

      setState((prev) => ({
        ...prev,
        entries: prev.entries.map((e) => (e.id === entryId ? nextEntry : e)),
        auditLogs: [log, ...prev.auditLogs],
      }));

      if (isSupabaseConfigured) {
        void upsertMoneyEntryToSupabase(nextEntry, log).catch(() => {
          const queue = enqueueOfflineEntry(nextEntry);
          setPendingSyncCount(queue.length);
        });
      }
    },
    [state.entries, state.group.id, currentMember.id, getMemberName],
  );

  const deleteEntry = useCallback(
    (entryId: string) => {
      const existing = state.entries.find(
        (e) => e.id === entryId && e.deletedAt === null,
      );
      if (!existing) return;
      if (!canEditOrDeleteEntry(existing, currentMember.id)) {
        setError(
          `Only ${getMemberName(existing.createdBy)} can delete this entry.`,
        );
        return;
      }

      const now = new Date().toISOString();
      let label: string;
      if (existing.type === 'expense') {
        label = `${existing.title} (${formatAed(existing.amountFils)})`;
      } else if (existing.type === 'pool_topup') {
        label = `Pool top-up (${formatAed(existing.amountFils)})`;
      } else if (existing.type === 'pool_refund') {
        label = `Pool refund (${formatAed(existing.amountFils)})`;
      } else {
        label = `Settlement ${getMemberName(existing.fromMemberId)} → ${getMemberName(existing.toMemberId)} (${formatAed(existing.amountFils)})`;
      }

      const deletedEntry: MoneyEntry = {
        ...existing,
        deletedAt: now,
        updatedAt: now,
      };

      const log: EntryAuditLog = {
        id: generateUuid(),
        groupId: state.group.id,
        entryId: existing.id,
        entryType: existing.type,
        action: 'deleted',
        actorMemberId: currentMember.id,
        summary: `Deleted ${label}`,
        beforeSnapshot: {
          amountFils: existing.amountFils,
          type: existing.type,
        },
        afterSnapshot: null,
        createdAt: now,
      };

      setState((prev) => ({
        ...prev,
        entries: prev.entries.map((e) => (e.id === entryId ? deletedEntry : e)),
        auditLogs: [log, ...prev.auditLogs],
      }));

      if (isSupabaseConfigured) {
        void upsertMoneyEntryToSupabase(deletedEntry, log).catch(() => {
          const queue = enqueueOfflineEntry(deletedEntry);
          setPendingSyncCount(queue.length);
        });
      }
    },
    [state.entries, state.group.id, currentMember.id, getMemberName],
  );

  const updateGroupSettings = useCallback(
    (patch: {
      name?: string;
      poolHolderMemberId?: string;
      weeklyBudgetFils?: Fils | null;
    }) => {
      setState((prev) => ({
        ...prev,
        group: {
          ...prev.group,
          ...(patch.name !== undefined && patch.name.trim()
            ? { name: patch.name.trim() }
            : {}),
          ...(patch.poolHolderMemberId !== undefined
            ? { poolHolderMemberId: patch.poolHolderMemberId }
            : {}),
          ...(patch.weeklyBudgetFils !== undefined
            ? { weeklyBudgetFils: patch.weeklyBudgetFils }
            : {}),
        },
      }));
      if (isSupabaseConfigured) {
        void updateGroupInSupabase(state.group.id, patch).catch((err) => {
          setError(err instanceof Error ? err.message : 'Could not save group settings');
        });
      }
    },
    [state.group.id],
  );

  const addMember = useCallback(
    (displayName: string, phone?: string) => {
      const trimmed = displayName.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      const newMember: GroupMember = {
        id: `m-${generateUuid().slice(0, 8)}`,
        groupId: state.group.id,
        userId: null,
        displayName: trimmed,
        phone: phone?.trim() || undefined,
        role: 'member',
        joinedAt: now,
        leftAt: null,
      };
      setState((prev) => ({
        ...prev,
        members: [...prev.members, newMember],
      }));
    },
    [state.group.id],
  );

  const updateMemberAvatar = useCallback(
    (memberId: string, avatarUrl: string | undefined) => {
      setState((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === memberId ? { ...m, avatarUrl } : m,
        ),
      }));
      if (isSupabaseConfigured) {
        void updateMemberAvatarInSupabase(memberId, avatarUrl).catch((err) => {
          setError(err instanceof Error ? err.message : 'Could not save avatar');
        });
      }
    },
    [],
  );

  const leaveGroup = useCallback(
    (memberId: string): { ok: boolean; reason?: string } => {
      const check = canMemberLeave(memberId, ledger, state.group);
      if (!check.allowed) {
        return { ok: false, reason: check.reason };
      }
      const now = new Date().toISOString();
      setState((prev) => {
        const nextMembers = prev.members.map((m) =>
          m.id === memberId ? { ...m, leftAt: now } : m,
        );
        const fallbackActive =
          nextMembers.find((m) => m.leftAt === null)?.id ?? prev.currentMemberId;
        return {
          ...prev,
          members: nextMembers,
          currentMemberId:
            prev.currentMemberId === memberId
              ? fallbackActive
              : prev.currentMemberId,
        };
      });
      if (isSupabaseConfigured) {
        void markMemberLeftInSupabase(memberId).then(() => {
          setHasLiveGroup(false);
        });
      }
      return { ok: true };
    },
    [ledger, state.group],
  );

  const createLiveGroup = useCallback(
    async (
      groupName: string,
      displayName: string,
      weeklyBudgetFils: Fils | null,
    ) => {
      if (!authUser) throw new Error('Sign in first');
      const bundle = await createSupabaseGroup(
        authUser.id,
        groupName,
        displayName,
        weeklyBudgetFils,
      );
      setState(bundle);
      setHasLiveGroup(true);
    },
    [authUser],
  );

  const joinLiveGroup = useCallback(
    async (inviteCode: string, displayName: string) => {
      if (!authUser) throw new Error('Sign in first');
      const bundle = await joinSupabaseGroupByCode(
        authUser.id,
        inviteCode,
        displayName,
      );
      setState(bundle);
      setHasLiveGroup(true);
    },
    [authUser],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setAuthUser(null);
    setHasLiveGroup(false);
  }, []);

  const resetDemoData = useCallback(() => {
    const seed = createSeedState();
    setState({
      ...seed,
      currentMemberId: seed.members[0].id,
    });
    setError(null);
  }, []);

  const needsOnboarding = isSupabaseConfigured && (!authUser || !hasLiveGroup);

  const value: HisaabContextValue = {
    group: state.group,
    members: state.members,
    activeMembers,
    entries: state.entries,
    activeEntries,
    auditLogs: state.auditLogs,
    currentMember,
    setCurrentMemberId,
    ledger,
    currentWeek,
    weeklySpend,
    theme,
    toggleTheme,
    isOnline,
    pendingSyncCount,
    isSupabaseMode: isSupabaseConfigured,
    authUser,
    needsOnboarding,
    createLiveGroup,
    joinLiveGroup,
    signOut,
    isLoading,
    error,
    clearError: () => setError(null),
    addEntry,
    updateEntry,
    deleteEntry,
    confirmSettlement,
    rejectSettlement,
    updateGroupSettings,
    addMember,
    updateMemberAvatar,
    leaveGroup,
    getMemberName,
    resetDemoData,
  };

  return (
    <HisaabContext.Provider value={value}>{children}</HisaabContext.Provider>
  );
}

export function useHisaab(): HisaabContextValue {
  const ctx = useContext(HisaabContext);
  if (!ctx) {
    throw new Error('useHisaab must be used within a HisaabProvider');
  }
  return ctx;
}
