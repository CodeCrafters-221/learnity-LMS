'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

const START_EVENT = 'learnity:nav-start';
const STOP_EVENT = 'learnity:nav-stop';

export function startNavigationProgress() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(START_EVENT));
  }
}

export function stopNavigationProgress() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(STOP_EVENT));
  }
}

function isSameUrl(target: URL, current: Location): boolean {
  return (
    target.origin === current.origin &&
    target.pathname === current.pathname &&
    target.search === current.search
  );
}

/**
 * Global top progress bar that reacts immediately to:
 * - internal <a> / Next.js <Link> clicks
 * - programmatic navigation (router.push / history.pushState)
 * - explicit startNavigationProgress() events
 *
 * Also adds a subtle global `data-navigating="true"` attribute on <html>
 * so users always get immediate feedback across the entire site.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  const activeRef = useRef(false);
  const trickleTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const lastRouteKeyRef = useRef(routeKey);

  const clearTimers = useCallback(() => {
    if (trickleTimerRef.current !== null) {
      window.clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    clearTimers();
    document.documentElement.removeAttribute('data-navigating');
    setProgress(100);
    finishTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 240);
  }, [clearTimers]);

  const start = useCallback(() => {
    clearTimers();
    activeRef.current = true;
    document.documentElement.setAttribute('data-navigating', 'true');
    setVisible(true);
    setProgress(18);

    trickleTimerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 88) return prev;
        if (prev < 40) return prev + 10;
        if (prev < 65) return prev + 5;
        return prev + 2;
      });
    }, 180);

    // Safety guard: never leave the bar stuck indefinitely
    safetyTimerRef.current = window.setTimeout(() => {
      finish();
    }, 12000);
  }, [clearTimers, finish]);

  // Complete progress bar whenever the active route changes
  useEffect(() => {
    if (lastRouteKeyRef.current !== routeKey) {
      lastRouteKeyRef.current = routeKey;
      finish();
    }
  }, [routeKey, finish]);

  // Listen to internal link clicks, custom events, popstate, and pushState
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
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

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) {
        return;
      }

      let parsed: URL;
      try {
        parsed = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (parsed.origin !== window.location.origin) return;
      if (isSameUrl(parsed, window.location)) return;

      start();
    };

    const handleStart = () => start();
    const handleStop = () => finish();

    // Detect programmatic router.push navigations without scheduling updates
    // synchronously inside React's useInsertionEffect (used by Next.js router).
    let pendingPushTimer: number | null = null;
    const originalPushState = window.history.pushState.bind(window.history);
    window.history.pushState = function patchedPushState(...args) {
      const nextUrl = args[2];
      let targetKey: string | null = null;
      if (typeof nextUrl === 'string' || nextUrl instanceof URL) {
        try {
          const parsed = new URL(nextUrl.toString(), window.location.href);
          if (parsed.origin === window.location.origin && !isSameUrl(parsed, window.location)) {
            const normalizedSearch = parsed.searchParams.toString();
            targetKey = `${parsed.pathname}?${normalizedSearch}`;
          }
        } catch {
          // ignore malformed URL
        }
      }
      const result = originalPushState(...args);
      if (targetKey) {
        if (pendingPushTimer !== null) {
          window.clearTimeout(pendingPushTimer);
        }
        const capturedKey = targetKey;
        pendingPushTimer = window.setTimeout(() => {
          pendingPushTimer = null;
          if (lastRouteKeyRef.current !== capturedKey) {
            start();
          }
        }, 0);
      }
      return result;
    };

    document.addEventListener('click', handleClick, true);
    window.addEventListener(START_EVENT, handleStart);
    window.addEventListener(STOP_EVENT, handleStop);
    window.addEventListener('popstate', handleStart);

    return () => {
      if (pendingPushTimer !== null) {
        window.clearTimeout(pendingPushTimer);
      }
      document.removeEventListener('click', handleClick, true);
      window.removeEventListener(START_EVENT, handleStart);
      window.removeEventListener(STOP_EVENT, handleStop);
      window.removeEventListener('popstate', handleStart);
      window.history.pushState = originalPushState;
      clearTimers();
      document.documentElement.removeAttribute('data-navigating');
    };
  }, [start, finish, clearTimers]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 z-[100] h-[3px] pointer-events-none bg-transparent"
    >
      <div
        className="h-full bg-gradient-to-r from-[#FF5218] via-[#FF7A4D] to-[#FCE068] shadow-[0_0_10px_rgba(255,82,24,0.55)] transition-all duration-200 ease-out"
        style={{
          width: `${progress}%`,
          opacity: progress === 100 ? 0 : 1,
        }}
      />
    </div>
  );
}
