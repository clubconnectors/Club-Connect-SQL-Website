import React, { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import * as account from '../lib/account';
import { supabase } from '../lib/supabase';
import { unregisterPushNotifications } from '../lib/pushNotifications';
import { AuthContextType, AuthState, User } from '../types/auth';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

const SIGNED_OUT: AuthState = { user: null, isAuthenticated: false, isLoading: false, memberships: [] };

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [authState, setAuthState] = useState<AuthState>({ ...SIGNED_OUT, isLoading: true });
  // Only the newest load may update the page, so a slow old answer cannot undo a logout.
  const latestLoad = useRef(0);

  const loadUser = useCallback(async () => {
    const load = ++latestLoad.current;
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      if (load === latestLoad.current) setAuthState(SIGNED_OUT);
      return;
    }
    try {
      const context = await account.loadAccount();
      if (load !== latestLoad.current) return;
      if (context) {
        setAuthState({ ...context, isAuthenticated: true, isLoading: false });
      } else {
        await account.signOut();
      }
    } catch (error) {
      console.error('Failed to load user', error);
      // Probably offline. Keep whoever is shown and try again at the next refresh.
      if (load === latestLoad.current) setAuthState(prev => ({ ...prev, isLoading: false }));
    }
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'TOKEN_REFRESHED') return;
      // Supabase must not be called inside this callback, or it can lock up.
      setTimeout(loadUser, 0);
    });

    // Catch role changes made elsewhere
    const refreshInterval = setInterval(loadUser, 5 * 60 * 1000);
    window.addEventListener('focus', loadUser);

    return () => {
      data.subscription.unsubscribe();
      clearInterval(refreshInterval);
      window.removeEventListener('focus', loadUser);
    };
  }, [loadUser]);

  const logout = async (): Promise<void> => {
    await unregisterPushNotifications();
    await account.signOut();
    latestLoad.current++;
    setAuthState(SIGNED_OUT);
  };

  const updateUser = (userData: Partial<User>) => {
    setAuthState(prev => (prev.user ? { ...prev, user: { ...prev.user, ...userData } } : prev));
  };

  const value: AuthContextType = {
    ...authState,
    login: account.signInWithPassword,
    signUp: account.signUp,
    signInWithGoogle: async (credential) =>
      credential ? account.signInWithGoogle(credential) : { success: false, error: 'No Google credential provided' },
    signUpWithGoogle: account.signUpWithGoogle,
    logout,
    updateUser,
    refreshMemberships: loadUser,
    sendOtp: (email) => account.sendCode(email, true),
    verifyOtp: account.verifyCode,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
