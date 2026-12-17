"use client";

import { createContext, useContext, useEffect, useRef } from "react";

/**
 * The black "+" in the menu bar does something different on each page
 * (closet: add clothes, should-I-buy: scan & score). Pages register their
 * handler with usePlusAction; AppShell calls whichever is current.
 */
type Setter = (fn: (() => void) | null) => void;
export const PlusActionContext = createContext<Setter>(() => {});

export function usePlusAction(handler: () => void) {
  const set = useContext(PlusActionContext);
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    set(() => ref.current());
    return () => set(null);
  }, [set]);
}
