"use client";

import * as React from "react";
import { CheckCircle2, Download, Loader2, RotateCcw, Save, Settings } from "lucide-react";
import type { SocietySettingsDTO } from "@/lib/types";
import { downloadFullJsonBackup } from "@/lib/csv-export";
import { useBillingStore } from "./billing-store-provider";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";

interface SettingsClientProps {
  initialSettings: SocietySettingsDTO;
}

export function SettingsClient({ initialSettings }: SettingsClientProps) {
  const {
    db,
    updateSettings,
    clearBillingData,
    clearAllData,
    resetToDemoData,
  } = useBillingStore();
  const [form, setForm] = React.useState(initialSettings);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setForm(initialSettings);
  }, [initialSettings]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    updateSettings({
      ...form,
      defaultWaterRate: Number(form.defaultWaterRate),
    });
    setSaving(false);
    setSaved(true);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Society Settings
        </h1>
        <p className="mt-0.5 text-sm text-slate-600">
          Customize Gujarati receipt headers, registration number, default water
          rate, and receipt batch prefix format.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings className="h-4 w-4 text-blue-800" />
            Receipt & Billing Configuration
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Society Name (Gujarati)
              </label>
              <input
                type="text"
                required
                value={form.societyNameGu}
                onChange={(e) =>
                  setForm((f) => ({ ...f, societyNameGu: e.target.value }))
                }
                className="font-gu h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Address (Gujarati)
              </label>
              <input
                type="text"
                required
                value={form.addressGu}
                onChange={(e) =>
                  setForm((f) => ({ ...f, addressGu: e.target.value }))
                }
                className="font-gu h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Registration Number (Gujarati)
              </label>
              <input
                type="text"
                required
                value={form.regNoGu}
                onChange={(e) =>
                  setForm((f) => ({ ...f, regNoGu: e.target.value }))
                }
                className="font-gu h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Signatory Title (Gujarati)
                </label>
                <input
                  type="text"
                  required
                  value={form.signatoryTitleGu}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, signatoryTitleGu: e.target.value }))
                  }
                  className="font-gu h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Default Water Rate (₹ / unit)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  required
                  value={form.defaultWaterRate}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      defaultWaterRate: Number(e.target.value),
                    }))
                  }
                  className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Receipt Number Prefix Format
              </label>
              <input
                type="text"
                required
                value={form.receiptPrefixFormat}
                onChange={(e) =>
                  setForm((f) => ({ ...f, receiptPrefixFormat: e.target.value }))
                }
                className="h-10 w-full rounded-md border border-slate-300 px-3 font-mono text-sm"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Supported tokens: <code className="rounded bg-slate-100 px-1">MM</code>,{" "}
                <code className="rounded bg-slate-100 px-1">YYYY</code>,{" "}
                <code className="rounded bg-slate-100 px-1">YY</code>. Example with{" "}
                <code className="rounded bg-slate-100 px-1">MMYYYY</code>:{" "}
                <code className="rounded bg-slate-100 px-1">122026-A-001</code>.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Receipt Footer Note (Gujarati)
              </label>
              <input
                type="text"
                required
                value={form.footerNoteGu}
                onChange={(e) =>
                  setForm((f) => ({ ...f, footerNoteGu: e.target.value }))
                }
                className="font-gu h-10 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>

            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            {saved && (
              <div className="flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Settings saved successfully.
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Save Society Settings
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Browser Data Backup & Clear Data
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-slate-600">
          <p>
            This app runs with <strong>no database</strong> — everything is saved locally inside your browser. Download a backup JSON file before clearing data or moving to another computer.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => downloadFullJsonBackup(db)}
            >
              <Download className="h-3.5 w-3.5" />
              Download Full Backup (.json)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (
                  window.confirm(
                    "Clear all billing cycles, meter readings, payments, and receipts? Your 73 society units will be kept."
                  )
                ) {
                  clearBillingData();
                }
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Billing Data (Keep Units)
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                if (
                  window.confirm(
                    "Clear ALL data including all units, meters, cycles, bills, and receipts?"
                  )
                ) {
                  clearAllData();
                }
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Everything
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (
                  window.confirm(
                    "Load clean Nishan Status unit directory (73 flats & shops, zero bills/readings)?"
                  )
                ) {
                  resetToDemoData();
                }
              }}
            >
              Restore 73 Units (No Bills)
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
