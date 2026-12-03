"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * This viewer's own LinkedIn marks, kept in this browser only (localStorage, keyed by member id),
 * never sent anywhere:
 *   done   the people they marked "done" on the list (25.11);
 *   later  the new people they answered "not now" for on the marker (03.12): the card and the
 *          menu count stay hidden until someone else is new.
 * Every component on the page reads the same keys and hears each other's changes.
 */
type Kind = "done" | "later";
const EVENT = "tau-linkedin-marks";
const keyFor = (kind: Kind, viewerId: string) => `tau-linkedin-${kind}:${viewerId}`;

function read(key: string): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === "string") : [];
  } catch {
    // No storage (private window, blocked): everything still works, marks just aren't kept.
    return [];
  }
}

function useMarkList(kind: Kind, viewerId: string | null) {
  const key = viewerId ? keyFor(kind, viewerId) : null;
  const [state, setState] = useState<{ list: string[]; ready: boolean }>({ list: [], ready: false });
  const { list, ready } = state;

  useEffect(() => {
    if (!key) return;
    const load = () => setState({ list: read(key), ready: true });
    // Loading saved marks after hydration (localStorage isn't readable on the server).
    load();
    const onChange = (e: Event) => {
      if (e instanceof StorageEvent ? e.key === key : (e as CustomEvent<string>).detail === key) load();
    };
    window.addEventListener("storage", onChange);
    window.addEventListener(EVENT, onChange);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener(EVENT, onChange);
    };
  }, [key]);

  const save = useCallback(
    (next: string[]) => {
      if (!key) return;
      setState({ list: next, ready: true });
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {}
      window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
    },
    [key],
  );
  return { list, ready, save };
}

export function useLinkedinMarks(viewerId: string | null) {
  const done = useMarkList("done", viewerId);
  const later = useMarkList("later", viewerId);
  return {
    ready: done.ready && later.ready,
    done: done.list,
    later: later.list,
    toggleDone: (id: string) => done.save(done.list.includes(id) ? done.list.filter((x) => x !== id) : [...done.list, id]),
    /** "Not now" for these people; the rest of the list (old answers included) is kept. */
    notNow: (ids: string[]) => later.save([...new Set([...later.list, ...ids])]),
  };
}

/** The new people this viewer still has to deal with: not marked done, not put off with "not now". */
export const stillNew = (ids: readonly string[], m: { done: string[]; later: string[] }) => ids.filter((id) => !m.done.includes(id) && !m.later.includes(id));
