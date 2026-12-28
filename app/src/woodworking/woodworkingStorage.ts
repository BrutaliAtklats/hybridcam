import React, { useEffect, useRef, useState } from "react";

const STORAGE_PREFIX = "hybridcam.ww.";
const RESTORE_EVENT = "hybridcam:woodworking-restore";

const PERSISTED_KEYS = [
  "subTab",
  "plywood.cfg",
  "plywood.viewMode",
  "cutlist.mode",
  "cutlist.cfg",
  "cutlist.items",
  "cutlist.lumberItems",
  "cutlist.lumberWastePct",
  "templates.cfg",
  "inlay.cfg",
  "inlay.previewTab",
  "wizards.cfg",
  "wizards.boardFace",
  "feeds.inp",
] as const;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function readStoredValue<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw);
    if (isPlainObject(fallback) && isPlainObject(parsed)) {
      return { ...fallback, ...parsed } as T;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

function writeStoredValue(key: string, value: unknown): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Quota exceeded or private browsing — fail gracefully without crashing UI
  }
}

/**
 * React state hook backed by debounced, quota-safe `localStorage` persistence (plus instant
 * unmount flush) so switching between Design / Woodworking / Toolpaths tabs or restarting
 * HybridCAM never loses any Woodworking Workbench configuration.
 */
export function usePersistedWoodworkingState<T>(
  key: string,
  initialValue: T | (() => T)
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const defaultRef = useRef<T | null>(null);
  const getDefault = (): T => {
    if (defaultRef.current === null) {
      defaultRef.current =
        typeof initialValue === "function" ? (initialValue as () => T)() : initialValue;
    }
    return defaultRef.current;
  };

  const [state, setState] = useState<T>(() => readStoredValue<T>(key, getDefault()));
  const latestRef = useRef<T>(state);
  latestRef.current = state;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      writeStoredValue(key, latestRef.current);
    }, 220);
    return () => {
      window.clearTimeout(timer);
      writeStoredValue(key, latestRef.current);
    };
  }, [key, state]);

  useEffect(() => {
    const onRestore = () => {
      setState(readStoredValue<T>(key, getDefault()));
    };
    window.addEventListener(RESTORE_EVENT, onRestore);
    return () => window.removeEventListener(RESTORE_EVENT, onRestore);
  }, [key]);

  return [state, setState];
}

/** Collect all persisted Woodworking configurations for `.hcam` v3 project saving. */
export function collectWoodworkingSnapshot(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of PERSISTED_KEYS) {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + key);
      if (raw !== null) {
        out[key] = JSON.parse(raw);
      }
    } catch {
      // ignore malformed key
    }
  }
  return out;
}

/** Restore Woodworking configurations from a loaded `.hcam` v3 project file. */
export function restoreWoodworkingSnapshot(snap: Record<string, unknown> | null | undefined): void {
  if (!snap || !isPlainObject(snap)) return;
  for (const [key, val] of Object.entries(snap)) {
    if (val !== undefined) {
      writeStoredValue(key, val);
    }
  }
  window.dispatchEvent(new CustomEvent(RESTORE_EVENT));
}
