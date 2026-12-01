"use client";

import { useSyncExternalStore } from "react";

/** True while a CSS media query matches, e.g. useMedia("(min-width: 1280px)"). */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}
