import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** A repo's README. `className` adds to the styles of its text. */
export function ReadmeCard({ readme, className = "" }: { readme: string; className?: string }) {
  return (
    <div className="border border-border rounded-xl bg-secondary overflow-hidden">
      <div className="px-4 py-3 border-b border-border bg-card">
        <h2 className="text-sm font-semibold text-foreground">README.md</h2>
      </div>
      <div
        className={`p-6 prose prose-invert prose-sm max-w-none
          prose-headings:text-foreground prose-headings:border-b prose-headings:border-border prose-headings:pb-2
          prose-p:text-muted-foreground prose-a:text-primary prose-strong:text-foreground
          prose-code:text-destructive prose-code:bg-accent prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded
          prose-pre:bg-background prose-pre:border prose-pre:border-border
          prose-li:text-muted-foreground prose-blockquote:border-border prose-blockquote:text-muted-foreground
          prose-hr:border-border prose-img:rounded-lg ${className}`}
      >
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{readme}</ReactMarkdown>
      </div>
    </div>
  );
}
