import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import {
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent,
} from "../components/ui/tabs";
import { Mail, Briefcase, BookOpen } from "lucide-react";
import { GigManagerSection } from "./GigManager";

export default function CRM() {
    // Gig data now comes from the documented /gigs endpoints via GigManagerSection.
    // This request only supplies the summary counters and course enrollments.
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    const load = async () => {
        try {
            const r = await api.get("/dashboard/crm");
            setData(r.data);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, []);

    if (loading) return <div className="py-20 text-center text-muted-foreground">Loading CRM…</div>;
    if (!data) return <div className="py-20 text-center text-muted-foreground">No data.</div>;

    return (
        <div className="mx-auto max-w-6xl px-4 py-6" data-testid="crm-page">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="font-display text-3xl font-bold tracking-tight">CRM</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Manage applicants and enrolled students. Reach out, shortlist and hire.
                    </p>
                </div>
                <Link
                    to="/dashboard"
                    className="rounded-full border border-border px-4 py-2 text-sm hover:bg-accent"
                >
                    ← Dashboard
                </Link>
            </div>

            <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Gigs" value={data.summary.gigs} icon={Briefcase} />
                <Stat label="Applications" value={data.summary.applications} icon={Mail} />
                <Stat label="Courses" value={data.summary.courses} icon={BookOpen} />
                <Stat label="Enrollments" value={data.summary.enrollments} icon={BookOpen} />
            </div>

            <Tabs defaultValue="gigs" className="w-full">
                <TabsList className="rounded-full bg-secondary p-1" data-testid="crm-tabs">
                    <TabsTrigger value="gigs" className="rounded-full" data-testid="crm-tab-gigs">
                        Gigs & Applicants
                    </TabsTrigger>
                    <TabsTrigger value="courses" className="rounded-full" data-testid="crm-tab-courses">
                        Course enrollments
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="gigs" className="mt-6">
                    <GigManagerSection embedded />
                </TabsContent>

                <TabsContent value="courses" className="mt-6 space-y-6">
                    {data.courses.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                            You haven't published any course yet.
                        </div>
                    ) : (
                        data.courses.map((b) => (
                            <div key={b.course.id} className="overflow-hidden rounded-2xl border border-border">
                                <div className="border-b border-border p-4">
                                    <div className="font-display text-base font-bold">{b.course.title}</div>
                                    <div className="mt-1 text-xs text-muted-foreground">
                                        {b.course.category} · {b.enrollments.length} enrollments
                                    </div>
                                </div>
                                {b.enrollments.length === 0 ? (
                                    <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                                        No enrollments yet.
                                    </div>
                                ) : (
                                    <div className="divide-y divide-border/60">
                                        {b.enrollments.map((e) => (
                                            <div key={e.id} className="flex items-center gap-3 p-4">
                                                <img
                                                    src={
                                                        e.user?.avatar_url ||
                                                        `https://api.dicebear.com/9.x/initials/svg?seed=${e.user?.name}`
                                                    }
                                                    alt=""
                                                    className="h-9 w-9 rounded-full border border-border object-cover"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <Link
                                                        to={`/u/${e.user?.username}`}
                                                        className="text-sm font-semibold hover:underline"
                                                    >
                                                        @{e.user?.username}
                                                    </Link>
                                                    <div className="text-xs text-muted-foreground">{e.user?.email}</div>
                                                </div>
                                                <a
                                                    href={`mailto:${e.user?.email}`}
                                                    className="grid h-8 w-8 place-items-center rounded-full border border-border hover:bg-accent"
                                                >
                                                    <Mail size={14} />
                                                </a>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </TabsContent>
            </Tabs>
        </div>
    );
}

function Stat({ label, value, icon: Icon }) {
    return (
        <div className="rounded-2xl border border-border p-4">
            <div className="flex items-center justify-between">
                <div className="text-xs uppercase tracking-widest text-muted-foreground">{label}</div>
                {Icon && <Icon size={14} className="text-muted-foreground" />}
            </div>
            <div className="mt-1 font-display text-2xl font-bold">{value}</div>
        </div>
    );
}
