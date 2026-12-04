"use client";

import { useRef, useState } from "react";
import { toBlob } from "html-to-image";
import type { Business } from "@/lib/settings";
import { money, toInputDate, whatsappLink } from "@/lib/format";
import { InvoiceDocument, type InvoiceAdjustment, type InvoiceLine } from "./InvoiceDocument";

type Extra = { id: number; label: string; value: string; kind: "charge" | "discount"; percent: boolean };

const QUICK: { label: string; kind: Extra["kind"]; percent?: boolean }[] = [
  { label: "Express delivery", kind: "charge" },
  { label: "Delivery", kind: "charge" },
  { label: "Discount", kind: "discount" },
  { label: "Discount", kind: "discount", percent: true },
  { label: "Other charge", kind: "charge" },
];

const toNum = (v: string) => Math.round(Number(v.replace(/[,₦\s%]/g, "")) || 0);
let nextId = 1;

/**
 * The invoice as it will be sent, with everything editable first: items, extra charges
 * (express delivery, delivery…), discounts, due date and note. Changes are for this invoice only.
 */
export function InvoiceEditor({
  business,
  number,
  issued,
  due,
  billTo,
  lines: initialLines,
  paid,
}: {
  business: Business;
  number: string;
  issued: Date;
  due: Date;
  billTo: { name: string; phone?: string | null; email?: string | null; address?: string | null };
  lines: InvoiceLine[];
  paid: number;
}) {
  const [editing, setEditing] = useState(false);
  const [lines, setLines] = useState(() => initialLines.map((l) => ({ ...l, amountText: String(l.amount) })));
  const [extras, setExtras] = useState<Extra[]>([]);
  const [dueText, setDueText] = useState(toInputDate(due));
  const [note, setNote] = useState(business.invoiceNotes);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false); // the picture is on the computer, ready to go in the chat
  // Set when the phone refused to share straight after making the picture: one more tap shares it.
  const [pending, setPending] = useState<File | null>(null);
  const card = useRef<HTMLDivElement>(null);

  const docLines: InvoiceLine[] = lines.filter((l) => l.title.trim()).map((l) => ({ ...l, amount: toNum(l.amountText) }));
  const subtotal = docLines.reduce((s, l) => s + l.amount, 0);
  const adjustments: InvoiceAdjustment[] = extras
    .map((e) => {
      const v = toNum(e.value);
      const amount = e.percent ? Math.round((subtotal * v) / 100) : v;
      const label = e.percent && v ? `${e.label.trim() || "Discount"} (${v}%)` : e.label.trim() || (e.kind === "discount" ? "Discount" : "Charge");
      return { label, amount: e.kind === "discount" ? -amount : amount };
    })
    .filter((a) => a.amount !== 0);
  const dueDate = dueText ? new Date(`${dueText}T12:00:00`) : due;

  const setLine = (i: number, patch: Partial<(typeof lines)[number]>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setExtra = (id: number, patch: Partial<Extra>) => setExtras((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const addExtra = (q: (typeof QUICK)[number]) => setExtras((xs) => [...xs, { id: nextId++, label: q.label, value: "", kind: q.kind, percent: Boolean(q.percent) }]);

  function reset() {
    setLines(initialLines.map((l) => ({ ...l, amountText: String(l.amount) })));
    setExtras([]);
    setDueText(toInputDate(due));
    setNote(business.invoiceNotes);
  }

  async function snapshot() {
    const node = card.current?.querySelector("article");
    if (!node) throw new Error("Invoice not found");
    const blob = await toBlob(node as HTMLElement, { pixelRatio: 2, backgroundColor: "#ffffff" });
    if (!blob) throw new Error("Could not make the picture");
    return new File([blob], `${business.name} ${number}.png`.replace(/[^\w .-]/g, ""), { type: "image/png" });
  }

  async function share(file: File) {
    await navigator.share({ files: [file], title: `Invoice ${number}` });
    setPending(null);
    setMessage(null);
  }

  async function send() {
    setBusy(true);
    setMessage(null);
    setSaved(false);
    setPending(null);
    // Only phones and tablets get the share sheet. Desktop Chrome and Safari can share files too, but the
    // computer's share sheet doesn't list WhatsApp, so a computer saves and copies the picture instead.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const phone = touch && Boolean(navigator.canShare?.({ files: [new File([""], "invoice.png", { type: "image/png" })] }));
    const picture = snapshot();
    // Copying has to start inside the tap, so it is handed the picture while it is still being made.
    const copying = phone || typeof ClipboardItem === "undefined" ? null : navigator.clipboard?.write([new ClipboardItem({ "image/png": picture })]).then(() => true, () => false);
    try {
      const file = await picture;
      if (phone) {
        // Phone: the share sheet, where WhatsApp sends it as a picture.
        try {
          await share(file);
        } catch (e) {
          if ((e as Error).name === "NotAllowedError") setPending(file);
          else if ((e as Error).name !== "AbortError") throw e;
        }
        return;
      }
      // Computer: save the picture, copy it, and open the customer's chat to paste it in.
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const copied = (await copying) ?? false;
      setSaved(true);
      setMessage(
        copied
          ? `The invoice picture is copied and saved to Downloads. Open the chat and paste it in (Ctrl+V or ⌘V).`
          : `The invoice picture is saved to Downloads. Open the chat and attach it.`,
      );
    } catch (e) {
      setMessage(`Couldn't make the invoice picture: ${(e as Error).message}. Try again, or use Print / save PDF.`);
    } finally {
      setBusy(false);
    }
  }

  const changed = extras.length > 0 || note !== business.invoiceNotes || dueText !== toInputDate(due) || lines.some((l, i) => l.title !== initialLines[i]?.title || l.qty !== initialLines[i]?.qty || toNum(l.amountText) !== initialLines[i]?.amount) || lines.length !== initialLines.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-end gap-2 no-print">
        <button type="button" className="btn btn-sm" onClick={() => setEditing((v) => !v)}>
          {editing ? "Done editing" : "Edit invoice"}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => window.print()}>
          Print / save PDF
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={send} disabled={busy}>
          {busy ? "Preparing…" : "Send on WhatsApp"}
        </button>
      </div>

      {pending && (
        <div className="card no-print flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>The invoice picture is ready.</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => share(pending).catch(() => {})}>
            Share to WhatsApp
          </button>
        </div>
      )}
      {message && (
        <div className="card no-print flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{message}</span>
          {saved && billTo.phone && (
            <a className="btn btn-sm btn-primary" target="_blank" href={whatsappLink(billTo.phone, `Hello ${billTo.name.trim().split(/\s+/)[0]}, here is your invoice ${number} from ${business.name}.`)}>
              Open WhatsApp chat
            </a>
          )}
        </div>
      )}

      {editing && (
        <div className="card no-print space-y-5">
          <div>
            <div className="label">Items</div>
            <div className="space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <input className="input flex-1 min-w-0" value={l.title} placeholder="Item" onChange={(e) => setLine(i, { title: e.target.value })} />
                  <input className="input w-16" type="number" min={1} value={l.qty} aria-label="Quantity" onChange={(e) => setLine(i, { qty: Math.max(1, Number(e.target.value) || 1) })} />
                  <input className="input w-28" inputMode="numeric" value={l.amountText} placeholder="₦ amount" aria-label="Amount" onChange={(e) => setLine(i, { amountText: e.target.value })} />
                  <button type="button" className="text-muted hover:text-red-700 px-1" aria-label="Remove item" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="link text-sm mt-2" onClick={() => setLines((ls) => [...ls, { title: "", detail: null, qty: 1, amount: 0, amountText: "" }])}>
              + Add item
            </button>
          </div>

          <div>
            <div className="label">Charges and discounts</div>
            <div className="space-y-2">
              {extras.map((x) => (
                <div key={x.id} className="flex gap-2 items-center">
                  <span className={`text-xs font-medium w-5 text-center ${x.kind === "discount" ? "text-emerald-700" : "text-ink"}`}>{x.kind === "discount" ? "−" : "+"}</span>
                  <input className="input flex-1 min-w-0" value={x.label} onChange={(e) => setExtra(x.id, { label: e.target.value })} />
                  <input
                    className="input w-28"
                    inputMode="numeric"
                    autoFocus
                    value={x.value}
                    placeholder={x.percent ? "%" : "₦ amount"}
                    onChange={(e) => setExtra(x.id, { value: e.target.value })}
                  />
                  <button type="button" className="text-muted hover:text-red-700 px-1" aria-label="Remove" onClick={() => setExtras((xs) => xs.filter((y) => y.id !== x.id))}>
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 mt-2">
              {QUICK.map((q) => (
                <button key={`${q.label}${q.percent}`} type="button" className="btn btn-sm" onClick={() => addExtra(q)}>
                  + {q.label}
                  {q.percent ? " %" : ""}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="label">Payment due</span>
              <input type="date" className="input" value={dueText} onChange={(e) => setDueText(e.target.value)} />
            </label>
            <label className="block sm:col-span-2">
              <span className="label">Note</span>
              <textarea rows={2} className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted">
              Total {money(Math.max(0, subtotal + adjustments.reduce((s, a) => s + a.amount, 0)))}
              {paid > 0 && ` · paid ${money(paid)}`}. Changes are for this invoice only; they don&apos;t change the order.
            </span>
            {changed && (
              <button type="button" className="link" onClick={reset}>
                Undo changes
              </button>
            )}
          </div>
        </div>
      )}

      <div ref={card}>
        <InvoiceDocument business={business} number={number} issued={issued} due={dueDate} billTo={billTo} lines={docLines} adjustments={adjustments} paid={paid} note={note} />
      </div>
    </div>
  );
}
