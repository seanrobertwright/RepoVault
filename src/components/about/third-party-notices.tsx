import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Button } from "@/components/ui/button";

/** The file that every build of the UI writes (`src/shell/about-repovault.ts`). */
export const THIRD_PARTY_NOTICES = "/third-party-notices.txt";

async function fetchLines() {
  const response = await fetch(THIRD_PARTY_NOTICES);
  // Without the file, the server answers with the UI's own page.
  if (!response.ok || !response.headers.get("content-type")?.startsWith("text/plain")) {
    throw new Error("The notices could not be loaded");
  }
  return (await response.text()).split(/\r?\n/);
}

export function ThirdPartyNotices() {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["third-party-notices"],
    queryFn: fetchLines,
    retry: false,
    staleTime: Infinity,
  });

  if (data) return <Lines lines={data} />;
  if (isError && !isFetching) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-sm text-destructive">
          The notices could not be loaded. Check that the server is running.
        </p>
        <Button onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  }
  return (
    <p role="status" className="text-sm text-muted-foreground">
      Loading the notices...
    </p>
  );
}

/** Draws only the lines in view, because there are thousands. */
function Lines({ lines }: { lines: string[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: lines.length,
    getScrollElement: () => viewport.current,
    estimateSize: () => 16,
    overscan: 20,
  });

  return (
    <div
      ref={viewport}
      role="region"
      aria-label="Third-party notices"
      // So that the arrow keys can scroll it in every browser.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className="h-96 overflow-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-xs leading-4 text-muted-foreground"
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((line) => (
          <div
            key={line.key}
            ref={virtualizer.measureElement}
            data-index={line.index}
            className="absolute left-0 top-0 min-h-4 w-full whitespace-pre-wrap break-words"
            style={{ transform: `translateY(${line.start}px)` }}
          >
            {lines[line.index]}
          </div>
        ))}
      </div>
    </div>
  );
}
