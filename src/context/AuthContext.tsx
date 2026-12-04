import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { auth } from "../config/firebase";
import { getLedgerUser } from "../services/userService";
import type { LedgerUser } from "../types/user";
import { createAuditLog } from "../services/auditService";

type AuthContextValue = {
  firebaseUser: User | null;
  ledgerUser: LedgerUser | null;
  isLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, termsVersion?: string, privacyVersion?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [ledgerUser, setLedgerUser] = useState<LedgerUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isRegistering = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (isRegistering.current) return;
      setIsLoading(true);
      setError(null);
      setFirebaseUser(currentUser);

      if (!currentUser) {
        setLedgerUser(null);
        setIsLoading(false);
        return;
      }

      try {
        const profile = await getLedgerUser(currentUser.uid);
        setLedgerUser(profile);

        if (profile?.status === "active" && profile.notifications?.enabled !== false) {
          void import("../services/notificationService").then(({ syncPushDevice }) => syncPushDevice(currentUser.uid));
        }
      } catch (profileError) {
        setLedgerUser(null);
        setError(
          profileError instanceof Error
            ? profileError.message
            : "Unable to load user profile.",
        );
      } finally {
        setIsLoading(false);
      }
    });

    return unsubscribe;
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    const cred = await signInWithEmailAndPassword(auth, email, password);
    try {
      const profile = await getLedgerUser(cred.user.uid);
      if (profile?.status === "active") {
        createAuditLog({
          eventType: "user_login",
          entityType: "system",
          entityId: cred.user.uid,
          userUid: cred.user.uid,
          userName: profile.name,
          description: `User logged in (Role: ${profile.role})`,
        }).catch(e => console.error("Failed to log login event", e));
      }
    } catch (e) {
      console.error("Failed to fetch profile during login", e);
    }
  }, []);

  const logout = useCallback(async () => {
    if (ledgerUser?.status === "active") {
      createAuditLog({
        eventType: "user_logout",
        entityType: "system",
        entityId: ledgerUser.uid,
        userUid: ledgerUser.uid,
        userName: ledgerUser.name,
        description: `User logged out (Role: ${ledgerUser.role})`,
      }).catch(e => console.error("Failed to log logout event", e));
    }
    const uid = auth.currentUser?.uid;
    if (uid) {
      const unregister = import("../services/notificationService")
        .then(({ unregisterPushDevice }) => unregisterPushDevice(uid))
        .catch(error => console.warn("Couldn’t disconnect push notifications", error));
      // Keep sign-out responsive when Firestore or FCM is offline.
      await new Promise<void>(resolve => {
        const timeout = setTimeout(resolve, 1500);
        void unregister.finally(() => {
          clearTimeout(timeout);
          resolve();
        });
      });
    }
    await signOut(auth);
  }, [ledgerUser]);

  const register = useCallback(async (name: string, email: string, password: string, termsVersion?: string, privacyVersion?: string) => {
    setError(null);
    setIsLoading(true);
    isRegistering.current = true;
    try {
      const { createUserWithEmailAndPassword } = await import("firebase/auth");
      const { doc, setDoc, serverTimestamp } = await import("firebase/firestore");
      const { db } = await import("../config/firebase");

      const cred = await createUserWithEmailAndPassword(auth, email, password);
      
      const now = new Date().toISOString();

      await setDoc(doc(db, "users", cred.user.uid), {
        name,
        role: "viewer",
        status: "pending",
        portfolios: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        termsAcceptedAt: now,
        termsVersion: termsVersion || "1.0",
        privacyVersion: privacyVersion || "1.0"
      });

      // Log the terms acceptance
      createAuditLog({
        eventType: "terms_accepted",
        entityType: "system",
        entityId: cred.user.uid,
        userUid: cred.user.uid,
        userName: name,
        description: `Accepted Terms v${termsVersion || "1.0"} and Privacy Policy v${privacyVersion || "1.0"}`,
      }).catch(e => console.error("Failed to log terms acceptance", e));

      setLedgerUser(await getLedgerUser(cred.user.uid));
      setFirebaseUser(cred.user);
    } catch (e: any) {
      console.error("Registration failed", e);
      throw new Error(e.message || "Registration failed");
    } finally {
      isRegistering.current = false;
      setIsLoading(false);
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    setError(null);
    try {
      const { sendPasswordResetEmail } = await import("firebase/auth");
      await sendPasswordResetEmail(auth, email);
    } catch (e: any) {
      console.error("Password reset failed", e);
      throw new Error(e.message || "Failed to send reset email");
    }
  }, []);

  const value = useMemo(
    () => ({
      firebaseUser,
      ledgerUser,
      isLoading,
      error,
      login,
      logout,
      register,
      resetPassword,
    }),
    [firebaseUser, ledgerUser, isLoading, error, login, logout, register, resetPassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }

  return context;
};
