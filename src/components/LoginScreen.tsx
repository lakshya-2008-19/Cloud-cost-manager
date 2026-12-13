import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import type { AuthSession, FinOpsRole } from '../types/auth';
import { loginWithCredentials, registerAccount } from '../lib/api';

interface LoginScreenProps {
  onAuthenticated: (payload: AuthSession) => void;
}

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<FinOpsRole>('IT Finance Manager');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const switchMode = (next: 'signin' | 'register') => {
    setMode(next);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!identifier.trim() || !password) {
      setErrorMsg('Please enter your Unique ID / work email and password.');
      return;
    }

    if (mode === 'register' && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result =
        mode === 'signin'
          ? await loginWithCredentials({ identifier, password })
          : await registerAccount({
              identifier,
              password,
              displayName: displayName.trim() || undefined,
              role,
            });
      onAuthenticated({
        user: result.user,
        token: result.token,
        isGuest: false,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Authentication failed. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleContinueAsGuest = () => {
    onAuthenticated({
      user: {
        id: 'guest-session',
        identifier: 'guest@local-session',
        displayName: 'Guest Auditor',
        role: 'IT Finance Manager',
        createdAt: new Date().toISOString(),
      },
      token: null,
      isGuest: true,
    });
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4 py-10 relative overflow-hidden bg-[#09090B] text-[#FAFAFA] bg-[linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[length:100%_36px]">
      <motion.main
        initial={{ opacity: 0, y: 12, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-[448px] bg-[#121214] rounded-2xl border border-[#27272A] overflow-hidden flex"
      >
        {/* Subtle left neutral ledger-margin strip matching the inside workspace */}
        <div
          aria-hidden="true"
          className="hidden sm:flex w-8 shrink-0 bg-[#0D0D0F] border-r border-[#27272A] flex-col items-center justify-between py-6 select-none"
        >
          {Array.from({ length: 12 }).map((_, i) => (
            <span
              key={i}
              className="w-1.5 h-1.5 rounded-full border border-[#3F3F46] bg-[#09090B]"
            />
          ))}
        </div>

        {/* Main Card Body */}
        <div className="flex-1 px-6 sm:px-8 py-8">
          {/* Brand Lockup */}
          <div className="text-center">
            <div className="inline-flex items-center justify-center gap-2.5">
              <span
                aria-hidden="true"
                className="w-9 h-9 rounded-lg bg-[#18181B] border border-[#27272A] flex items-center justify-center shrink-0"
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  className="w-4 h-4 text-[#A3E635]"
                >
                  <path
                    d="M3.5 13.5L7.5 9.5L10.5 12L16.5 5.5"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M12.5 5.5H16.5V9.5"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <h1 className="font-display text-xl sm:text-[22px] font-semibold tracking-tight text-[#FAFAFA]">
                Cloud Cost Optimizer
              </h1>
            </div>
            <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA]">
              Enterprise FinOps audits, chargebacks, and anomaly control.
            </p>
          </div>

          {/* Smooth Sliding Segmented Mode Switch */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mt-6 grid grid-cols-2 p-1 rounded-xl bg-[#09090B] border border-[#27272A] relative"
          >
            {(['signin', 'register'] as const).map((tab) => {
              const isActive = mode === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => switchMode(tab)}
                  className={`relative z-10 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] ${
                    isActive
                      ? 'text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="auth-mode-pill"
                      transition={{
                        type: 'spring',
                        stiffness: 460,
                        damping: 36,
                      }}
                      className="absolute inset-0 bg-[#18181B] border border-[#3F3F46] rounded-lg -z-10"
                    />
                  )}
                  {tab === 'signin' ? 'Sign in' : 'Register'}
                </button>
              );
            })}
          </div>

          {/* Inline Error Banner */}
          <AnimatePresence initial={false}>
            {errorMsg && (
              <motion.div
                role="alert"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#450A0A] border border-[#7F1D1D] text-xs text-[#FCA5A5] flex items-start gap-2"
              >
                <AlertCircle
                  className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{errorMsg}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Form */}
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <AnimatePresence initial={false}>
              {mode === 'register' && (
                <motion.div
                  key="register-fields"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                >
                  <div>
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-medium text-[#A1A1AA]"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Alex Rivera"
                      className="mt-1.5 w-full pb-2 text-sm text-[#FAFAFA] placeholder:text-[#52525B] bg-transparent border-b border-[#27272A] focus:border-[#FAFAFA] focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-role"
                      className="block text-xs font-medium text-[#A1A1AA]"
                    >
                      Workspace Role
                    </label>
                    <select
                      id="auth-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as FinOpsRole)}
                      className="mt-1.5 w-full pb-2 text-sm text-[#FAFAFA] bg-[#121214] border-b border-[#27272A] focus:border-[#FAFAFA] focus:outline-none transition-colors"
                    >
                      <option value="IT Finance Manager">IT Finance Manager</option>
                      <option value="System Administrator">System Administrator</option>
                    </select>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label
                htmlFor="auth-identifier"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                Unique ID or Work Email
              </label>
              <input
                id="auth-identifier"
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. finops_lead or you@company.com"
                className="mt-1.5 w-full pb-2 text-sm text-[#FAFAFA] placeholder:text-[#52525B] bg-transparent border-b border-[#27272A] focus:border-[#FAFAFA] focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={
                    mode === 'signin' ? 'current-password' : 'new-password'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === 'signin'
                      ? 'Your password'
                      : 'Create a password (min. 6 chars)'
                  }
                  className="w-full pb-2 pr-9 text-sm text-[#FAFAFA] placeholder:text-[#52525B] bg-transparent border-b border-[#27272A] focus:border-[#FAFAFA] focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-0 top-0 p-1 text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] rounded"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] active:scale-[0.99] text-[#09090B] text-sm font-semibold disabled:opacity-50 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121214]"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {mode === 'signin'
                  ? 'Open Cost Optimizer'
                  : 'Create FinOps Account'}
              </span>
            </button>
          </form>

          {/* OR Divider */}
          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-[#27272A]" aria-hidden="true" />
            <span className="text-[11px] font-medium tracking-wider text-[#71717A]">
              OR
            </span>
            <span className="h-px flex-1 bg-[#27272A]" aria-hidden="true" />
          </div>

          {/* Continue as Guest */}
          <button
            type="button"
            onClick={handleContinueAsGuest}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#18181B] hover:bg-[#27272A] active:scale-[0.99] text-[#FAFAFA] text-sm font-medium border border-[#27272A] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA]"
          >
            <UserRound className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
            <span>Continue as guest</span>
          </button>

          <p className="mt-3 text-center text-[11px] text-[#71717A]">
            Guest audits stay in this browser session only.
          </p>
        </div>
      </motion.main>
    </div>
  );
}
