// The file view on a page of its own, so that e2e/shell can open it without GitHub.
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { BlobContent } from "@/components/viewer/blob-content";
import "../styles";

const CONTENT = 'export const answer: number = "forty-two";\n';

const router = createRouter({
  routeTree: createRootRoute(),
  defaultNotFoundComponent: () => (
    <BlobContent
      owner="octo"
      repo="busy"
      branch="main"
      filePath="src/answer.ts"
      fileName="answer.ts"
      content={CONTENT}
      sha="abc123"
      highlightedHtml={`<pre><code><span class="line">${CONTENT}</span></code></pre>`}
      lineCount={1}
      size={CONTENT.length}
      language="typescript"
      downloadUrl={null}
      htmlUrl={null}
    />
  ),
});

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <RouterProvider router={router as never} />
  </QueryClientProvider>,
);
