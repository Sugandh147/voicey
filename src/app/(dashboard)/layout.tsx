"use client";

import React, { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton, useUser, useClerk } from "@clerk/nextjs";
import { trpc } from "@/lib/trpc";
import { useTheme } from "next-themes";
import {
  LayoutDashboard,
  Mic2,
  AudioLines,
  Menu,
  X,
  Zap,
  Loader2,
  LogOut,
  Languages,
  Sun,
  Moon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import ProUpgradeModal from "@/components/ProUpgradeModal";

const emptySubscribe = () => () => {};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isLoaded, isSignedIn } = useUser();
  const { openUserProfile, signOut } = useClerk();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const { data: planData, isLoading: planLoading } = trpc.billing.getUserPlan.useQuery(undefined, {
    enabled: isSignedIn,
  });

  const checkoutMutation = trpc.billing.createCheckoutSession.useMutation({
    onSuccess: (data) => {
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      }
    },
    onError: (error) => {
      toast.error(error.message || "Failed to initiate upgrade process");
    },
  });

  const handleRealCheckout = () => {
    const successUrl = `${window.location.origin}/`;
    checkoutMutation.mutate({ successUrl });
  };

  const navItems = [
    { name: "Dashboard", href: "/", icon: LayoutDashboard },
    { name: "Text to Speech", href: "/text-to-speech", icon: AudioLines },
    { name: "Voice Library", href: "/voices", icon: Mic2 },
    { name: "Speech Translator", href: "/speech-translation", icon: Languages },
  ];

  if (!isLoaded) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#040407]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-violet-500" />
          <span className="text-xs font-mono tracking-widest uppercase text-zinc-500">
            Initializing Studio
          </span>
        </div>
      </div>
    );
  }

  const themeToggle = mounted ? (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] h-9 w-9 rounded-lg active:scale-95 transition-all"
      title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
    >
      {theme === "dark" ? (
        <Sun className="h-4 w-4 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4 text-indigo-500" />
      )}
    </Button>
  ) : (
    <div className="h-9 w-9 rounded-lg bg-zinc-100 dark:bg-white/5 animate-pulse" />
  );

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-5 bg-white/95 dark:bg-[#06060b]/90 backdrop-blur-xl border-r border-zinc-200/80 dark:border-white/[0.07] relative overflow-hidden">
      <div className="absolute -top-24 -left-24 h-48 w-48 rounded-full bg-violet-600/10 blur-3xl pointer-events-none" />

      <div className="space-y-6 relative z-10">
        <Link href="/" className="flex items-center gap-3 px-2 group">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 via-fuchsia-600 to-cyan-500 text-white shadow-[0_0_22px_-3px_rgba(139,92,246,0.65)] group-hover:scale-105 transition-transform duration-300">
            <AudioLines className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-black text-xl tracking-tight bg-gradient-to-r from-zinc-900 to-zinc-600 dark:from-white dark:via-zinc-200 dark:to-violet-300 bg-clip-text text-transparent">
                Voicey
              </span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <p className="text-[9px] text-zinc-400 dark:text-zinc-500 font-bold tracking-[0.2em] uppercase">
              Neural Studio
            </p>
          </div>
        </Link>

        {isSignedIn && (
          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.07] shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold uppercase tracking-wider">
                Access Tier
              </span>
              {planLoading ? (
                <Loader2 className="h-3 w-3 animate-spin text-zinc-400" />
              ) : (
                <span
                  className={`text-[10px] font-black px-2.5 py-0.5 rounded-full tracking-wider ${
                    planData?.plan === "PRO"
                      ? "bg-violet-500/15 text-violet-600 dark:text-violet-300 border border-violet-500/30 shadow-[0_0_12px_-3px_rgba(139,92,246,0.6)]"
                      : "bg-zinc-200 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-white/10"
                  }`}
                >
                  {planData?.plan || "FREE"}
                </span>
              )}
            </div>

            {planData?.plan === "FREE" && (
              <Button
                onClick={() => setUpgradeModalOpen(true)}
                disabled={checkoutMutation.isPending}
                className="relative overflow-hidden w-full mt-2 h-9 text-xs gap-1.5 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 hover:from-violet-500 hover:to-cyan-500 text-white border-0 shadow-[0_0_20px_-4px_rgba(139,92,246,0.6)] active:scale-[0.98] transition-all duration-300"
              >
                {checkoutMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <>
                    <Zap className="h-3.5 w-3.5 fill-current" />
                    Upgrade to Pro
                  </>
                )}
              </Button>
            )}
          </div>
        )}

        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-300 ${
                  isActive
                    ? "bg-gradient-to-r from-violet-600/15 via-fuchsia-600/10 to-transparent text-violet-700 dark:text-white border border-violet-500/25 shadow-[0_0_20px_-8px_rgba(139,92,246,0.5)]"
                    : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100/70 dark:hover:bg-white/[0.04] border border-transparent"
                } hover:translate-x-0.5`}
              >
                {isActive && (
                  <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-gradient-to-b from-violet-400 to-cyan-400" />
                )}
                <Icon
                  className={`h-4 w-4 transition-transform duration-300 ${
                    isActive ? "text-violet-500 dark:text-violet-400 scale-110" : "text-zinc-400 dark:text-zinc-500"
                  }`}
                />
                {item.name}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="relative z-10 flex flex-col gap-3 border-t border-zinc-200/80 dark:border-white/[0.07] pt-4 px-1">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <UserButton
              appearance={{
                elements: {
                  userButtonAvatarBox:
                    "h-9 w-9 rounded-xl border border-zinc-200 dark:border-white/10 shadow-xs",
                },
              }}
            />
            <div
              onClick={() => openUserProfile()}
              className="flex flex-col text-left cursor-pointer hover:opacity-80 transition-opacity select-none"
            >
              <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">My Account</span>
              <span className="text-[10px] text-zinc-500 dark:text-zinc-400 font-medium">
                Settings & billing
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {themeToggle}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                signOut({ redirectUrl: "/" });
                toast.success("Signed out successfully");
              }}
              className="text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 h-9 w-9 rounded-lg transition-all"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <ProUpgradeModal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        onRealCheckout={handleRealCheckout}
        isCheckoutPending={checkoutMutation.isPending}
        polarEnabled={planData?.polarEnabled}
      />
      <div className="relative flex min-h-screen bg-zinc-50 dark:bg-[#040407] text-zinc-800 dark:text-zinc-100 overflow-hidden">
        {/* Futuristic ambient background glows + cyber grid in dark mode */}
        <div className="pointer-events-none fixed inset-0 hidden dark:block bg-cyber-grid opacity-60" />
        <div className="pointer-events-none fixed -top-40 left-1/4 h-96 w-96 rounded-full bg-violet-600/15 blur-[120px] hidden dark:block animate-aurora" />
        <div className="pointer-events-none fixed -bottom-40 right-1/5 h-96 w-96 rounded-full bg-cyan-500/10 blur-[130px] hidden dark:block animate-aurora" />

        <aside className="relative z-20 hidden md:block w-64 flex-shrink-0 h-screen">
          {sidebarContent}
        </aside>

        <div className="md:hidden">
          {mobileMenuOpen && (
            <div
              className="fixed inset-0 z-40 bg-black/70 backdrop-blur-xs transition-opacity duration-300"
              onClick={() => setMobileMenuOpen(false)}
            />
          )}
          <div
            className={`fixed top-0 bottom-0 left-0 z-50 w-72 transform transition-transform duration-300 ease-in-out ${
              mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            {sidebarContent}
          </div>
        </div>

        <div className="relative z-10 flex flex-col flex-1 h-screen overflow-hidden">
          <header className="flex md:hidden items-center justify-between px-6 py-4 bg-white dark:bg-[#06060b]/90 backdrop-blur-xl border-b border-zinc-200/80 dark:border-white/[0.07]">
            <Link href="/" className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-violet-600 via-fuchsia-600 to-cyan-500 text-white">
                <AudioLines className="h-4 w-4" />
              </div>
              <span className="font-extrabold text-lg text-zinc-900 dark:text-white tracking-tight">
                Voicey
              </span>
            </Link>
            <div className="flex items-center gap-2">
              {themeToggle}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="p-1 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-white transition-colors focus:outline-none"
              >
                {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-6 md:p-8">
            <div className="max-w-6xl mx-auto space-y-6">{children}</div>
          </main>
        </div>
      </div>
    </>
  );
}
