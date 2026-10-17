import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  GraduationCap,
  IndianRupee,
  LogOut,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";

import { useAuthStore } from "../store/authStore";
import { useAdminStore } from "../store/adminStore";
import WithdrawalRequestCard, {
  money,
} from "../components/admin/WithdrawalRequestCard";
import { Logo } from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";

const count = (value) => new Intl.NumberFormat("en-IN").format(Number(value || 0));

export default function AdminDashboard() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  const stats = useAdminStore((state) => state.stats);
  const withdrawals = useAdminStore((state) => state.withdrawals);
  const statsLoading = useAdminStore((state) => state.statsLoading);
  const withdrawalsLoading = useAdminStore((state) => state.withdrawalsLoading);
  const statsError = useAdminStore((state) => state.statsError);
  const withdrawalsError = useAdminStore((state) => state.withdrawalsError);
  const loadAll = useAdminStore((state) => state.loadAll);
  const fetchStats = useAdminStore((state) => state.fetchStats);
  const fetchWithdrawals = useAdminStore((state) => state.fetchWithdrawals);

  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const loading = statsLoading || withdrawalsLoading;
  const statValue = (value, format = count) =>
    statsLoading && !stats ? null : format(value);

  const open = withdrawals.filter(
    (item) => item.status === "pending" || item.status === "processing",
  );
  const visible = showAll ? withdrawals : open;

  return (
    <main className="min-h-screen bg-background" data-testid="admin-dashboard">
      <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Logo />
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest text-primary">
              Admin
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => loadAll()}
              disabled={loading}
              aria-label="Refresh"
              data-testid="admin-refresh"
            >
              <RefreshCw
                size={14}
                className={`sm:mr-1.5 ${loading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={handleLogout}
              aria-label="Log out"
              data-testid="admin-logout"
            >
              <LogOut size={14} className="sm:mr-1.5" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-8">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Admin dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Welcome, {user?.name || user?.username || "Admin"}. Platform numbers
            and creator payouts in one place.
          </p>
        </div>

        <Section title="Platform overview">
          {statsError ? (
            <ErrorBox message={statsError} onRetry={() => fetchStats().catch(() => {})} />
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard title="Total sign-ups" value={statValue(stats?.users?.total)} icon={Users} />
                <StatCard title="Students" value={statValue(stats?.users?.students)} icon={GraduationCap} />
                <StatCard title="Creators" value={statValue(stats?.users?.creators)} icon={UserRound} />
                <StatCard title="Admins" value={statValue(stats?.users?.admins)} icon={ShieldCheck} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <StatCard title="Courses" value={statValue(stats?.courses?.total)} icon={BookOpen} />
                <StatCard
                  title="Course purchases"
                  value={statValue(stats?.courses?.purchased)}
                  icon={ShoppingBag}
                  hint="Paid course purchases"
                />
              </div>
            </div>
          )}
        </Section>

        {/* Every figure here is summed by the backend from paid transactions.
            Nothing is estimated client-side, so a missing number shows as zero
            rather than a guessed percentage. */}
        <Section title="Revenue and payouts">
          {statsError ? (
            <p className="text-sm text-muted-foreground">
              Revenue figures load with the platform stats above.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard
                title="Course revenue"
                value={statValue(stats?.revenue?.total, money)}
                icon={IndianRupee}
                hint="Total of paid course purchases"
              />
              <StatCard
                title="Platform commission"
                value={statValue(stats?.revenue?.platform_commission, money)}
                icon={Wallet}
                hint="Skiller's share"
              />
              <StatCard
                title="Creator earnings"
                value={statValue(stats?.revenue?.creator_earnings, money)}
                icon={TrendingUp}
                hint="Creators' share"
              />
              <StatCard
                title="Awaiting payout"
                value={statValue(stats?.withdrawals?.pending, money)}
                icon={Wallet}
                hint="Reserved for pending requests"
              />
              <StatCard
                title="Paid out"
                value={statValue(stats?.withdrawals?.total_withdrawn, money)}
                icon={CheckCircle2}
                hint="Approved withdrawals to date"
              />
            </div>
          )}
        </Section>

        <Section
          title="Creator withdrawal requests"
          description="Send the money by bank or UPI first, then record it here with the transaction reference."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? "Show pending only" : "Show all"}
            </Button>
          }
        >
          {withdrawalsError ? (
            <ErrorBox
              message={withdrawalsError}
              onRetry={() => fetchWithdrawals().catch(() => {})}
            />
          ) : withdrawalsLoading && withdrawals.length === 0 ? (
            <div className="space-y-3">
              <Skeleton className="h-40 w-full rounded-xl" />
              <Skeleton className="h-40 w-full rounded-xl" />
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center">
              <CheckCircle2 size={32} className="mx-auto mb-3 text-muted-foreground" />
              <p className="font-semibold">
                {showAll ? "No withdrawal requests yet" : "Nothing waiting on you"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                New creator requests show up here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visible.map((item) => (
                <WithdrawalRequestCard key={item.id} item={item} />
              ))}
            </div>
          )}
        </Section>
      </div>
    </main>
  );
}

function Section({ title, description, action, children }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5 md:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">{title}</h2>
          {description && (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function StatCard({ title, value, icon: Icon, hint }) {
  return (
    <article className="rounded-2xl border border-border bg-background/70 p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <span className="rounded-xl bg-primary/10 p-2.5 text-primary">
          <Icon size={18} />
        </span>
      </div>
      {value === null ? (
        <Skeleton className="mt-4 h-8 w-24" />
      ) : (
        <p className="mt-4 break-words font-display text-2xl font-bold tracking-tight">
          {value}
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </article>
  );
}

function ErrorBox({ message, onRetry }) {
  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
      <p className="text-destructive">{message}</p>
      <Button variant="outline" size="sm" className="mt-3 rounded-full" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
