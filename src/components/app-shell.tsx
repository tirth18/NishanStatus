"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  Printer,
  Settings,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import type { BillingDatabase } from "@/lib/types";
import { cn } from "@/lib/utils";
import { downloadFullJsonBackup } from "@/lib/csv-export";
import { useBillingStore } from "./billing-store-provider";
import { Button } from "./ui/button";

interface AppShellProps {
  children: React.ReactNode;
  activeCycleId?: string | null;
}

export function AppShell({ children, activeCycleId }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { db, importFullBackup, removeBrowserData } = useBillingStore();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [backupStatus, setBackupStatus] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const uploadInputRef = React.useRef<HTMLInputElement | null>(null);

  async function handleSidebarBackupUpload(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBackupStatus(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BillingDatabase;
      const res = importFullBackup(parsed);
      if (!res.ok) {
        setBackupStatus({
          type: "err",
          text: res.error ?? "Invalid backup JSON file.",
        });
        return;
      }
      setBackupStatus({
        type: "ok",
        text: `Restored ${parsed.cycles.length} month(s) & ${parsed.units.length} units.`,
      });
    } catch {
      setBackupStatus({
        type: "err",
        text: "Could not read this JSON file.",
      });
    }
  }

  const cycleSuffix = activeCycleId ? `?cycleId=${activeCycleId}` : "";

  const navItems = [
    {
      label: "Dashboard",
      href: `/${cycleSuffix}`,
      match: (p: string) => p === "/",
      icon: LayoutDashboard,
    },
    {
      label: "Monthly Billing",
      href: activeCycleId
        ? `/billing/${activeCycleId}/BLOCK_A`
        : "/billing",
      match: (p: string) => p.startsWith("/billing"),
      icon: FileSpreadsheet,
    },
    {
      label: "Approvals & Lock",
      href: `/approvals${cycleSuffix}`,
      match: (p: string) => p.startsWith("/approvals"),
      icon: CheckCircle2,
    },
    {
      label: "Invoices & Receipts",
      href: activeCycleId ? `/invoices/${activeCycleId}` : "/invoices",
      match: (p: string) => p.startsWith("/invoices"),
      icon: Printer,
    },
    {
      label: "Units & Meters",
      href: "/units",
      match: (p: string) => p.startsWith("/units"),
      icon: Users,
    },
    {
      label: "Upload PDF / Excel",
      href: `/import${cycleSuffix}`,
      match: (p: string) => p.startsWith("/import"),
      icon: Upload,
    },
    {
      label: "Society Settings",
      href: "/settings",
      match: (p: string) => p.startsWith("/settings"),
      icon: Settings,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile Header */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-blue-800" />
          <span className="font-semibold text-slate-900">Nishan Status</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-md p-1.5 text-slate-700 hover:bg-slate-100"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "no-print fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="border-b border-slate-200 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-900 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">
                Nishan Status
              </p>
              <p className="font-gu truncate text-[11px] text-slate-600">
                નિશાન સ્ટેટસ (રાણીપ) સોસાયટી
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.match(pathname);
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-50 text-blue-900"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-blue-800" : "text-slate-500"
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-slate-200 p-3">
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start text-slate-700"
            onClick={() => downloadFullJsonBackup(db)}
          >
            <Download className="h-3.5 w-3.5" />
            Download Backup (.json)
          </Button>
          <input
            ref={uploadInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleSidebarBackupUpload}
            className="hidden"
          />
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start border-blue-200 bg-blue-50/70 text-blue-900 hover:bg-blue-100"
            onClick={() => uploadInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Backup (.json)
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
            onClick={() => {
              if (
                window.confirm(
                  "Remove all saved JSON data from THIS browser?\n\nYour downloaded .json backup files and other devices will NOT be affected. Click OK to clear this browser now."
                )
              ) {
                removeBrowserData();
                setBackupStatus({
                  type: "ok",
                  text: "Removed all saved data from this browser.",
                });
                router.push("/");
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove Data (This Browser)
          </Button>
          {backupStatus && (
            <p
              className={cn(
                "rounded px-2 py-1 text-[10.5px] font-medium",
                backupStatus.type === "ok"
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-red-50 text-red-700"
              )}
            >
              {backupStatus.text}
            </p>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="lg:pl-64 print:pl-0">
        <div className="mx-auto max-w-[1440px] p-4 md:p-6 print:max-w-none print:p-0">
          {children}
        </div>
      </main>
    </div>
  );
}
