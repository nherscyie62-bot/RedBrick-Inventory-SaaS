import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { setAuthTokenGetter } from "@workspace/api-client-react";
import { supabase } from "./supabase";

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const lastUserId = useRef<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setIsLoading(false);
      setAuthTokenGetter(null);
      return;
    }

    setAuthTokenGetter(async () => {
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      const nextUserId = nextSession?.user.id ?? null;
      if (lastUserId.current !== nextUserId) {
        queryClient.clear();
        lastUserId.current = nextUserId;
      }
      setSession(nextSession);
      setIsLoading(false);
    });

    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) {
          setSession(null);
        } else {
          const nextUserId = data.session?.user.id ?? null;
          if (lastUserId.current !== nextUserId) {
            queryClient.clear();
            lastUserId.current = nextUserId;
          }
          setSession(data.session);
        }
        setIsLoading(false);
      })
      .catch(() => {
        setSession(null);
        setIsLoading(false);
      });

    return () => {
      subscription.unsubscribe();
      setAuthTokenGetter(null);
    };
  }, [queryClient]);

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  return (
    <AuthContext.Provider
      value={{ session, user: session?.user ?? null, isLoading, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useRedBrickAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useRedBrickAuth must be used inside AuthProvider");
  }
  return value;
}
