import { useState } from 'react';
import { LogOut, Mail, Sparkles, UserPlus, Users } from 'lucide-react';
import { parseAedToFils } from '../lib/money';
import { supabase } from '../lib/supabase';
import { useHisaab } from '../store/HisaabContext';

export function AuthOnboarding() {
  const {
    authUser,
    createLiveGroup,
    joinLiveGroup,
    signOut,
    isLoading,
    error,
    clearError,
  } = useHisaab();

  const initialInvite =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invite') ?? ''
      : '';

  const [email, setEmail] = useState('');
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [mode, setMode] = useState<'create' | 'join'>(
    initialInvite ? 'join' : 'create',
  );
  const [displayName, setDisplayName] = useState(
    () =>
      (authUser?.user_metadata?.full_name as string | undefined)?.split(' ')[0] ??
      authUser?.email?.split('@')[0] ??
      '',
  );
  const [groupName, setGroupName] = useState('');
  const [weeklyBudget, setWeeklyBudget] = useState('600');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    if (!supabase) return;
    setAuthBusy(true);
    setLocalError(null);
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href },
    });
    if (err) setLocalError(err.message);
    setAuthBusy(false);
  };

  const handleEmailLink = async () => {
    if (!supabase || !email.trim()) return;
    setAuthBusy(true);
    setLocalError(null);
    setAuthNotice(null);
    const { error: err } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.href },
    });
    if (err) {
      setLocalError(err.message);
    } else {
      setAuthNotice('Sign-in link sent! Check your email and tap the link.');
    }
    setAuthBusy(false);
  };

  const handleCreateGroup = async () => {
    if (!displayName.trim() || !groupName.trim()) {
      setLocalError('Enter your name and a group name.');
      return;
    }
    setSubmitting(true);
    setLocalError(null);
    try {
      const budgetFils = weeklyBudget.trim()
        ? parseAedToFils(weeklyBudget)
        : null;
      await createLiveGroup(groupName.trim(), displayName.trim(), budgetFils);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not create group');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinGroup = async () => {
    if (!displayName.trim() || !inviteCode.trim()) {
      setLocalError('Enter your name and the invite code.');
      return;
    }
    setSubmitting(true);
    setLocalError(null);
    try {
      await joinLiveGroup(inviteCode.trim(), displayName.trim());
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not join group');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 py-8">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Hero */}
        <article className="stitch-hero-card rounded-[24px] p-6 text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-xl font-bold text-white">
            H
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Hisaab
          </h1>
          <p className="text-sm text-white/90">
            Calm shared expenses &amp; pool ledger in AED for friends in the UAE
          </p>
        </article>

        {(error || localError) && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--color-owe-soft)] px-4 py-3 text-sm font-medium text-[var(--color-owe)]"
          >
            <span>{localError ?? error}</span>
            <button
              type="button"
              onClick={() => {
                setLocalError(null);
                clearError();
              }}
              className="text-xs font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {!authUser ? (
          /* Step 1: Sign In */
          <section className="stitch-elevated-card rounded-[24px] p-5 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-[var(--color-ink)]">
                Sign in to continue
              </h2>
              <p className="text-sm text-[var(--color-ink-secondary)]">
                Everyone in your group sees live updates in real time.
              </p>
            </div>

            <button
              type="button"
              disabled={authBusy}
              onClick={handleGoogleLogin}
              className="glow-pill-primary flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full px-5 text-base font-bold text-white disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              Continue with Google
            </button>

            <div className="flex items-center gap-3 text-xs text-[var(--color-ink-muted)]">
              <span className="h-px flex-1 bg-[var(--color-border-subtle)]" />
              <span>or email link</span>
              <span className="h-px flex-1 bg-[var(--color-border-subtle)]" />
            </div>

            <div className="space-y-2.5">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-[48px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 text-base text-[var(--color-ink)]"
              />
              <button
                type="button"
                disabled={authBusy || !email.trim()}
                onClick={handleEmailLink}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-5 text-sm font-bold text-[var(--color-ink)] disabled:opacity-50"
              >
                <Mail className="h-4 w-4 text-[var(--color-teal-primary)]" />
                Send magic email link
              </button>
            </div>

            {authNotice && (
              <p className="rounded-xl bg-[var(--color-receive-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--color-receive)]">
                {authNotice}
              </p>
            )}
          </section>
        ) : (
          /* Step 2: Create or Join a Group */
          <section className="stitch-elevated-card rounded-[24px] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[var(--color-ink)]">
                  Set up your group
                </h2>
                <p className="text-xs text-[var(--color-ink-secondary)]">
                  Signed in as {authUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-full border border-[var(--color-border-subtle)] px-3 text-xs font-semibold text-[var(--color-ink-secondary)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--color-surface-muted)] p-1">
              <button
                type="button"
                onClick={() => setMode('create')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-sm font-bold ${
                  mode === 'create'
                    ? 'bg-[var(--color-teal-primary)] text-white'
                    : 'text-[var(--color-ink-secondary)]'
                }`}
              >
                <Users className="h-4 w-4" />
                Create group
              </button>
              <button
                type="button"
                onClick={() => setMode('join')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl text-sm font-bold ${
                  mode === 'join'
                    ? 'bg-[var(--color-teal-primary)] text-white'
                    : 'text-[var(--color-ink-secondary)]'
                }`}
              >
                <UserPlus className="h-4 w-4" />
                Join by code
              </button>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-[var(--color-ink-secondary)]">
                Your name
              </span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Ayman"
                className="mt-1 min-h-[46px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 text-base text-[var(--color-ink)]"
              />
            </label>

            {mode === 'create' ? (
              <>
                <label className="block">
                  <span className="text-xs font-semibold text-[var(--color-ink-secondary)]">
                    Group name
                  </span>
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="e.g. Dubai Flat 402"
                    className="mt-1 min-h-[46px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 text-base text-[var(--color-ink)]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-[var(--color-ink-secondary)]">
                    Weekly budget alert in AED (optional)
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={weeklyBudget}
                    onChange={(e) => setWeeklyBudget(e.target.value)}
                    placeholder="600"
                    className="mt-1 min-h-[46px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 text-base tabular-nums-strict text-[var(--color-ink)]"
                  />
                </label>

                <button
                  type="button"
                  disabled={submitting || isLoading}
                  onClick={handleCreateGroup}
                  className="glow-pill-primary flex min-h-[50px] w-full items-center justify-center rounded-full px-5 text-base font-bold text-white disabled:opacity-50"
                >
                  {submitting ? 'Creating…' : 'Create group'}
                </button>
              </>
            ) : (
              <>
                <label className="block">
                  <span className="text-xs font-semibold text-[var(--color-ink-secondary)]">
                    Invite code
                  </span>
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="Paste code from WhatsApp link"
                    className="mt-1 min-h-[46px] w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-4 text-base text-[var(--color-ink)]"
                  />
                </label>

                <button
                  type="button"
                  disabled={submitting || isLoading}
                  onClick={handleJoinGroup}
                  className="glow-pill-primary flex min-h-[50px] w-full items-center justify-center rounded-full px-5 text-base font-bold text-white disabled:opacity-50"
                >
                  {submitting ? 'Joining…' : 'Join group'}
                </button>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
