"use client";

import { useState } from "react";
import { money } from "@/lib/format";
import { Field } from "./ui";

let nextKey = 1;
const toNum = (v: string) => Math.round(Number(v.replace(/[,₦\s]/g, "")) || 0);

/**
 * One or more outfits for a new order. Every row sends the same field names, so the server
 * reads them in order with getAll() and books one order per outfit.
 */
export function OutfitRows() {
  const [rows, setRows] = useState([{ key: 0, price: "" }]);
  const many = rows.length > 1;
  const total = rows.reduce((s, r) => s + toNum(r.price), 0);

  return (
    <div className="sm:col-span-2 space-y-3">
      <datalist id="fabric-sources">
        <option value="Customer brought fabric" />
        <option value="I bought the fabric" />
      </datalist>
      {rows.map((r, i) => (
        <div key={r.key} className={many ? "rounded-lg border border-line p-3 sm:p-4" : ""}>
          {many && (
            <div className="flex justify-between items-center mb-3">
              <span className="text-sm font-medium">Outfit {i + 1}</span>
              <button type="button" className="text-xs text-muted hover:text-red-700" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                Remove
              </button>
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Outfit / style *" className="sm:col-span-2">
              <input name="title" className="input" required placeholder="e.g. Agbada, Kaftan, Senator, 2-piece suit" autoFocus={i > 0} />
            </Field>
            <Field label="Description / style details" className="sm:col-span-2">
              <textarea name="description" rows={many ? 2 : 3} className="input" />
            </Field>
            <Field label="Fabric">
              <input name="fabricSource" className="input" list="fabric-sources" placeholder="Customer's fabric / Bought by me" />
            </Field>
            <div className="grid grid-cols-[5rem_1fr] gap-3">
              <Field label="Qty">
                <input name="quantity" type="number" min={1} className="input" defaultValue={1} />
              </Field>
              <Field label="Price (₦)">
                <input
                  name="price"
                  inputMode="numeric"
                  className="input"
                  placeholder="0"
                  value={r.price}
                  onChange={(e) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, price: e.target.value } : x)))}
                />
              </Field>
            </div>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap justify-between items-center gap-2">
        <button type="button" className="btn btn-sm" onClick={() => setRows((rs) => [...rs, { key: nextKey++, price: "" }])}>
          + Add another outfit
        </button>
        {many && (
          <span className="text-sm text-muted">
            {rows.length} outfits · total <span className="text-ink font-medium tabular-nums">{money(total)}</span>
          </span>
        )}
      </div>
    </div>
  );
}
