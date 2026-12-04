import { FirebaseError } from "firebase/app";
import { KeyRound, LogIn, UserPlus } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import PrivateAccessModal from "../components/auth/PrivateAccessModal";
import Button from "../components/ui/Button";
import AppVersion from "../components/ui/AppVersion";
import { useAuth } from "../context/AuthContext";
import { useLoading } from "../context/LoadingContext";
import { usePhoneLayout } from "../hooks/usePhoneLayout";
import AuthLayout from "../layouts/AuthLayout";
import { DISPLAY_NAME_MAX_LENGTH } from "../services/userService";

const googleSignInErrors: Record<string, string> = {
  "auth/account-exists-with-different-credential": "An account already uses this email. Sign in with your original method.",
  "auth/popup-blocked": "Allow pop-ups for PaisaFolio, then try again.",
  "auth/operation-not-allowed": "Google sign-in is currently unavailable.",
  "auth/unauthorized-domain": "Google sign-in is unavailable on this address.",
  "auth/network-request-failed": "Check your internet connection and try again.",
};

const LoginPage = () => {
  const {
    firebaseUser, ledgerUser, isLoading, error, login, loginWithGoogle,
    completeGoogleRegistration, logout, resetPassword,
  } = useAuth();
  const { withLoader } = useLoading();
  const isPhone = usePhoneLayout();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isGoogleBusy, setIsGoogleBusy] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const needsGoogleRegistration = !isLoading && !error && !ledgerUser
    && firebaseUser?.providerData.some(provider => provider.providerId === "google.com");

  useEffect(() => {
    if (error) {
      setFormError(error);
    }
  }, [error]);

  if (!isLoading && firebaseUser && ledgerUser) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setResetMessage(null);

    if (password.length < 6) {
      setFormError("Password must be at least 6 characters long.");
      return;
    }

    try {
      await withLoader(() => login(email, password));
    } catch {
      setFormError("Invalid email or password.");
    }
  };

  const handleGoogleSignIn = async () => {
    setFormError(null);
    setResetMessage(null);
    setTermsAccepted(false);
    setDisplayName("");
    setIsGoogleBusy(true);

    try {
      await loginWithGoogle();
    } catch (err) {
      if (err instanceof FirebaseError && err.code === "auth/popup-closed-by-user") return;
      setFormError(
        (err instanceof FirebaseError && googleSignInErrors[err.code])
        || "Google sign-in failed. Please try again.",
      );
    } finally {
      setIsGoogleBusy(false);
    }
  };

  const handleGoogleRegistration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!termsAccepted || !displayName.trim()) return;

    setFormError(null);
    setIsGoogleBusy(true);
    try {
      await completeGoogleRegistration(displayName);
    } catch {
      setFormError("Couldn’t request access. Please try again.");
    } finally {
      setIsGoogleBusy(false);
    }
  };

  const cancelGoogleRegistration = async () => {
    setIsGoogleBusy(true);
    try {
      await logout();
      setTermsAccepted(false);
      setFormError(null);
    } catch {
      setFormError("Couldn’t sign out. Please try again.");
    } finally {
      setIsGoogleBusy(false);
    }
  };

  const handleResetPassword = async () => {
    setFormError(null);
    setResetMessage(null);
    
    if (!email) {
      setFormError("Please enter your email to reset your password.");
      return;
    }

    try {
      await withLoader(() => resetPassword(email));
      setResetMessage("Password reset email sent! Check your inbox.");
    } catch (err: any) {
      setFormError(err.message || "Failed to reset password.");
    }
  };

  return (
    <AuthLayout>
      <div className="mb-9 max-sm:mb-6">
        {isPhone ? (
          <div className="phone-login-brand flex items-center gap-3">
            <span className="phone-brand-icon"><KeyRound size={19} aria-hidden="true" /></span>
            <p className="text-lg font-semibold text-white">PaisaFolio</p>
          </div>
        ) : (
          <>
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded border border-ledger-line bg-ledger-panel">
              <KeyRound className="h-5 w-5 text-ledger-green" aria-hidden="true" />
            </div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.24em] text-ledger-green">
              Authorized access
            </p>
          </>
        )}
        <h1 className="text-3xl font-semibold text-white">
          {needsGoogleRegistration ? "Request access" : "Sign in"}
        </h1>
      </div>

      {needsGoogleRegistration ? (
        <form className="space-y-5" onSubmit={handleGoogleRegistration}>
          <p className="break-words text-sm text-ledger-label">
            Signed in with Google as {firebaseUser?.email}. An administrator must approve your access.
          </p>
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-ledger-label">Display name</span>
            <input
              className="h-12 w-full rounded border border-ledger-line bg-ledger-input px-4 text-white outline-none transition focus:border-ledger-green"
              type="text"
              autoComplete="name"
              value={displayName}
              onChange={event => setDisplayName(event.target.value)}
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              required
            />
          </label>
          <label className="flex items-start gap-3 text-sm text-ledger-label">
            <input
              className="mt-0.5 h-4 w-4 shrink-0 accent-ledger-green"
              type="checkbox"
              checked={termsAccepted}
              onChange={event => setTermsAccepted(event.target.checked)}
              required
            />
            <span>
              I agree to the{" "}
              <Link to="/terms" target="_blank" className="text-ledger-blue underline">Terms &amp; Conditions</Link>
              {" "}and{" "}
              <Link to="/privacy" target="_blank" className="text-ledger-blue underline">Privacy Policy</Link>.
            </span>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button type="submit" disabled={!termsAccepted || !displayName.trim() || isGoogleBusy}>Request access</Button>
            <Button type="button" variant="secondary" disabled={isGoogleBusy} onClick={cancelGoogleRegistration}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-5">
          <form className="space-y-5" onSubmit={handleSubmit}>
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-ledger-label">Email</span>
              <input
                className="h-12 w-full rounded border border-ledger-line bg-ledger-input px-4 text-white outline-none transition placeholder:text-ledger-muted focus:border-ledger-green"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label className="block">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-ledger-label">Password</span>
                <button
                  type="button"
                  onClick={handleResetPassword}
                  disabled={isLoading || isGoogleBusy}
                  className="text-xs text-ledger-blue transition hover:text-white hover:underline hover:underline-offset-2"
                >
                  Forgot password?
                </button>
              </div>
              <input
                className="h-12 w-full rounded border border-ledger-line bg-ledger-input px-4 text-white outline-none transition placeholder:text-ledger-muted focus:border-ledger-green"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <Button type="submit" disabled={isLoading || isGoogleBusy}>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Login
              </Button>
              <Button type="button" variant="secondary" disabled={isLoading || isGoogleBusy} onClick={() => setIsModalOpen(true)}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Create Account
              </Button>
            </div>
          </form>
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={isLoading || isGoogleBusy}
            onClick={handleGoogleSignIn}
          >
            {isGoogleBusy ? "Connecting to Google…" : "Continue with Google"}
          </Button>
        </div>
      )}

      <div className="mt-4 space-y-3 empty:hidden">
        {formError ? (
          <div role="alert" className="rounded border border-ledger-error-border bg-ledger-error-bg px-4 py-3 text-sm text-ledger-error-text">
            {formError}
          </div>
        ) : null}

        {resetMessage ? (
          <div role="status" className="rounded border border-ledger-green/30 bg-ledger-green/10 px-4 py-3 text-sm text-ledger-green">
            {resetMessage}
          </div>
        ) : null}
      </div>

      <Link to="/enquiry" className="mt-5 block text-center text-sm font-medium text-ledger-blue hover:underline">
        Enquire about access
      </Link>

      <div className="mt-12 pt-6 border-t border-ledger-line text-center space-y-4 max-sm:mt-8">
        <p className="text-[11px] leading-relaxed text-ledger-gray">
          By using PaisaFolio, you agree to the <Link to="/terms" className="text-ledger-blue hover:text-white underline-offset-2 hover:underline transition">Terms & Conditions</Link> and <Link to="/privacy" className="text-ledger-blue hover:text-white underline-offset-2 hover:underline transition">Privacy Policy</Link>.
        </p>
        <p className="text-[11px] leading-relaxed text-ledger-muted">
          PaisaFolio is an informational portfolio tracking and analytics platform and does not provide investment, legal, tax, accounting, or financial advice.
        </p>
        <div className="flex items-center justify-between gap-3 pt-2 text-[11px] text-ledger-gray">
          <AppVersion />
          <span>© 2026 PaisaFolio</span>
        </div>
      </div>

      <PrivateAccessModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </AuthLayout>
  );
};

export default LoginPage;
