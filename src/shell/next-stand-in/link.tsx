// TEMPORARY, removed in #44. Stands in for "next/link" (see vite-plugin.ts).
import type { ComponentProps, MouseEvent } from "react";
import { useRouter } from "./navigation";

interface LinkProps extends Omit<ComponentProps<"a">, "href"> {
  href: string;
}

/** A plain link to a page of this app that does not reload the document. */
export default function Link({ href, onClick, children, ...props }: LinkProps) {
  const router = useRouter();

  function follow(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    const opensElsewhere =
      event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    const { target } = event.currentTarget;
    if (event.defaultPrevented || opensElsewhere || (target && target !== "_self")) return;
    if (!href.startsWith("/") || href.startsWith("//")) return;
    event.preventDefault();
    router.push(href);
  }

  return (
    <a {...props} href={href} onClick={follow}>
      {children}
    </a>
  );
}
