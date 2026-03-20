"use client";

interface CodeViewProps {
  html: string;
  lineCount: number;
}

export function CodeView({ html, lineCount }: CodeViewProps) {
  return (
    <div className="border border-[var(--border-color)] rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <div
          className="font-mono text-sm leading-6 p-4 [&_pre]:!bg-transparent [&_pre]:!m-0 [&_pre]:!p-0 [&_code]:!bg-transparent"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </div>
  );
}
