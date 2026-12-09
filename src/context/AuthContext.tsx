import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { doc, onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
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
import { auth, db } from "../config/firebase";
import { getLedgerUser, validateDisplayName } from "../services/userService";
import type { LedgerUser } from "../types/user";
import { createAuditLog } from "../services/auditService";

type AuthContextValue = {
  firebaseUser: User | null;
  ledgerUser: LedgerUser | null;
  isLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  completeGoogleRegistration: (displayName: string) => Promise<void>;
  register: (name: string, email: string, password: string, termsVersion?: string, privacyVersion?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
};

const logLogin = (profile: LedgerUser | null) => {
  if (profile?.status !== "active") return;
  void createAuditLog({
    eventType: "user_login",
    entityType: "system",
    entityId: profile.uid,
    userUid: profile.uid,
    userName: profile.name,
    description: `User logged in (Role: ${profile.role})`,
  }).catch(error => console.error("Failed to log login event", error));
};

const createPendingProfile = async (
  uid: string,
  name: string,
  termsVersion = "1.0",
  privacyVersion = "1.0",
) => {
  const ref = doc(db, "users", uid);
  const created = await runTransaction(db, async transaction => {
    if ((await transaction.get(ref)).exists()) return false;
    transaction.set(ref, {
      name,
      role: "viewer",
      status: "pending",
      portfolios: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      termsAcceptedAt: new Date().toISOString(),
      termsVersion,
      privacyVersion,
    });
    return true;
  });

  if (created) {
    void createAuditLog({
      eventType: "terms_accepted",
      entityType: "system",
      entityId: uid,
      userUid: uid,
      userName: name,
      description: `Accepted Terms v${termsVersion} and Privacy Policy v${privacyVersion}`,
    }).catch(error => console.error("Failed to log terms acceptance", error));
  }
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
      setLedgerUser(null);
      setFirebaseUser(currentUser);

      if (!currentUser) {
        setIsLoading(false);
        return;
      }

      try {
        const profile = await getLedgerUser(currentUser.uid);
        if (auth.currentUser?.uid !== currentUser.uid) return;
        setLedgerUser(profile);

        if (profile?.status === "active" && profile.notifications?.enabled !== false) {
          void import("../services/notificationService").then(({ syncPushDevice }) => syncPushDevice(currentUser.uid));
        }
      } catch (profileError) {
        if (auth.currentUser?.uid !== currentUser.uid) return;
        setError(
          profileError instanceof Error
            ? profileError.message
            : "Unable to load user profile.",
        );
      } finally {
        if (auth.currentUser?.uid === currentUser.uid) setIsLoading(false);
      }
    });

    return unsubscribe;
  }, []);

  const profileUid = ledgerUser?.uid;
  useEffect(() => {
    if (!profileUid) return;
    return onSnapshot(doc(db, "users", profileUid), snapshot => {
      const profile = snapshot.data();
      setLedgerUser(current => {
        if (current?.uid !== profileUid || !profile) return current;
        const name = typeof profile.name === "string" && profile.name.trim() ? profile.name : current.name;
        const status = profile.status === "rejected" ||
          (current.status === "rejected" && profile.status === "pending")
          ? profile.status
          : current.status;
        if (current.name === name && current.status === status) return current;
        return { ...current, name, status, active: status === "rejected" ? false : current.active };
      });
    }, () => {});
  }, [profileUid]);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    const cred = await signInWithEmailAndPassword(auth, email, password);
    try {
      logLogin(await getLedgerUser(cred.user.uid));
    } catch (e) {
      console.error("Failed to fetch profile during login", e);
    }
  }, []);

  const loginWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const previousUid = auth.currentUser?.uid;
    const { user } = await signInWithPopup(auth, provider);
    try {
      const profile = await getLedgerUser(user.uid);
      if (previousUid === user.uid && auth.currentUser?.uid === user.uid) {
        setError(null);
        setLedgerUser(profile);
      }
      logLogin(profile);
    } catch (profileError) {
      if (previousUid === user.uid) throw profileError;
      console.error("Failed to fetch profile during Google login", profileError);
    }
  }, []);

  const completeGoogleRegistration = useCallback(async (displayName: string) => {
    const user = auth.currentUser;
    if (!user?.providerData.some(provider => provider.providerId === GoogleAuthProvider.PROVIDER_ID)) {
      throw new Error("Sign in with Google again to continue.");
    }

    const name = validateDisplayName(displayName);
    await createPendingProfile(user.uid, name);
    const profile = await getLedgerUser(user.uid);
    if (auth.currentUser?.uid === user.uid) setLedgerUser(profile);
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
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await createPendingProfile(cred.user.uid, name, termsVersion || "1.0", privacyVersion || "1.0");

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
      loginWithGoogle,
      completeGoogleRegistration,
      logout,
      register,
      resetPassword,
    }),
    [firebaseUser, ledgerUser, isLoading, error, login, loginWithGoogle, completeGoogleRegistration, logout, register, resetPassword],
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
