import { formatPaise } from "@/lib/money/format";

export type SeriesPoint = { day: string; value: number | string };

const W = 640;
const H = 220;
const PAD = { left: 8, right: 8, top: 12, bottom: 24 };

export const formatValue = (value: number | string, unit: "count" | "paise"): string => (unit === "paise" ? formatPaise(String(value)) : String(value));

/**
 * A daily series as a plain SVG line. The picture is only for looking: its text alternative says the range, the highest day and the
 * latest value, and the same numbers are in a table under it. Values are shown exactly as the API sent them; the drawing position is the
 * only thing computed from them.
 */
export function SeriesChart({ label, unit, points }: { label: string; unit: "count" | "paise"; points: SeriesPoint[] }) {
  if (points.length === 0) return <p className="text-sm text-muted-foreground">No days in this range.</p>;
  const nums = points.map((p) => Number(p.value));
  const max = Math.max(...nums, 0);
  let peak = 0;
  nums.forEach((n, i) => {
    if (n > nums[peak]) peak = i;
  });
  const x = (i: number) => PAD.left + (points.length === 1 ? (W - PAD.left - PAD.right) / 2 : (i * (W - PAD.left - PAD.right)) / (points.length - 1));
  const y = (n: number) => H - PAD.bottom - (max === 0 ? 0 : (n / max) * (H - PAD.top - PAD.bottom));
  const path = nums.map((n, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const summary = `${label}, ${first.day} to ${last.day}. Highest ${formatValue(points[peak].value, unit)} on ${points[peak].day}. Latest ${formatValue(last.value, unit)}.`;
  const id = `chart-${label.replace(/\W+/g, "-").toLowerCase()}`;

  return (
    <figure className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} className="h-auto w-full text-foreground">
        <title id={`${id}-t`}>{label}</title>
        <desc id={`${id}-d`}>{summary}</desc>
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="currentColor" strokeOpacity={0.3} />
        <path d={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
        {points.length <= 60 && nums.map((n, i) => <circle key={points[i].day} cx={x(i)} cy={y(n)} r={2.5} fill="currentColor" />)}
        <text x={PAD.left} y={H - 6} fontSize={11} fill="currentColor" aria-hidden="true">
          {first.day}
        </text>
        <text x={W - PAD.right} y={H - 6} fontSize={11} textAnchor="end" fill="currentColor" aria-hidden="true">
          {last.day}
        </text>
        <text x={PAD.left} y={10} fontSize={11} fill="currentColor" aria-hidden="true">
          {formatValue(points[peak].value, unit)}
        </text>
      </svg>
      <figcaption className="text-sm text-muted-foreground">{summary}</figcaption>
      <details>
        <summary className="cursor-pointer text-sm text-link underline-offset-4 hover:underline">Show as a table</summary>
        <table aria-label={`${label} by day`} className="mt-2 w-full max-w-md border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground uppercase">
              <th scope="col" className="py-1 pr-4 font-medium">
                Day
              </th>
              <th scope="col" className="py-1 font-medium">
                {label}
              </th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.day} className="border-b border-border">
                <td className="py-1 pr-4">{p.day}</td>
                <td className="py-1">{formatValue(p.value, unit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
