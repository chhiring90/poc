"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  use,
  useOptimistic,
  useTransition,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

/**
 * Instant feedback for the blog's topic filter and pagination.
 *
 * Both are links to /blogs with new search params. That's the same route, so
 * Next keeps the current list on screen until the server has rendered the new
 * one, and the click otherwise looks ignored. Here the click runs the
 * navigation in a transition: the chosen link turns active straight away
 * (useOptimistic) and the post list dims (isPending) until the new list
 * arrives. Without JavaScript they are plain links.
 */

type PendingTarget = { group: string; href: string };

type BlogNavContextValue = {
  isPending: boolean;
  pendingTarget: PendingTarget | null;
  navigate: (target: PendingTarget) => void;
};

const BlogNavContext = createContext<BlogNavContextValue | null>(null);

function useBlogNav() {
  const context = use(BlogNavContext);
  if (!context) {
    throw new Error("Blog navigation must be used inside <BlogNavProvider>.");
  }
  return context;
}

export function BlogNavProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingTarget, setPendingTarget] =
    useOptimistic<PendingTarget | null>(null);

  const navigate = (target: PendingTarget) => {
    startTransition(() => {
      setPendingTarget(target);
      router.push(target.href);
    });
  };

  return (
    <BlogNavContext value={{ isPending, pendingTarget, navigate }}>
      {children}
    </BlogNavContext>
  );
}

type BlogNavLinkProps = Omit<
  ComponentProps<typeof Link>,
  "href" | "className"
> & {
  href: string;
  /** Links in one group (e.g. "topic") share a single active link. */
  group: string;
  active: boolean;
  className?: string;
  activeClassName?: string;
  inactiveClassName?: string;
  /** False for links like Previous/Next that never show as the current one. */
  showsActive?: boolean;
};

export function BlogNavLink({
  href,
  group,
  active,
  className,
  activeClassName,
  inactiveClassName,
  showsActive = true,
  onClick,
  ...props
}: BlogNavLinkProps) {
  const { pendingTarget, navigate } = useBlogNav();
  const isActive =
    showsActive &&
    (pendingTarget?.group === group ? pendingTarget.href === href : active);

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    // Let the browser handle new-tab clicks and anything already handled.
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    if (isActive) return;
    navigate({ group, href });
  };

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={cn(className, isActive ? activeClassName : inactiveClassName)}
      onClick={handleClick}
      {...props}
    />
  );
}

/** Dims its content while a filter or page change is loading. */
export function BlogPendingRegion({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { isPending } = useBlogNav();
  return (
    <div
      aria-busy={isPending}
      data-pending={isPending || undefined}
      className={cn(
        "transition-opacity duration-200 data-[pending]:pointer-events-none data-[pending]:opacity-45 data-[pending]:delay-150 motion-reduce:transition-none",
        className,
      )}
    >
      {children}
    </div>
  );
}
