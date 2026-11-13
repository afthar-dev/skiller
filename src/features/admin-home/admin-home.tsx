"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Loading } from "@/components/page-states";
import { AdminError, AdminPage, PermissionGate, isForbidden, usePermissions } from "@/features/admin-kit";
import { api, unwrap } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";

const PAGE = 100;

type Queue = { key: string; label: string; href: string; permissions: readonly string[]; load: () => Promise<{ items: unknown[]; nextCursor?: string | null }> };

/** The work waiting for staff. Each count is the first page of that queue (the API has no count call), so a long queue reads "100+". */
const QUEUES: Queue[] = [
  {
    key: "review",
    label: "Courses to review",
    href: "/admin/courses/review",
    permissions: ["course.review"],
    load: async () => unwrap(await api.GET("/v1/admin/courses/review-queue", { params: { query: { limit: PAGE } } })),
  },
  {
    key: "reports",
    label: "Open reports",
    href: "/admin/moderation",
    permissions: ["moderation.review"],
    load: async () => unwrap(await api.GET("/v1/admin/moderation/reports", { params: { query: { limit: PAGE } } })),
  },
  {
    key: "refunds",
    label: "Refunds to decide",
    href: "/admin/refunds?status=REQUESTED",
    permissions: ["billing.refund"],
    load: async () => unwrap(await api.GET("/v1/admin/refunds", { params: { query: { limit: PAGE, status: "REQUESTED" } } })),
  },
  {
    key: "payouts",
    label: "Payouts to decide",
    href: "/admin/payouts?status=REQUESTED",
    permissions: ["wallet.view_any"],
    load: async () => unwrap(await api.GET("/v1/admin/payouts", { params: { query: { limit: PAGE, status: "REQUESTED" } } })),
  },
];

const tile = "flex flex-col gap-1 rounded-xl border border-border p-4";

function QueueTile({ queue }: { queue: Queue }) {
  const result = useQuery({ queryKey: ["admin", "home", queue.key], queryFn: queue.load });
  const count = result.data && !isForbidden(result.error) ? `${result.data.items.length}${result.data.nextCursor ? "+" : ""}` : null;
  return (
    <Link href={queue.href} className={`${tile} h-full outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60`}>
      <span className="text-sm text-muted-foreground">{queue.label}</span>
      <span className="font-display text-3xl font-black">
        {result.isPending ? "…" : count ?? (isForbidden(result.error) ? "No access" : "Unavailable")}
      </span>
    </Link>
  );
}

function Overview() {
  const result = useQuery({ queryKey: ["admin", "home", "overview"], queryFn: async () => unwrap(await api.GET("/v1/admin/analytics/overview", { params: { query: {} } })) });
  if (result.isPending) return <Loading label="Loading overview" />;
  if (result.error && (isForbidden(result.error) || !result.data)) return <AdminError error={result.error} onRetry={() => void result.refetch()} />;
  const { metrics, from, to, dataThrough } = result.data!;
  return (
    <section aria-label="Overview" className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold">Overview</h2>
      <p className="text-sm text-muted-foreground">
        {from} to {to}
        {dataThrough ? `, data through ${dataThrough}` : ""}
      </p>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {metrics.map((m) => (
          <li key={m.key} className={tile}>
            <span className="text-sm text-muted-foreground">{m.label}</span>
            <span className="font-display text-2xl font-black">{m.unit === "paise" ? formatPaise(String(m.value)) : String(m.value)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `/admin`: the platform at a glance and the queues that need someone, each tile only for a member who can act on it. */
export function AdminHome() {
  const { canAny } = usePermissions();
  return (
    <AdminPage title="Overview" description="What needs attention, and how the platform is doing.">
      <section aria-label="Needs action" className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold">Needs action</h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {QUEUES.filter((q) => canAny(q.permissions)).map((q) => (
            <li key={q.key}>
              <QueueTile queue={q} />
            </li>
          ))}
        </ul>
      </section>
      <PermissionGate permission="analytics.view">
        <Overview />
      </PermissionGate>
    </AdminPage>
  );
}
