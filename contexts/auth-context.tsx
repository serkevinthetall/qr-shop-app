import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { clearPreferredApiBase } from '@/constants/api';
import {
  AuthContext,
  type AuthContextValue,
  type BuyerRegisterInput,
  type User,
} from '@/contexts/auth-store';
import { trackLoginSuccess } from '@/services/analytics';
import { loginWithApi, logoutFromApi, registerBuyerWithApi } from '@/services/auth-api';
import { clearSessionBootstrap } from '@/services/catalog-bootstrap';
import { kvDelete, kvGet, kvSet } from '@/services/secure-kv';
import { registerSessionExpiredHandler } from '@/services/session-expired';

export type { BuyerRegisterInput, User } from '@/contexts/auth-store';

const SESSION_KEY = 'qr-app-session';
const TOKEN_KEY = 'qr-app-token';
const CART_KEY = 'qr-app-cart';

type Session = {
  token: string;
  user: User;
};

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function scrubLegacyAsyncSession() {
  await AsyncStorage.multiRemove([SESSION_KEY, TOKEN_KEY]).catch(() => undefined);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const persistSession = useCallback(async (session: Session | null) => {
    if (session) {
      const raw = JSON.stringify(session);
      await kvSet(SESSION_KEY, raw);
      await kvSet(TOKEN_KEY, session.token);
      // Remove plaintext JWT copies left by older builds.
      await scrubLegacyAsyncSession();
      setToken(session.token);
      setUser(session.user);
      return;
    }

    // Session/cart only — never clear saved-login (Save password survives Sign Out).
    await Promise.all([
      kvDelete(SESSION_KEY),
      kvDelete(TOKEN_KEY),
      AsyncStorage.multiRemove([SESSION_KEY, TOKEN_KEY, CART_KEY]).catch(() => undefined),
    ]);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    const restoreSession = async () => {
      try {
        let session: Session | null = null;

        try {
          const secureRaw = await kvGet(SESSION_KEY);
          if (secureRaw) {
            session = JSON.parse(secureRaw) as Session;
          }
        } catch {
          session = null;
        }

        if (!session?.token || !session?.user) {
          const legacyRaw = await AsyncStorage.getItem(SESSION_KEY);
          if (legacyRaw) {
            const legacy = JSON.parse(legacyRaw) as Session;
            if (legacy?.token && legacy?.user) {
              await persistSession(legacy);
              return;
            }
          }
          await scrubLegacyAsyncSession();
          return;
        }

        await scrubLegacyAsyncSession();
        setToken(session.token);
        setUser(session.user);
      } catch {
        await persistSession(null);
      } finally {
        setIsLoading(false);
      }
    };

    void restoreSession();
  }, [persistSession]);

  useEffect(() => {
    return registerSessionExpiredHandler(async () => {
      // Token is already rejected by the API — clear local session only.
      clearPreferredApiBase();
      clearSessionBootstrap();
      await persistSession(null);
      router.replace('/login');
    });
  }, [persistSession]);

  const signIn = useCallback(
    async (login: string, password: string) => {
      const trimmedLogin = login.trim();

      if (!trimmedLogin || !password) {
        throw new Error('Email/phone and password are required.');
      }

      if (trimmedLogin.includes('@') && !isValidEmail(trimmedLogin)) {
        throw new Error('Please enter a valid email address.');
      }

      const data = await loginWithApi(trimmedLogin, password);

      await persistSession({
        token: data.token,
        user: data.user,
      });

      // Track native app analytics only (Vercel Analytics is web-only).
      await trackLoginSuccess({
        userId: data.user.id,
        loginType: trimmedLogin.includes('@') ? 'email' : 'phone',
      });

      return data.token;
    },
    [persistSession],
  );

  const signUp = useCallback(
    async (input: BuyerRegisterInput) => {
      const name = input.name.trim();
      const phone = input.phone.trim();
      const email = input.email.trim().toLowerCase();
      const street = input.street.trim();
      const townshipId = input.townshipId.trim();
      const password = input.password;

      if (!name || name.length < 2) {
        throw new Error('Please enter your name.');
      }
      if (!phone || phone.length < 6) {
        throw new Error('Please enter your phone number.');
      }
      if (!email || !isValidEmail(email)) {
        throw new Error('Please enter a valid email address.');
      }
      if (!townshipId) {
        throw new Error('Please select your township.');
      }
      if (!street || street.length < 5) {
        throw new Error('Please enter your street address.');
      }
      if (password.length < 4) {
        throw new Error('Password must be at least 4 characters.');
      }

      const data = await registerBuyerWithApi({
        name,
        phone,
        email,
        street,
        townshipId,
        password,
      });

      await persistSession({
        token: data.token,
        user: data.user,
      });

      await trackLoginSuccess({
        userId: data.user.id,
        loginType: 'email',
      });

      return data.token;
    },
    [persistSession],
  );

  const updateUser = useCallback(
    async (patch: Partial<Pick<User, 'name' | 'email' | 'phone' | 'login'>>) => {
      if (!token || !user) return;
      const next: User = {
        ...user,
        ...patch,
        name: patch.name !== undefined ? patch.name : user.name,
        email: patch.email !== undefined ? patch.email : user.email,
        phone: patch.phone !== undefined ? patch.phone : user.phone,
        login: patch.login !== undefined ? patch.login : user.login,
      };
      await persistSession({ token, user: next });
    },
    [persistSession, token, user],
  );

  const signOut = useCallback(async () => {
    const sessionToken = token;

    // Clear local session first so Sign Out always works when API is down.
    clearPreferredApiBase();
    clearSessionBootstrap();
    await persistSession(null);

    if (!sessionToken) {
      return;
    }

    void (async () => {
      try {
        const { getExpoPushToken } = await import('@/services/device-notifications');
        const { unregisterPushToken } = await import('@/services/notification-api');
        const expoPushToken = await getExpoPushToken().catch(() => null);
        await unregisterPushToken(sessionToken, expoPushToken).catch(() => undefined);
      } catch {
        /* ignore */
      }
      await logoutFromApi(sessionToken, 4000).catch(() => undefined);
    })();
  }, [persistSession, token]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, token, isLoading, signIn, signUp, updateUser, signOut }),
    [user, token, isLoading, signIn, signUp, updateUser, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
}
