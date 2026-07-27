import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Edit3, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { api, formatApiError } from "../lib/api";
import { fileSrc } from "../lib/upload";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../components/ui/dialog";

const money = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN")}`;

export default function CourseManager() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(null);
  const [target, setTarget] = useState(null);
  const loadCourses = async () => {
    setLoading(true);
    try { const { data } = await api.get("/dashboard/courses"); setCourses(Array.isArray(data) ? data : []); }
    catch (error) { toast.error(formatApiError(error.response?.data?.detail) || "Could not load your courses."); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadCourses(); }, []);
  const confirmDelete = async () => {
    if (!target) return;
    setDeleting(target.id);
    try { await api.delete(`/courses/${target.id}`); setCourses((items) => items.filter((course) => course.id !== target.id)); toast.success("Course deleted permanently."); setTarget(null); }
    catch (error) { toast.error(formatApiError(error.response?.data?.detail) || "Could not delete this course."); }
    finally { setDeleting(null); }
  };
  const enrollmentCount = (course) => course.enrollments ?? course.students ?? 0;
  const totalEnrollments = courses.reduce((total, course) => total + Number(enrollmentCount(course) || 0), 0);
  return <div className="mx-auto max-w-6xl px-4 py-6" data-testid="course-manager-page">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">Creator studio</p><h1 className="mt-1 font-display text-3xl font-bold tracking-tight">My courses</h1><p className="mt-1 text-sm text-muted-foreground">Create, update and organise the courses you teach.</p></div><Button asChild className="rounded-full" data-testid="create-course-btn"><Link to="/dashboard/courses/new"><Plus size={16} className="mr-1.5" />Create course</Link></Button></div>
    <div className="mb-7 grid gap-3 sm:grid-cols-3"><Metric label="Published courses" value={courses.length} icon={BookOpen} /><Metric label="Total enrolments" value={totalEnrollments.toLocaleString("en-IN")} icon={Users} /><Metric label="Potential sales" value={money(courses.reduce((total, c) => total + Number(c.price || 0) * Number(enrollmentCount(c) || 0), 0))} /></div>
    {loading ? <div className="py-20 text-center text-sm text-muted-foreground">Loading your courses…</div> : courses.length === 0 ? <div className="rounded-2xl border border-dashed border-border px-6 py-16 text-center"><BookOpen className="mx-auto text-primary" size={30} /><h2 className="mt-4 font-display text-xl font-bold">Teach your first course</h2><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Add a course, its lessons and learning resources in one guided studio.</p><Button asChild className="mt-5 rounded-full"><Link to="/dashboard/courses/new">Create course</Link></Button></div> : <div className="grid gap-4 md:grid-cols-2">{courses.map((course) => <article key={course.id} className="overflow-hidden rounded-2xl border border-border bg-card"><div className="flex gap-4 p-4"><div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-muted">{course.thumbnail ? <img src={fileSrc(course.thumbnail)} alt="" className="h-full w-full object-cover" /> : <BookOpen className="m-7 text-muted-foreground" size={24} />}</div><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold text-primary">{course.category || "General"}</p><h2 className="truncate font-display text-lg font-bold">{course.title}</h2></div><span className="shrink-0 text-sm font-bold">{money(course.price)}</span></div><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span>{course.lessons || 0} lessons</span><span>{enrollmentCount(course)} enrolled</span></div><div className="mt-4 flex gap-2"><Button asChild variant="outline" size="sm" className="rounded-full"><Link to={`/dashboard/courses/${course.id}/edit`}><Edit3 size={14} className="mr-1" />Edit</Link></Button><Button variant="ghost" size="sm" className="rounded-full text-destructive hover:text-destructive" onClick={() => setTarget(course)}><Trash2 size={14} className="mr-1" />Delete</Button></div></div></div></article>)}</div>}
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && !deleting && setTarget(null)}><DialogContent><DialogHeader><DialogTitle>Delete course permanently?</DialogTitle><DialogDescription>{target ? <>“{target.title}” and its lessons will be permanently deleted. This may affect existing enrolments and cannot be undone.</> : null}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" className="rounded-full" disabled={Boolean(deleting)} onClick={() => setTarget(null)}>Cancel</Button><Button className="rounded-full bg-destructive hover:bg-destructive/90" disabled={Boolean(deleting)} onClick={confirmDelete}>{deleting ? "Deleting…" : "Delete course"}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
function Metric({ label, value, icon: Icon }) { return <div className="rounded-2xl border border-border p-4"><div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-muted-foreground"><span>{label}</span>{Icon && <Icon size={15} />}</div><div className="mt-2 font-display text-2xl font-bold">{value}</div></div>; }
