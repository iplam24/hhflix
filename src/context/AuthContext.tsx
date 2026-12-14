import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  type AuthUser,
} from '../services/community';

export type AuthModalMode = 'login' | 'register';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  authModalHint: string;
  openAuthModal: (mode?: AuthModalMode, hint?: string) => void;
  closeAuthModal: () => void;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (username: string, displayName: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');
  const [authModalHint, setAuthModalHint] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetchCurrentUser(controller.signal)
      .then((u) => {
        if (!controller.signal.aborted) {
          setUser(u);
        }
      })
      .catch(() => {
        // Treat session fetch failure as signed out
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, []);

  const openAuthModal = useCallback((mode: AuthModalMode = 'login', hint = '') => {
    setAuthModalMode(mode);
    setAuthModalHint(hint);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalHint('');
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const loggedIn = await loginAccount({ username, password });
    setUser(loggedIn);
    setAuthModalOpen(false);
    setAuthModalHint('');
    return loggedIn;
  }, []);

  const register = useCallback(
    async (username: string, displayName: string, password: string) => {
      const created = await registerAccount({ username, displayName, password });
      setUser(created);
      setAuthModalOpen(false);
      setAuthModalHint('');
      return created;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authModalOpen,
        authModalMode,
        authModalHint,
        openAuthModal,
        closeAuthModal,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
