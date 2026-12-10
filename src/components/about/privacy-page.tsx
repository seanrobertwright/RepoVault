import ReactMarkdown from "react-markdown";
import { markdownComponents } from "@/components/markdown/markdown-components";
import note from "./privacy-note.md?raw";

export function PrivacyPage() {
  return (
    <article className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-semibold text-foreground tracking-tight mb-4">Privacy note</h1>
      <ReactMarkdown components={markdownComponents}>{note}</ReactMarkdown>
    </article>
  );
}
