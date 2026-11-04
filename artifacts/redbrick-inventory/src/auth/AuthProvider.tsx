import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useAuth, useClerk, useUser } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { setAuthTokenGetter } from "@workspace/api-client-react";

type AuthContextValue = {
  user: NonNullable<ReturnType<typeof useUser>["user"]> | null;
  isLoading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn, getToken, sessionId } = useAuth();
  const { user } = useUser();
  const { signOut: clerkSignOut } = useClerk();
  const sessionKey = !isLoaded ? null : isSignedIn ? sessionId : "signed-out";
  const [boundSession, setBoundSession] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !sessionKey) return;
    // The API is a separate Railway origin, so authenticated requests use
    // Clerk's session token in Authorization rather than a shared cookie.
    setAuthTokenGetter(isSignedIn ? () => getToken() : null);
    setBoundSession(sessionKey);
    return () => setAuthTokenGetter(null);
  }, [getToken, isLoaded, isSignedIn, sessionKey]);

  useEffect(() => {
    queryClient.clear();
  }, [queryClient, user?.id]);

  return (
    <AuthContext.Provider
      value={{
        user: user ?? null,
        // Do not mount API consumers before the current session's token getter.
        isLoading: !isLoaded || !sessionKey || boundSession !== sessionKey || (isSignedIn && !user),
        signOut: () => clerkSignOut(),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useMaloAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useMaloAuth must be used inside AuthProvider");
  }
  return value;
}
