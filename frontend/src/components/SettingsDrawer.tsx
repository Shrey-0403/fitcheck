"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { SettingsPanel } from "./SettingsPanel";
import { StatusIndicator } from "./StatusIndicator";

export function SettingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="fadein absolute inset-0 bg-ink/30 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="slideleft absolute right-0 inset-y-0 w-full max-w-md bg-paper shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-6 pt-6 pb-4">
          <div>
            <h2 className="font-display text-3xl leading-none">Settings</h2>
            <p className="text-sm text-black/50 mt-1.5">Your goals and how picky FitCheck should be.</p>
          </div>
          <button
            onClick={onClose}
            className="grid place-items-center size-10 rounded-full bg-white/70 border border-black/5 hover:bg-white"
            aria-label="Close settings"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-6">
          <SettingsPanel inDrawer />
          <div className="mt-6 flex justify-center">
            <StatusIndicator />
          </div>
        </div>
      </aside>
    </div>
  );
}
