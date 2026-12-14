import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, Loader2, LogIn, UserPlus, X } from 'lucide-react';
import { useAuth, type AuthModalMode } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export function AuthModal() {
  const {
    authModalOpen,
    authModalMode,
    authModalHint,
    closeAuthModal,
    login,
    register,
  } = useAuth();
  const { t } = useLanguage();

  const [mode, setMode] = useState<AuthModalMode>(authModalMode);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (authModalOpen) {
      setMode(authModalMode);
      setError('');
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }, [authModalOpen, authModalMode]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen || typeof document === 'undefined') return null;

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const cleanUser = username.trim();
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUser)) {
      setError(t.auth.invalidUsername);
      return;
    }

    if (password.length < 6) {
      setError(t.auth.invalidPassword);
      return;
    }

    if (mode === 'register') {
      const cleanDisplay = displayName.trim() || cleanUser;
      if (cleanDisplay.length < 2 || cleanDisplay.length > 32) {
        setError(t.auth.invalidDisplayName);
        return;
      }
      if (password !== confirmPassword) {
        setError(t.auth.passwordMismatch);
        return;
      }

      setSubmitting(true);
      try {
        await register(cleanUser, cleanDisplay, password);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.auth.genericError);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      await login(cleanUser, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.auth.genericError);
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-4 backdrop-blur-sm animate-fadeIn"
      onClick={closeAuthModal}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-2xl border border-white/15 bg-[#11131A] p-5 sm:p-6 shadow-2xl select-text"
      >
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label={t.modal.close}
          className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-5">
          <h2 className="text-xl font-extrabold text-white">
            {mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle}
          </h2>
          <p className="mt-1 text-xs text-neutral-400">{t.auth.subtitle}</p>
        </div>

        {authModalHint && (
          <div className="mb-4 rounded-lg border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-200">
            {authModalHint}
          </div>
        )}

        <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-black/35 p-1">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-black font-bold'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>{t.auth.loginTab}</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-black font-bold'
                : 'text-neutral-300 hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{t.auth.registerTab}</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-300">
              {t.auth.usernameLabel}
            </label>
            <input
              type="text"
              autoFocus
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t.auth.usernamePlaceholder}
              maxLength={24}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none focus:border-white/40"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-neutral-300">
                {t.auth.displayNameLabel}
              </label>
              <input
                type="text"
                autoComplete="nickname"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t.auth.displayNamePlaceholder}
                maxLength={32}
                className="w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none focus:border-white/40"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-neutral-300">
              {t.auth.passwordLabel}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.auth.passwordPlaceholder}
                maxLength={72}
                className="w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 pr-10 text-sm text-white placeholder-neutral-500 outline-none focus:border-white/40"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                tabIndex={-1}
                aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                className="absolute inset-y-0 right-2.5 flex items-center text-neutral-400 hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-neutral-300">
                {t.auth.confirmPasswordLabel}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t.auth.confirmPasswordPlaceholder}
                maxLength={72}
                className="w-full rounded-lg border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none focus:border-white/40"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/15 px-3 py-2 text-xs font-medium text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black transition hover:bg-neutral-200 disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{mode === 'login' ? t.auth.loginSubmit : t.auth.registerSubmit}</span>
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
