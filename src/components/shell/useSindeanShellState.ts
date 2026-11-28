"use client";

import { useCallback, useEffect, useState } from "react";
import {
  STORAGE_SIDEBAR_COLLAPSED_KEY,
  STORAGE_UI_THEME_KEY,
  useOptionalPlatform,
} from "@/context/PlatformContext";

/**
 * Unified dark/light theme hook synced across all SINDEAN ERP/MES screens.
 * - Uses global PlatformContext when mounted in the live Next.js app.
 * - Falls back cleanly to local state + localStorage when rendered standalone in unit tests.
 * - Deterministic on SSR initial render (never reads localStorage during render).
 */
export function useSyncedDarkMode(initialDark = false): {
  darkMode: boolean;
  setDarkMode: (next: boolean | ((prev: boolean) => boolean)) => void;
  toggleDarkMode: () => void;
} {
  const platform = useOptionalPlatform();
  const [localDark, setLocalDark] = useState<boolean>(initialDark);

  // Sync standalone fallback with localStorage after hydration
  useEffect(() => {
    if (platform) return;
    try {
      const saved = window.localStorage.getItem(STORAGE_UI_THEME_KEY);
      if (saved === "dark") setLocalDark(true);
      else if (saved === "light") setLocalDark(false);
    } catch {
      // Ignore storage errors
    }
  }, [platform]);

  const darkMode = platform ? platform.uiTheme === "dark" : localDark;

  const setDarkMode = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      if (platform) {
        const current = platform.uiTheme === "dark";
        const resolved = typeof next === "function" ? next(current) : next;
        platform.setUiTheme(resolved ? "dark" : "light");
        return;
      }
      setLocalDark((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        try {
          window.localStorage.setItem(
            STORAGE_UI_THEME_KEY,
            resolved ? "dark" : "light"
          );
        } catch {
          // Ignore quota errors
        }
        return resolved;
      });
    },
    [platform]
  );

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, [setDarkMode]);

  return { darkMode, setDarkMode, toggleDarkMode };
}

/**
 * Unified sidebar collapsed state synced across all SINDEAN ERP/MES screens.
 */
export function useSyncedSidebarCollapsed(): {
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (next: boolean | ((prev: boolean) => boolean)) => void;
  toggleSidebarCollapsed: () => void;
} {
  const platform = useOptionalPlatform();
  const [localCollapsed, setLocalCollapsed] = useState<boolean>(false);

  useEffect(() => {
    if (platform) return;
    try {
      const saved = window.localStorage.getItem(STORAGE_SIDEBAR_COLLAPSED_KEY);
      if (saved === "1") setLocalCollapsed(true);
      else if (saved === "0") setLocalCollapsed(false);
    } catch {
      // Ignore storage errors
    }
  }, [platform]);

  const sidebarCollapsed = platform ? platform.sidebarCollapsed : localCollapsed;

  const setSidebarCollapsed = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      if (platform) {
        const resolved =
          typeof next === "function" ? next(platform.sidebarCollapsed) : next;
        platform.setSidebarCollapsed(resolved);
        return;
      }
      setLocalCollapsed((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        try {
          window.localStorage.setItem(
            STORAGE_SIDEBAR_COLLAPSED_KEY,
            resolved ? "1" : "0"
          );
        } catch {
          // Ignore quota errors
        }
        return resolved;
      });
    },
    [platform]
  );

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => !prev);
  }, [setSidebarCollapsed]);

  return { sidebarCollapsed, setSidebarCollapsed, toggleSidebarCollapsed };
}
