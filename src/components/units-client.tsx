"use client";

import * as React from "react";
import type { BlockType, UnitItemDTO } from "@/lib/types";
import { useBillingStore } from "./billing-store-provider";
import {
  Edit3,
  Gauge,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { BLOCK_META, BLOCK_ORDER } from "@/lib/constants";
import { formatINR } from "@/lib/format";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { Modal } from "./ui/dialog";

interface UnitsClientProps {
  initialUnits: UnitItemDTO[];
}

export function UnitsClient({ initialUnits }: UnitsClientProps) {
  const { createUnit, updateUnit } = useBillingStore();
  const [units, setUnits] = React.useState<UnitItemDTO[]>(initialUnits);
  const [selectedBlock, setSelectedBlock] = React.useState<BlockType>("BLOCK_A");
  const [addOpen, setAddOpen] = React.useState(false);
  const [editingUnit, setEditingUnit] = React.useState<UnitItemDTO | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Add unit form state
  const [newSrNo, setNewSrNo] = React.useState(1);
  const [newUnitNo, setNewUnitNo] = React.useState("");
  const [newOwner, setNewOwner] = React.useState("");
  const [newPhone, setNewPhone] = React.useState("");
  const [newMaint, setNewMaint] = React.useState(800);
  const [newMeterCount, setNewMeterCount] = React.useState(1);

  // Edit unit form state
  const [editSrNo, setEditSrNo] = React.useState(1);
  const [editUnitNo, setEditUnitNo] = React.useState("");
  const [editOwner, setEditOwner] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editMaint, setEditMaint] = React.useState(800);
  const [editActive, setEditActive] = React.useState(true);
  const [addMeterLabel, setAddMeterLabel] = React.useState("");

  React.useEffect(() => {
    setUnits(initialUnits);
  }, [initialUnits]);

  const blockUnits = units.filter((u) => u.block === selectedBlock);

  function openAddModal() {
    setError(null);
    const maxSr =
      blockUnits.length > 0
        ? Math.max(...blockUnits.map((u) => u.srNo)) + 1
        : 1;
    setNewSrNo(maxSr);
    setNewUnitNo("");
    setNewOwner("");
    setNewPhone("");
    setNewMaint(selectedBlock === "SHOP_NISHAN" ? 600 : 800);
    setNewMeterCount(selectedBlock === "SHOP_NISHAN" ? 0 : 1);
    setAddOpen(true);
  }

  function openEditModal(u: UnitItemDTO) {
    setError(null);
    setEditingUnit(u);
    setEditSrNo(u.srNo);
    setEditUnitNo(u.unitNumber);
    setEditOwner(u.ownerName);
    setEditPhone(u.phone ?? "");
    setEditMaint(u.defaultMaintenance);
    setEditActive(u.isActive);
    setAddMeterLabel(`Meter ${u.meters.length + 1}`);
  }

  async function handleCreateUnit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = createUnit({
      block: selectedBlock,
      srNo: Number(newSrNo),
      unitNumber: newUnitNo,
      ownerName: newOwner,
      phone: newPhone || null,
      hasWaterMeter: selectedBlock !== "SHOP_NISHAN",
      defaultMaintenance: Number(newMaint),
      meterCount: selectedBlock === "SHOP_NISHAN" ? 0 : Number(newMeterCount),
    });
    setSaving(false);
    if (!res.ok || !res.unit) {
      setError(res.error ?? "Failed to create unit.");
      return;
    }
    setUnits((prev) => [...prev, res.unit!].sort((a, b) => a.srNo - b.srNo));
    setAddOpen(false);
  }

  async function handleUpdateUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUnit) return;
    setError(null);
    setSaving(true);
    const res = updateUnit(editingUnit.id, {
      srNo: Number(editSrNo),
      unitNumber: editUnitNo,
      ownerName: editOwner,
      phone: editPhone || null,
      defaultMaintenance: Number(editMaint),
      isActive: editActive,
    });
    setSaving(false);
    if (!res.ok || !res.unit) {
      setError(res.error ?? "Failed to update unit.");
      return;
    }
    setUnits((prev) => prev.map((u) => (u.id === res.unit!.id ? res.unit! : u)));
    setEditingUnit(null);
  }

  async function handleAddMeter() {
    if (!editingUnit || !addMeterLabel.trim()) return;
    setError(null);
    setSaving(true);
    const res = updateUnit(editingUnit.id, {
      addMeterLabel: addMeterLabel.trim(),
    });
    setSaving(false);
    if (!res.ok || !res.unit) {
      setError(res.error ?? "Failed to add meter.");
    } else {
      setEditingUnit(res.unit);
      setUnits((prev) =>
        prev.map((u) => (u.id === res.unit!.id ? res.unit! : u))
      );
      setAddMeterLabel(`Meter ${res.unit.meters.length + 1}`);
    }
  }

  async function handleRemoveMeter(meterId: string) {
    if (!editingUnit) return;
    setError(null);
    setSaving(true);
    const res = updateUnit(editingUnit.id, { removeMeterId: meterId });
    setSaving(false);
    if (!res.ok || !res.unit) {
      setError(res.error ?? "Failed to remove meter.");
    } else {
      setEditingUnit(res.unit);
      setUnits((prev) =>
        prev.map((u) => (u.id === res.unit!.id ? res.unit! : u))
      );
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Units, Owners & Water Meters
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Manage flats and shops, fix Gujarati name spellings, store WhatsApp
            phone numbers, and configure single or dual water meters.
          </p>
        </div>

        <Button onClick={openAddModal}>
          <Plus className="h-4 w-4" />
          Add Unit to {BLOCK_META[selectedBlock].labelEn}
        </Button>
      </div>

      {/* Block Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-1.5">
        {BLOCK_ORDER.map((b) => {
          const count = units.filter((u) => u.block === b).length;
          return (
            <button
              key={b}
              type="button"
              onClick={() => setSelectedBlock(b)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                selectedBlock === b
                  ? "bg-blue-900 text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              {BLOCK_META[b].labelEn} ({count})
            </button>
          );
        })}
      </div>

      {/* Units Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                <tr>
                  <th className="w-12 px-3 py-2.5 text-center">Sr</th>
                  <th className="px-3 py-2.5">Unit / Shop No</th>
                  <th className="px-3 py-2.5">Owner Name</th>
                  <th className="px-3 py-2.5">Phone (WhatsApp)</th>
                  <th className="px-3 py-2.5 text-right">Default Maint.</th>
                  <th className="px-3 py-2.5 text-center">Water Meters</th>
                  <th className="px-3 py-2.5 text-center">Status</th>
                  <th className="px-3 py-2.5 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {blockUnits.map((u) => (
                  <tr
                    key={u.id}
                    className={`hover:bg-slate-50 ${!u.isActive ? "opacity-60" : ""}`}
                  >
                    <td className="px-3 py-2.5 text-center font-medium text-slate-600">
                      {u.srNo}
                    </td>
                    <td className="px-3 py-2.5 font-bold text-slate-900">
                      {u.unitNumber}
                    </td>
                    <td className="font-gu px-3 py-2.5 text-[13px] text-slate-900">
                      {u.ownerName}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {u.phone || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatINR(u.defaultMaintenance)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {u.hasWaterMeter ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                          <Gauge className="h-3 w-3" />
                          {u.meters.length}
                        </span>
                      ) : (
                        <span className="text-slate-400">None</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <Badge
                        className={
                          u.isActive
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-slate-300 bg-slate-100 text-slate-600"
                        }
                      >
                        {u.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(u)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Add Unit Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={`Add New Unit — ${BLOCK_META[selectedBlock].labelEn}`}
        description="Adds the unit to the master directory and creates a draft bill in open billing cycles."
      >
        <form onSubmit={handleCreateUnit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Sr No.
              </label>
              <input
                type="number"
                min={1}
                required
                value={newSrNo}
                onChange={(e) => setNewSrNo(Number(e.target.value))}
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Unit / Shop Number
              </label>
              <input
                type="text"
                required
                placeholder={selectedBlock === "SHOP_NISHAN" ? "GF 12" : "101"}
                value={newUnitNo}
                onChange={(e) => setNewUnitNo(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Owner Name (Gujarati or English)
            </label>
            <input
              type="text"
              required
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="font-gu h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Phone (Optional)
              </label>
              <input
                type="text"
                placeholder="98XXXXXXXX"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Default Maintenance (₹)
              </label>
              <input
                type="number"
                min={0}
                required
                value={newMaint}
                onChange={(e) => setNewMaint(Number(e.target.value))}
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          {selectedBlock !== "SHOP_NISHAN" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Number of Water Meters
              </label>
              <select
                value={newMeterCount}
                onChange={(e) => setNewMeterCount(Number(e.target.value))}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
              >
                <option value={1}>1 Meter (Standard)</option>
                <option value={2}>2 Meters (Dual-meter flat)</option>
                <option value={3}>3 Meters</option>
              </select>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Add Unit"
              )}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Unit Modal */}
      <Modal
        open={Boolean(editingUnit)}
        onClose={() => setEditingUnit(null)}
        title={
          editingUnit
            ? `Edit ${BLOCK_META[editingUnit.block].labelEn} — ${editingUnit.unitNumber}`
            : ""
        }
      >
        {editingUnit && (
          <form onSubmit={handleUpdateUnit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Sr No.
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={editSrNo}
                  onChange={(e) => setEditSrNo(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Unit Number
                </label>
                <input
                  type="text"
                  required
                  value={editUnitNo}
                  onChange={(e) => setEditUnitNo(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Owner Name
              </label>
              <input
                type="text"
                required
                value={editOwner}
                onChange={(e) => setEditOwner(e.target.value)}
                className="font-gu h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Phone (WhatsApp)
                </label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Default Maintenance (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editMaint}
                  onChange={(e) => setEditMaint(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
              />
              Active (include in future billing cycles)
            </label>

            {editingUnit.hasWaterMeter && (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-800">
                  Water Meters ({editingUnit.meters.length})
                </p>
                <ul className="space-y-1">
                  {editingUnit.meters.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 text-xs border border-slate-200"
                    >
                      <span className="font-medium">{m.meterLabel}</span>
                      {editingUnit.meters.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMeter(m.id)}
                          className="text-red-600 hover:text-red-800"
                          title="Remove meter"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Meter label (e.g., Meter 2)"
                    value={addMeterLabel}
                    onChange={(e) => setAddMeterLabel(e.target.value)}
                    className="h-8 flex-1 rounded border border-slate-300 bg-white px-2 text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddMeter}
                    disabled={saving}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Meter
                  </Button>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingUnit(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
