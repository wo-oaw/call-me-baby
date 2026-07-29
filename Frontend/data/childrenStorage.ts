import type { MockChild } from "./mockChildren";

const STORAGE_KEY = "callmebaby.children";

export function getStoredChildren(): MockChild[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    window.localStorage.removeItem(STORAGE_KEY);
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return [];
    }

    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? (parsed as MockChild[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredChildren(children: MockChild[]) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.removeItem(STORAGE_KEY);
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(children));
}

