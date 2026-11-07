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
      <div
        style={{ width: dim, height: dim }}
        className="relative grid place-items-center rounded-[8px] bg-primary text-primary-foreground"
      >
        <span className="font-display font-black" style={{ fontSize: dim * 0.55, lineHeight: 1 }}>
          S
        </span>
        <span className="absolute -right-1 -bottom-1 h-2 w-2 rounded-full bg-foreground" />
      </div>
      {withWord && (
        <span className="font-display text-xl font-extrabold tracking-tight">skiller</span>
      )}
    </div>
  );
}
