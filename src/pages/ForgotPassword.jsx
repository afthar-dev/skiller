import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";

import { useAuthStore } from "../store/authStore";
import { Logo } from "../components/Logo";
import OtpStep, { errorText } from "../components/OtpStep";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import ThemeToggle from "../components/ThemeToggle";

const MIN_PASSWORD = 6;

// Three steps on one page: email -> emailed code -> new password. The code is
// exchanged for a short-lived reset token, and only that token can set the
// password, so a reload means starting over (the token is never stored).
export default function ForgotPassword() {
  const requestPasswordReset = useAuthStore((state) => state.requestPasswordReset);
  const resendResetOtp = useAuthStore((state) => state.resendResetOtp);
  const verifyResetOtp = useAuthStore((state) => state.verifyResetOtp);
  const resetPassword = useAuthStore((state) => state.resetPassword);
  const navigate = useNavigate();

  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  const sendCode = async (event) => {
    event.preventDefault();
    setLoading(true);
    try {
      await requestPasswordReset(email);
      setStep("code");
    } catch (err) {
      toast.error(errorText(err, "Could not send a reset code."));
    } finally {
      setLoading(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD) {
      toast.error(`Use at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== confirm) {
      toast.error("Passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      await resetPassword({ resetToken, newPassword: password });
      toast.success("Password updated. Sign in with your new password.");
      navigate("/login", { replace: true });
    } catch (err) {
      const message = errorText(err, "Could not update your password.");
      toast.error(message);
      // The reset token is single-use and lasts 10 minutes. Once the backend
      // says the session is gone, the only way forward is a fresh code.
      if (/start over|expired/i.test(message)) {
        setResetToken(null);
        setPassword("");
        setConfirm("");
        setStep("email");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="relative grid min-h-screen place-items-center px-6 py-12"
      data-testid="forgot-password-page"
    >
      <div className="absolute right-6 top-6">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <Logo />
        </div>

        {step === "code" ? (
          <OtpStep
            email={email}
            title="Enter your reset code"
            description={
              <>
                If an account exists for{" "}
                <span className="font-semibold text-foreground">{email}</span>,
                we've sent it a 6-digit code.
              </>
            }
            onVerify={async (code) => {
              setResetToken(await verifyResetOtp(email, code));
              setStep("password");
            }}
            onResend={() => resendResetOtp(email)}
            onBack={() => setStep("email")}
          />
        ) : step === "password" ? (
          <>
            <div className="mb-4 inline-flex rounded-2xl bg-primary/10 p-3 text-primary">
              <KeyRound size={22} />
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight">
              Choose a new password
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Finish within 10 minutes, or you'll need a new code.
            </p>
            <form onSubmit={savePassword} className="mt-8 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="pw">New password</Label>
                <Input
                  id="pw"
                  type="password"
                  required
                  minLength={MIN_PASSWORD}
                  autoComplete="new-password"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={`At least ${MIN_PASSWORD} characters`}
                  data-testid="reset-pw-input"
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pwc">Confirm password</Label>
                <Input
                  id="pwc"
                  type="password"
                  required
                  minLength={MIN_PASSWORD}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  data-testid="reset-pwc-input"
                  className="rounded-xl"
                />
              </div>
              <Button
                type="submit"
                disabled={loading}
                className="h-11 w-full rounded-full"
                data-testid="reset-submit-btn"
              >
                {loading ? "Updating…" : "Update password"}
              </Button>
            </form>
          </>
        ) : (
          <>
            <h1 className="font-display text-3xl font-bold tracking-tight">
              Reset your password
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter your email and we'll send you a 6-digit code.
            </p>
            <form onSubmit={sendCode} className="mt-8 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  data-testid="forgot-email-input"
                  className="rounded-xl"
                />
              </div>
              <Button
                type="submit"
                disabled={loading}
                className="h-11 w-full rounded-full"
                data-testid="forgot-submit-btn"
              >
                {loading ? "Sending…" : "Send code"}
              </Button>
              <div className="text-center text-sm text-muted-foreground">
                <Link to="/login" className="hover:underline">
                  Back to sign in
                </Link>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
