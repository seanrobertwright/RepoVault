"use client";

import { useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { FileText } from "lucide-react";

// Custom sanitization schema based on GitHub's — allows safe HTML while blocking XSS vectors
const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames || []),
    "summary", "details", "div", "span", "p", "br", "hr",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "ul", "ol", "li", "dl", "dt", "dd",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    "blockquote", "pre", "code", "em", "strong", "del", "ins",
    "a", "img", "picture", "source", "sub", "sup",
  ],
  attributes: {
    ...defaultSchema.attributes,
    img: ["src", "alt", "width", "height", "loading"],
    a: ["href", "title", "target", "rel"],
    code: ["className"],
    input: ["type", "checked", "disabled", "readOnly"],
    td: ["align", "valign", "colSpan", "rowSpan"],
    th: ["align", "valign", "colSpan", "rowSpan"],
  },
};

interface ReadmeViewerProps {
  repoId: string;
  owner: string;
  name: string;
}

export function ReadmeViewer({ repoId, owner, name }: ReadmeViewerProps) {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchReadme() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/readme`);
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || `Error ${res.status}`);
        }
        const data = await res.json();
        setContent(data.content);
      } catch (err: any) {
        setError(err.message || "Failed to load README");
      } finally {
        setLoading(false);
      }
    }
    fetchReadme();
  }, [repoId]);

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-2 mb-6">
          <div className="w-5 h-5 bg-[#16162a] rounded animate-pulse" />
          <div className="h-5 w-32 bg-[#16162a] rounded animate-pulse" />
        </div>
        {[...Array(12)].map((_, i) => (
          <div
            key={i}
            className="h-4 bg-[#16162a] rounded animate-pulse mb-3"
            style={{ width: `${40 + Math.random() * 55}%`, animationDelay: `${i * 0.05}s` }}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-[#ff2d95]/10 border border-[#ff2d95]/30 rounded-xl p-4 text-sm text-[#ff2d95]">
          {error}
        </div>
      </div>
    );
  }

  if (!content) {
    return (
      <div className="p-6 flex flex-col items-center justify-center py-20 text-center">
        <FileText className="w-10 h-10 text-[#8888aa]/40 mb-3" />
        <p className="text-[#8888aa] text-sm">No README found for this repository.</p>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="bg-[#16162a] border border-[#ff2d95]/20 rounded-xl overflow-hidden">
        {/* README header bar */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#ff2d95]/15 bg-[#16162a]">
          <FileText className="w-4 h-4 text-[#8888aa]" />
          <span className="text-sm font-medium text-[#e0e0ff]">README.md</span>
        </div>

        {/* Markdown content */}
        <div className="px-6 py-5 readme-content">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema]]}
            components={{
              h1: ({ children }) => (
                <h1 className="text-2xl font-bold text-[#e0e0ff] mb-4 mt-6 first:mt-0 pb-2 border-b border-[#ff2d95]/15" style={{ textShadow: "0 0 12px rgba(0, 240, 255, 0.2)" }}>
                  {children}
                </h1>
              ),
              h2: ({ children }) => (
                <h2 className="text-xl font-bold text-[#e0e0ff] mb-3 mt-6 pb-2 border-b border-[#ff2d95]/10" style={{ textShadow: "0 0 10px rgba(0, 240, 255, 0.15)" }}>
                  {children}
                </h2>
              ),
              h3: ({ children }) => (
                <h3 className="text-lg font-semibold text-[#e0e0ff] mb-2 mt-5">
                  {children}
                </h3>
              ),
              h4: ({ children }) => (
                <h4 className="text-base font-semibold text-[#e0e0ff] mb-2 mt-4">
                  {children}
                </h4>
              ),
              h5: ({ children }) => (
                <h5 className="text-sm font-semibold text-[#e0e0ff] mb-1 mt-3">
                  {children}
                </h5>
              ),
              h6: ({ children }) => (
                <h6 className="text-sm font-medium text-[#8888aa] mb-1 mt-3">
                  {children}
                </h6>
              ),
              p: ({ children }) => (
                <p className="text-sm text-[#e0e0ff]/85 leading-relaxed mb-4">
                  {children}
                </p>
              ),
              a: ({ href, children }) => {
                // Convert relative links to GitHub URLs
                let resolvedHref = href || "#";
                if (resolvedHref && !resolvedHref.startsWith("http") && !resolvedHref.startsWith("#") && !resolvedHref.startsWith("mailto:")) {
                  resolvedHref = `https://github.com/${owner}/${name}/blob/HEAD/${resolvedHref.replace(/^\.?\//, "")}`;
                }
                return (
                  <a
                    href={resolvedHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#00f0ff] hover:text-[#00f0ff]/80 underline underline-offset-2 transition-colors"
                  >
                    {children}
                  </a>
                );
              },
              img: ({ src, alt }) => {
                let resolvedSrc = (typeof src === "string" ? src : "") || "";
                if (resolvedSrc && !resolvedSrc.startsWith("http")) {
                  resolvedSrc = `https://raw.githubusercontent.com/${owner}/${name}/HEAD/${resolvedSrc.replace(/^\.?\//, "")}`;
                }
                return (
                  <img
                    src={resolvedSrc}
                    alt={alt || ""}
                    className="max-w-full rounded-lg border border-[#ff2d95]/15 my-3"
                    loading="lazy"
                  />
                );
              },
              code: ({ className, children, ...props }) => {
                const isInline = !className;
                if (isInline) {
                  return (
                    <code className="px-1.5 py-0.5 bg-[#0a0a14] border border-[#ff2d95]/15 rounded text-xs font-mono text-[#ff2d95]">
                      {children}
                    </code>
                  );
                }
                return (
                  <code className={`${className || ""} text-xs`} {...props}>
                    {children}
                  </code>
                );
              },
              pre: ({ children }) => (
                <pre className="bg-[#0a0a14] border border-[#ff2d95]/15 rounded-lg p-4 mb-4 overflow-x-auto text-sm font-mono text-[#e0e0ff]/90">
                  {children}
                </pre>
              ),
              blockquote: ({ children }) => (
                <blockquote className="border-l-3 border-[#00f0ff]/40 pl-4 my-4 text-[#8888aa] italic">
                  {children}
                </blockquote>
              ),
              ul: ({ children }) => (
                <ul className="list-disc list-inside mb-4 text-sm text-[#e0e0ff]/85 space-y-1.5 ml-2">
                  {children}
                </ul>
              ),
              ol: ({ children }) => (
                <ol className="list-decimal list-inside mb-4 text-sm text-[#e0e0ff]/85 space-y-1.5 ml-2">
                  {children}
                </ol>
              ),
              li: ({ children }) => (
                <li className="leading-relaxed">{children}</li>
              ),
              table: ({ children }) => (
                <div className="overflow-x-auto mb-4">
                  <table className="w-full text-sm border-collapse">
                    {children}
                  </table>
                </div>
              ),
              thead: ({ children }) => (
                <thead className="bg-[#0a0a14]">{children}</thead>
              ),
              th: ({ children }) => (
                <th className="border border-[#ff2d95]/15 px-3 py-2 text-left text-xs uppercase tracking-wider text-[#8888aa] font-semibold">
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td className="border border-[#ff2d95]/15 px-3 py-2 text-[#e0e0ff]/85">
                  {children}
                </td>
              ),
              hr: () => (
                <hr className="border-0 h-px bg-gradient-to-r from-transparent via-[#ff2d95]/30 to-transparent my-6" />
              ),
              input: ({ type, checked, ...props }) => {
                if (type === "checkbox") {
                  return (
                    <input
                      type="checkbox"
                      checked={checked}
                      readOnly
                      className="mr-2 accent-[#00f0ff]"
                      {...props}
                    />
                  );
                }
                return <input type={type} {...props} />;
              },
            }}
          >
            {content}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  );
}
