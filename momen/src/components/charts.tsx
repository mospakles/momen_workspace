"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";

import { SERIES, compact, naira } from "@/lib/chart-format";

const GRID = "#efe9e1";
const AXIS = "#d9d0c4";

const monthShort = (ym: string) => new Date(`${ym}-15`).toLocaleDateString("en-GB", { month: "short" });
const monthLong = (ym: string) => new Date(`${ym}-15`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

/** Round axis steps: 0, 50K, 100K… */
function ticks(max: number) {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(640);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** A bar with a 4px rounded top and a square foot on the baseline. */
function columnPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export type Series = { key: string; label: string };

/**
 * Columns per month, one or two series side by side, with a hover tooltip per month,
 * a legend for two series and a table view.
 */
export function MonthColumns({
  data,
  series,
  unit = "naira",
  extra,
  height = 220,
}: {
  data: ({ month: string } & Record<string, number | string>)[];
  series: Series[];
  unit?: "naira" | "count";
  /** One more line in the tooltip and table, e.g. profit: a field of each month. */
  extra?: Series;
  height?: number;
}) {
  const format = unit === "naira" ? naira : (n: number) => n.toLocaleString("en-NG");
  const axisFormat = unit === "naira" ? (n: number) => compact(n) : (n: number) => compact(n, false);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const left = 48, bottom = 24, top = 8;
  const plotW = Math.max(100, width - left);
  const plotH = height - bottom - top;
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]))));
  const t = ticks(max);
  const top_ = t[t.length - 1];
  const y = (v: number) => top + plotH - (v / top_) * plotH;
  const band = plotW / data.length;
  const gap = 2;
  const barW = Math.min(24, (band * 0.7 - gap * (series.length - 1)) / series.length);
  const groupW = barW * series.length + gap * (series.length - 1);
  const h = hover !== null ? data[hover] : null;

  return (
    <div>
      {series.length > 1 && (
        <div className="flex flex-wrap gap-4 text-xs text-muted mb-2">
          {series.map((s, i) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: SERIES[i] }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <div ref={ref} className="relative w-full min-w-0" onMouseLeave={() => setHover(null)}>
        <svg width={width} height={height} style={{ maxWidth: "100%" }} role="img" aria-label={`${series.map((s) => s.label).join(" and ")} by month`} className="block">
          {t.map((v) => (
            <g key={v}>
              <line x1={left} x2={width} y1={y(v)} y2={y(v)} stroke={v === 0 ? AXIS : GRID} />
              <text x={left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] tabular-nums">
                {axisFormat(v)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x0 = left + i * band + (band - groupW) / 2;
            return (
              <g key={d.month}>
                {hover === i && <rect x={left + i * band} y={top} width={band} height={plotH} fill="#7a3569" opacity={0.06} rx={4} />}
                {series.map((s, j) => {
                  const v = Number(d[s.key]);
                  return <path key={s.key} d={columnPath(x0 + j * (barW + gap), y(v), barW, y(0) - y(v))} fill={SERIES[j]} />;
                })}
                <text x={left + i * band + band / 2} y={height - 6} textAnchor="middle" className={`text-[10px] ${hover === i ? "fill-ink" : "fill-muted"}`}>
                  {monthShort(d.month)}
                </text>
                {/* The hover target is the whole month, not just the thin bars. */}
                <rect x={left + i * band} y={0} width={band} height={height} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
              </g>
            );
          })}
        </svg>
        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-md whitespace-nowrap"
            style={{ left: Math.min(Math.max(0, left + hover * band + band / 2 - 70), width - 150) }}
          >
            <div className="font-medium text-ink mb-1">{monthLong(h.month)}</div>
            {series.map((s, j) => (
              <div key={s.key} className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <span className="w-2 h-2 rounded-sm" style={{ background: SERIES[j] }} />
                  {s.label}
                </span>
                <span className="tabular-nums text-ink">{format(Number(h[s.key]))}</span>
              </div>
            ))}
            {extra && (
              <div className="flex justify-between gap-4 border-t border-line mt-1 pt-1">
                <span className="text-muted">{extra.label}</span>
                <span className={`tabular-nums font-medium ${Number(h[extra.key]) < 0 ? "text-red-700" : "text-emerald-700"}`}>{format(Number(h[extra.key]))}</span>
              </div>
            )}
          </div>
        )}
      </div>
      <button type="button" className="text-xs text-muted hover:text-ink mt-2" onClick={() => setTable((v) => !v)}>
        {table ? "Hide table" : "Show as table"}
      </button>
      {table && (
        <div className="overflow-x-auto -mx-4 mt-1">
          <table className="table">
            <thead>
              <tr>
                <th>Month</th>
                {series.map((s) => <th key={s.key} className="text-right">{s.label}</th>)}
                {extra && <th className="text-right">{extra.label}</th>}
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.month}>
                  <td>{monthLong(d.month)}</td>
                  {series.map((s) => <td key={s.key} className="text-right tabular-nums">{format(Number(d[s.key]))}</td>)}
                  {extra && <td className="text-right tabular-nums">{format(Number(d[extra.key]))}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export type BarItem = { label: string; value: number; note?: string; href?: string };

/** A ranked list of horizontal bars: name and value as text, the bar in plum, details on hover. */
export function BarList({ items, unit = "naira", empty, limit = 6 }: { items: BarItem[]; unit?: "naira" | "count"; empty: string; limit?: number }) {
  const format = unit === "naira" ? naira : (n: number) => n.toLocaleString("en-NG");
  const [hover, setHover] = useState<number | null>(null);
  const shown = items.slice(0, limit);
  const total = items.reduce((s, x) => s + x.value, 0);
  const max = Math.max(1, ...shown.map((x) => x.value));
  if (!shown.length || total === 0) return <p className="text-sm text-muted py-2">{empty}</p>;

  return (
    <ul className="space-y-1">
      {shown.map((x, i) => {
        const name = x.href ? <Link href={x.href} className="hover:underline">{x.label}</Link> : x.label;
        return (
          <li
            key={x.label}
            className={`relative rounded-md px-2 py-1.5 -mx-2 ${hover === i ? "bg-plum-soft/60" : ""}`}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div className="flex justify-between gap-3 text-sm">
              <span className="truncate text-ink">{name}</span>
              <span className="tabular-nums text-ink shrink-0">{format(x.value)}</span>
            </div>
            <div className="h-1.5 mt-1 rounded-full bg-cream overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${(x.value / max) * 100}%`, background: SERIES[0] }} />
            </div>
            {hover === i && (
              <div className="text-[11px] text-muted mt-1">
                {Math.round((x.value / total) * 100)}% of the total{x.note ? ` · ${x.note}` : ""}
              </div>
            )}
          </li>
        );
      })}
      {items.length > limit && <li className="text-xs text-muted pt-1">+ {items.length - limit} more</li>}
    </ul>
  );
}
