import type { Components } from "react-markdown";
import { cn } from "@/lib/utils";

/** The look of Markdown that comes with RepoVault, such as its help. */
export const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="text-2xl font-bold text-foreground border-b border-border pb-2 mb-4">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-xl font-semibold text-foreground border-b border-border pb-2 mb-3 mt-8">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-lg font-medium text-foreground mb-2 mt-6">
      {children}
    </h3>
  ),
  p: ({ children }) => (
    <p className="text-muted-foreground mb-4 leading-relaxed">{children}</p>
  ),
  a: ({ href, children }) => {
    const isExternal = href && !href.startsWith("#");
    if (isExternal) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:text-primary/80"
        >
          {children}
        </a>
      );
    }
    return (
      <a href={href} className="text-primary hover:text-primary/80">
        {children}
      </a>
    );
  },
  ul: ({ children }) => (
    <ul className="list-disc pl-6 mb-4 text-muted-foreground space-y-1">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-6 mb-4 text-muted-foreground space-y-1">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="text-muted-foreground">{children}</li>,
  code: ({ className, children }) => {
    const isBlock = className?.includes("language-");
    if (isBlock) {
      return (
        <code className={cn("text-sm font-mono", className)}>{children}</code>
      );
    }
    return (
      <code className="bg-muted px-1.5 py-0.5 rounded text-sm font-mono">
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="bg-muted/50 rounded-lg p-4 overflow-x-auto text-sm font-mono mb-4">
      {children}
    </pre>
  ),
  strong: ({ children }) => (
    <strong className="text-foreground font-semibold">{children}</strong>
  ),
};
