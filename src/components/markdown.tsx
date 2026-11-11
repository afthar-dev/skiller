import { renderMarkdown } from "@/lib/markdown/render";
import { cn } from "@/lib/utils";

/** Renders markdown from the API. Headings start at `headingStart` (2: under the page's h1). Safe by construction: raw html is off and unsafe link schemes are dropped (see renderMarkdown). */
export function Markdown({ source, className, headingStart = 2 }: { source: string; className?: string; headingStart?: number }) {
  return (
    <div
      className={cn(
        "space-y-3 text-sm leading-relaxed [&_a]:text-link [&_a]:underline [&_a]:underline-offset-4 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-bold [&_h3]:font-bold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_ul]:list-disc [&_ul]:pl-5",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(source, { headingStart }) }}
    />
  );
}
