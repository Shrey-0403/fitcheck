"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Plus, Settings, Shirt, ShoppingBag } from "lucide-react";
import { ToastProvider } from "./Toast";
import { PlusActionContext } from "./PlusAction";
import { SettingsDrawer } from "./SettingsDrawer";
import { cn } from "@/lib/format";

const WIDE_ROUTES = ["/closet", "/buy"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [plus, setPlusState] = useState<(() => void) | null>(null);
  // functions in state must be wrapped so React doesn't call them as updaters
  const setPlus = useCallback((fn: (() => void) | null) => setPlusState(() => fn), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  // The landing page ("Enter your closet") is full-bleed with no app chrome.
  if (pathname === "/") return <ToastProvider>{children}</ToastProvider>;

  const wide = WIDE_ROUTES.some((r) => pathname.startsWith(r));

  return (
    <ToastProvider>
      <PlusActionContext.Provider value={setPlus}>
        <div className="min-h-dvh flex flex-col">
          <header className="sticky top-0 z-30 bg-paper/80 backdrop-blur-md">
            <div className={cn("mx-auto px-4 sm:px-8 h-16 flex items-center justify-between", wide ? "max-w-6xl" : "max-w-2xl")}>
              <Link href="/" className="font-display text-[26px] leading-none tracking-tight" aria-label="FitCheck home">
                fitcheck
              </Link>
              <button
                onClick={() => setSettingsOpen(true)}
                className="group grid place-items-center size-11 rounded-full bg-white/70 border border-black/5 hover:bg-white transition"
                aria-label="Open settings"
              >
                <Settings className="size-5 transition-transform duration-500 group-hover:rotate-90" />
              </button>
            </div>
          </header>

          <main
            key={pathname}
            className={cn("arrive flex-1 mx-auto w-full px-4 sm:px-8 pt-2 pb-36", wide ? "max-w-6xl" : "max-w-2xl")}
          >
            {children}
          </main>

          <MenuBar
            pathname={pathname}
            onPlus={() => (plus ? plus() : router.push("/add"))}
          />
          <SettingsDrawer open={settingsOpen} onClose={closeSettings} />
        </div>
      </PlusActionContext.Provider>
    </ToastProvider>
  );
}

function MenuBar({ pathname, onPlus }: { pathname: string; onPlus: () => void }) {
  const tab = (href: string, label: string, Icon: typeof Shirt) => {
    const active = pathname.startsWith(href);
    return (
      <Link
        href={href}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "grid place-items-center h-12 w-16 rounded-full transition-colors",
          active ? "bg-oat text-ink" : "text-black/45 hover:text-ink",
        )}
      >
        <Icon className="size-[22px]" strokeWidth={active ? 2.2 : 1.8} />
      </Link>
    );
  };
  return (
    <nav className="fixed bottom-5 inset-x-0 z-40 flex justify-center px-4 pb-safe pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-white/85 backdrop-blur-xl border border-black/5 p-1.5 shadow-[0_12px_40px_-12px_rgba(40,30,20,0.35)]">
        {tab("/closet", "My closet", Shirt)}
        <button
          onClick={onPlus}
          aria-label={pathname.startsWith("/buy") ? "Scan an item for a score" : "Add clothes to your closet"}
          className="grid place-items-center size-14 rounded-full bg-ink text-white shadow-lg shadow-black/20 transition hover:scale-105 active:scale-95"
        >
          <Plus className="size-6" strokeWidth={2.4} />
        </button>
        {tab("/buy", "Should I buy it?", ShoppingBag)}
      </div>
    </nav>
  );
}
