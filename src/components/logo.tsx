import { cn } from "@/lib/utils";

const DIMS = { sm: 24, md: 32, lg: 40 } as const;

export function Logo({
  size = "md",
  withWord = true,
  className,
}: {
  size?: keyof typeof DIMS;
  withWord?: boolean;
  className?: string;
}) {
  const dim = DIMS[size];
  return (
    <div className={cn("flex items-center gap-2", className)} data-testid="brand-logo">
      {/* The S is generated content: it is a picture, not text, so it never joins the link's visible label. */}
      <div
        aria-hidden
        style={{ width: dim, height: dim, fontSize: dim * 0.55, lineHeight: 1 }}
        className="relative grid place-items-center rounded-[8px] bg-primary font-display font-black text-primary-foreground before:content-['S']"
      >
        <span className="absolute -right-1 -bottom-1 h-2 w-2 rounded-full bg-foreground" />
      </div>
      {withWord && (
        <span className="font-display text-xl font-extrabold tracking-tight">skiller</span>
      )}
    </div>
  );
}
