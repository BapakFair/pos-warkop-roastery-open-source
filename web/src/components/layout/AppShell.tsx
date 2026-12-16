"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAreaStore } from "@/store/useAreaStore";
import { useQuickModalStore } from "@/store/useQuickModalStore";
import { signOutAction } from "@/app/login/actions";
import type { Profile } from "@/types/database";
import {
  Coffee,
  Flame,
  LayoutDashboard,
  ShoppingCart,
  Package,
  FileBarChart2,
  Wallet,
  LogOut,
  Lock,
  ShieldCheck,
  User as UserIcon,
  PlusCircle,
  PackagePlus,
  ShieldAlert,
  BookOpen,
} from "lucide-react";

interface AppShellProps {
  profile: Profile;
  children: React.ReactNode;
}

export function AppShell({ profile, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { activeArea, setActiveArea, syncAssignedArea } = useAreaStore();
  const { openQuickModal } = useQuickModalStore();

  useEffect(() => {
    syncAssignedArea(
      profile.role === "admin" ? "all" : profile.assigned_area
    );
  }, [profile.role, profile.assigned_area, syncAssignedArea]);

  const isAdmin = profile.role === "admin";
  const canSwitchToBar = true;
  const canSwitchToRoastery = true;

  const handleNavbarQuickModal = (type: "add-menu" | "add-stock") => {
    if (!isAdmin) return;
    openQuickModal(type);
    if (!pathname.startsWith("/pos") && !pathname.startsWith("/inventory")) {
      router.push("/inventory");
    }
  };

  const navItems = [
    ...(profile.role === "admin"
      ? [
          {
            href: "/dashboard",
            label: "Dashboard",
            mobileLabel: "Dashboard",
            icon: LayoutDashboard,
          },
        ]
      : []),
    {
      href: "/pos",
      label: "Kasir POS",
      mobileLabel: "Kasir POS",
      icon: ShoppingCart,
    },
    {
      href: "/inventory",
      label: "Katalog & Stok",
      mobileLabel: "Stok",
      icon: Package,
    },
    ...(profile.role === "admin"
      ? [
          {
            href: "/expenses",
            label: "Pengeluaran",
            mobileLabel: "Pengeluaran",
            icon: Wallet,
          },
          {
            href: "/reports",
            label: "Laporan & Laba",
            mobileLabel: "Laporan",
            icon: FileBarChart2,
          },
        ]
      : []),
    {
      href: "/activity-logs",
      label: "Log Aktivitas",
      mobileLabel: "Audit Log",
      icon: ShieldAlert,
    },
    {
      href: "/pricelist",
      label: "Pricelist Menu",
      mobileLabel: "Pricelist",
      icon: BookOpen,
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#fdfbf7] text-[#1a100c]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#3a2318] bg-[#1a100c] text-[#fdfbf7] shadow-md print:hidden">
        <div className="mx-auto max-w-[1600px] px-3 py-2 sm:px-5 sm:py-2.5">
          {/* Primary Row: Brand, Desktop Area Switcher, Desktop Nav, User Profile */}
          <div className="flex items-center justify-between gap-2">
            {/* Brand + Active Area Pill */}
            <Link href="/pos" className="flex min-w-0 items-center gap-2.5">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-inner transition-colors sm:h-10 sm:w-10 ${
                  activeArea === "bar"
                    ? "bg-gradient-to-br from-amber-500 to-amber-700"
                    : "bg-gradient-to-br from-orange-600 to-red-800"
                }`}
              >
                {activeArea === "bar" ? (
                  <Coffee className="h-4 w-4 text-white sm:h-5 sm:w-5" />
                ) : (
                  <Flame className="h-4 w-4 text-white sm:h-5 sm:w-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <span className="truncate text-sm font-extrabold tracking-wider uppercase sm:text-base">
                    KOPI RAHAYU
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider uppercase sm:px-2 sm:text-[10px] ${
                      activeArea === "bar"
                        ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40"
                        : "bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/40"
                    }`}
                  >
                    {activeArea === "bar" ? "BAR" : "ROASTERY"}
                  </span>
                </div>
                <p className="hidden truncate text-[11px] text-[#e2d1b5]/80 xl:block">
                  {activeArea === "bar"
                    ? "Operasional Minuman, Snack, & Pemotongan Resep BOM"
                    : "Operasional Biji Kopi, Bubuk, Jasa Roasting, & Grosir"}
                </p>
              </div>
            </Link>

            {/* Desktop/Tablet Area Switcher (Visible sm and up) */}
            <div className="hidden items-center rounded-xl border border-[#523222] bg-[#261710] p-1 sm:flex">
              <button
                type="button"
                disabled={!canSwitchToBar}
                onClick={() => setActiveArea("bar")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeArea === "bar"
                    ? "bg-amber-600 text-white shadow-sm"
                    : canSwitchToBar
                      ? "text-[#e2d1b5] hover:bg-[#3a2318] hover:text-white"
                      : "cursor-not-allowed text-[#6f4530] opacity-50"
                }`}
              >
                <Coffee className="h-3.5 w-3.5" />
                <span>AREA BAR</span>
                {!canSwitchToBar && <Lock className="h-3 w-3" />}
              </button>

              <button
                type="button"
                disabled={!canSwitchToRoastery}
                onClick={() => setActiveArea("roastery")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeArea === "roastery"
                    ? "bg-orange-700 text-white shadow-sm"
                    : canSwitchToRoastery
                      ? "text-[#e2d1b5] hover:bg-[#3a2318] hover:text-white"
                      : "cursor-not-allowed text-[#6f4530] opacity-50"
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>ROASTERY</span>
                {!canSwitchToRoastery && <Lock className="h-3 w-3" />}
              </button>
            </div>

            {/* Desktop Navigation Links & User Profile */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <nav className="hidden items-center gap-1 lg:flex">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition xl:px-3 ${
                        isActive
                          ? "bg-[#fdfbf7] text-[#1a100c] shadow-sm"
                          : "text-[#e2d1b5] hover:bg-[#261710] hover:text-white"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>

              {/* Quick Shortcut Buttons on Desktop (Admin Only) */}
              {isAdmin && (
                <div className="hidden items-center gap-1.5 2xl:flex">
                  <button
                    type="button"
                    onClick={() => handleNavbarQuickModal("add-menu")}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-2xs transition hover:bg-amber-500"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    <span>+ Menu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavbarQuickModal("add-stock")}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-2xs transition hover:bg-emerald-600"
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    <span>+ Stok</span>
                  </button>
                </div>
              )}

              <div className="hidden h-6 w-px bg-[#3a2318] lg:block" />

              {/* Profile Badge & Logout */}
              <div className="flex items-center gap-1.5 sm:gap-2">
                <div className="text-right">
                  <div className="hidden items-center justify-end gap-1 text-xs font-bold text-[#fdfbf7] sm:flex">
                    {profile.role === "admin" ? (
                      <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                    ) : (
                      <UserIcon className="h-3.5 w-3.5 text-[#e2d1b5]" />
                    )}
                    <span className="max-w-[110px] truncate">
                      {profile.full_name}
                    </span>
                  </div>
                  <div className="flex items-center justify-end gap-1 text-[10px] font-bold tracking-wider text-[#e2d1b5]/90 uppercase">
                    <span className="rounded bg-[#3a2318] px-1.5 py-0.5 text-[9px] text-amber-300">
                      {profile.role} &bull; {profile.assigned_area}
                    </span>
                  </div>
                </div>

                <form action={signOutAction}>
                  <button
                    type="submit"
                    title="Keluar Sesi"
                    className="flex items-center gap-1 rounded-xl border border-[#523222] bg-[#261710] px-2.5 py-2 text-xs font-semibold text-[#e2d1b5] transition hover:border-red-500/50 hover:bg-red-950/60 hover:text-red-200"
                  >
                    <LogOut className="h-4 w-4" />
                    <span className="hidden xl:inline">Keluar</span>
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Secondary Row for Smartphone (< sm): Area Switcher + Quick Add Buttons */}
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#3a2318]/80 pt-2 sm:hidden">
            <div className="grid flex-1 grid-cols-2 rounded-xl border border-[#523222] bg-[#261710] p-0.5">
              <button
                type="button"
                disabled={!canSwitchToBar}
                onClick={() => setActiveArea("bar")}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-extrabold transition ${
                  activeArea === "bar"
                    ? "bg-amber-600 text-white shadow-xs"
                    : "text-[#e2d1b5]"
                }`}
              >
                <Coffee className="h-3.5 w-3.5" />
                <span>BAR</span>
              </button>
              <button
                type="button"
                disabled={!canSwitchToRoastery}
                onClick={() => setActiveArea("roastery")}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-extrabold transition ${
                  activeArea === "roastery"
                    ? "bg-orange-700 text-white shadow-xs"
                    : "text-[#e2d1b5]"
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>ROASTERY</span>
              </button>
            </div>

            {isAdmin && (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleNavbarQuickModal("add-menu")}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>+Menu</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavbarQuickModal("add-stock")}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
                >
                  <PackagePlus className="h-3.5 w-3.5" />
                  <span>+Stok</span>
                </button>
              </div>
            )}
          </div>

          {/* Tablet Navigation Strip (Visible sm to lg) */}
          <div className="no-scrollbar mt-2 hidden items-center justify-between gap-2 overflow-x-auto border-t border-[#3a2318]/80 pt-2 sm:flex lg:hidden">
            <nav className="flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                      isActive
                        ? "bg-[#fdfbf7] text-[#1a100c] shadow-sm"
                        : "text-[#e2d1b5] hover:bg-[#261710]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {isAdmin && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleNavbarQuickModal("add-menu")}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>+ Menu</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavbarQuickModal("add-stock")}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
                >
                  <PackagePlus className="h-3.5 w-3.5" />
                  <span>+ Stok</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 pb-28 sm:px-5 sm:pb-8">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar (Only on Smartphone < sm) */}
      <nav className="fixed right-0 bottom-0 left-0 z-40 grid grid-flow-col auto-cols-fr border-t border-[#3a2318] bg-[#1a100c] px-1 py-1.5 text-[#fdfbf7] shadow-2xl sm:hidden print:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-bold transition ${
                isActive
                  ? "bg-[#261710] text-amber-400"
                  : "text-[#e2d1b5]/75 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="max-w-full truncate whitespace-nowrap">
                {item.mobileLabel}
              </span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
