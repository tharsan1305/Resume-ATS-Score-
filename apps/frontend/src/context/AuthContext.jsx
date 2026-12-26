import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { isSupabaseConfigured, supabase } from "../lib/supabase.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const verifyWithBackend = useCallback(async (nextSession) => {
    if (!nextSession?.access_token) {
      setSession(null);
      setUser(null);
      return null;
    }

    const res = await apiRequest("/api/me", {
      token: nextSession.access_token,
    });

    if (!res.ok) {
      // Clear stale/invalid session so protected routes stay locked.
      if (res.status === 401 && supabase) {
        await supabase.auth.signOut().catch(() => {});
      }
      setSession(null);
      setUser(null);
      return null;
    }

    setSession(nextSession);
    setUser(res.data);
    return res.data;
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      await verifyWithBackend(data.session);
      if (active) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      if (!nextSession) {
        setSession(null);
        setUser(null);
      } else {
        setSession(nextSession);
        setUser((prev) => prev || { id: nextSession.user.id, email: nextSession.user.email });
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [verifyWithBackend]);

  const signIn = async (email, password) => {
    if (!supabase) {
      throw new Error(
        "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env."
      );
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    const verified = await verifyWithBackend(data.session);
    if (!verified) {
      throw new Error("Could not verify your session with the backend (/api/me).");
    }
    return verified;
  };

  const signUp = async (email, password, profile) => {
    if (!supabase) {
      throw new Error(
        "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env."
      );
    }
    // Student metadata is stored by the DB trigger into public.profiles
    // even when email confirmation is enabled.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: profile },
    });
    if (error) throw error;

    if (data.session?.access_token) {
      const profileRes = await apiRequest("/api/profile", {
        method: "PUT",
        token: data.session.access_token,
        body: profile,
      });
      if (!profileRes.ok) {
        throw new Error(
          profileRes.data?.error ||
            "Account created, but could not save profile details to the database."
        );
      }
      await verifyWithBackend(data.session);
    }
    return data;
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSession(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        token: session?.access_token || "",
        user,
        loading,
        isSupabaseConfigured,
        signIn,
        signUp,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
