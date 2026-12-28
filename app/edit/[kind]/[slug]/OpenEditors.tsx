"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

// Boxes still open on an edit page. Pressing Submit finishes them as if
// Done had been pressed, so nothing typed is left behind; one that can't be
// finished yet (a date missing, say) shows why and stops the Submit.
type Editor = { dirty: boolean; finish: () => boolean };
type Registry = {
  add: (id: string, get: () => Editor) => () => void;
  mark: (id: string, dirty: boolean) => void;
};

const OpenEditors = createContext<Registry | null>(null);
export const OpenEditorsProvider = OpenEditors.Provider;

// dirty: something has been typed or picked that isn't kept yet
// finish: keep it, or show the problem and return false
export function useOpenEditor(dirty: boolean, finish: () => boolean) {
  const registry = useContext(OpenEditors);
  const id = useId();
  const latest = useRef<Editor>({ dirty, finish });
  useLayoutEffect(() => {
    latest.current = { dirty, finish };
  });
  useEffect(() => registry?.add(id, () => latest.current), [registry, id]);
  useEffect(() => {
    registry?.mark(id, dirty);
    return () => registry?.mark(id, false);
  }, [registry, id, dirty]);
}

export function useOpenEditors() {
  const editors = useRef(new Map<string, () => Editor>());
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  const registry = useMemo<Registry>(
    () => ({
      add: (id, get) => {
        editors.current.set(id, get);
        return () => void editors.current.delete(id);
      },
      mark: (id, on) =>
        setDirty((s) => {
          if (s.has(id) === on) return s;
          const next = new Set(s);
          if (on) next.add(id);
          else next.delete(id);
          return next;
        }),
    }),
    [],
  );

  // One at a time, each seeing what the one before it changed
  function finishAll(): boolean {
    let ok = true;
    for (const id of [...editors.current.keys()]) {
      flushSync(() => {
        const editor = editors.current.get(id)?.();
        if (editor?.dirty && !editor.finish()) ok = false;
      });
    }
    return ok;
  }

  return { registry, unfinished: dirty.size > 0, finishAll };
}
