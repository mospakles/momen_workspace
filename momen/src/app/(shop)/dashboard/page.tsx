import Link from "next/link";
import { RANGES, dashboard, type RangeKey } from "@/lib/dashboard";
import { applyRecurring } from "@/lib/recurring";
import { BarList, MonthColumns } from "@/components/charts";
import { SERIES, compact, naira } from "@/lib/chart-format";
import { PageHeader, Section } from "@/components/ui";

export const dynamic = "force-dynamic";

/**
 * Change against the same span one period earlier; up is good unless `upIsBad`. A percentage only
 * when both are above zero (a swing from profit to loss isn't a sensible percentage), else the amount.
 */
function Delta({ now, before, upIsBad, money = true, noHistory }: { now: number; before: number; upIsBad?: boolean; money?: boolean; noHistory?: boolean }) {
  if (noHistory) return <span className="text-muted">nothing earlier to compare</span>;
  if (now === before) return <span className="text-muted">same as before</span>;
  const diff = now - before;
  const good = upIsBad ? diff < 0 : diff > 0;
  const by = before > 0 && now > 0 ? `${Math.round((Math.abs(diff) / before) * 100)}%` : money ? compact(Math.abs(diff)) : String(Math.abs(diff));
  return (
    <span className={good ? "text-emerald-700" : "text-red-700"}>
      <span aria-hidden>{diff > 0 ? "▲" : "▼"}</span> {diff > 0 ? "up" : "down"} {by}
    </span>
  );
}

function Tile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="card">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-xl sm:text-2xl font-semibold text-ink mt-1">{value}</div>
      {children && <div className="text-xs text-muted mt-1">{children}</div>}
    </div>
  );
}

const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const sp = await searchParams;
  const range: RangeKey = RANGES.some((r) => r.value === sp.range) ? (sp.range as RangeKey) : "3m";
  await applyRecurring();
  const d = await dashboard(range);
  const vs = range === "month" ? "vs the same days last month" : range === "year" ? "vs the same time last year" : "vs the period before";
  const collected = d.orders.value ? d.orders.paid / d.orders.value : null;
  const repeat = d.customers.active ? d.customers.returning / d.customers.active : null;
  // No money recorded in the earlier span at all (e.g. before the app was used): don't call it growth.
  const noHistory = d.before.income === 0 && d.before.out === 0;
  const onTime = d.delivery.withDue ? d.delivery.onTime / d.delivery.withDue : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle="How Momen is doing: money, orders, customers and work."
        actions={<Link href="/reports" className="btn">Monthly statement</Link>}
      />

      <nav className="flex flex-wrap gap-2 no-print" aria-label="Period">
        {RANGES.map((r) => (
          <Link
            key={r.value}
            href={`/dashboard?range=${r.value}`}
            className={`rounded-full px-3 py-1.5 text-sm border ${r.value === range ? "bg-plum text-white border-plum" : "bg-white border-line text-ink hover:bg-cream"}`}
          >
            {r.label}
          </Link>
        ))}
      </nav>

      {/* The one headline number. */}
      <section className="card sm:flex sm:items-end sm:justify-between gap-6">
        <div>
          <div className="text-sm text-muted">Profit · {d.period.label.toLowerCase()}</div>
          <div className={`text-5xl sm:text-6xl font-semibold tracking-tight mt-1 ${d.now.profit < 0 ? "text-red-700" : "text-ink"}`}>{naira(d.now.profit)}</div>
          <div className="text-sm mt-2">
            <Delta now={d.now.profit} before={d.before.profit} noHistory={noHistory} />
            {!noHistory && <span className="text-muted"> {vs} ({naira(d.before.profit)})</span>}
          </div>
        </div>
        <p className="text-xs text-muted max-w-xs mt-4 sm:mt-0">
          Money received, minus the cost of making outfits and the shop&apos;s running costs. Big buys like machines are left out
          {d.bigBuys > 0 && <> ({naira(d.bigBuys)} this period)</>}.
        </p>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <Tile label="Money in" value={naira(d.now.income)}><Delta now={d.now.income} before={d.before.income} noHistory={noHistory} /></Tile>
        <Tile label="Money out" value={naira(d.now.out)}><Delta now={d.now.out} before={d.before.out} upIsBad noHistory={noHistory} /></Tile>
        <Tile label="Customer orders" value={String(d.orders.count)}>
          <Delta now={d.orders.count} before={d.orders.prevCount} money={false} noHistory={noHistory && d.orders.prevCount === 0} />
        </Tile>
        <Tile label="Average order" value={naira(d.orders.avg)}>worth {compact(d.orders.value)} in all</Tile>
        <Tile label="Collected so far" value={pct(collected)}>of what those orders are worth</Tile>
        <Tile label="Owed to you now" value={naira(d.owed)}>{d.owedDelivered > 0 ? `${compact(d.owedDelivered)} on delivered outfits` : "nothing on delivered outfits"}</Tile>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Section title="Money in and out · last 12 months" className="lg:col-span-2 min-w-0">
          <MonthColumns
            data={d.trend}
            series={[{ key: "income", label: "Money in" }, { key: "out", label: "Money out" }]}
            extra={{ key: "profit", label: "Profit" }}
          />
        </Section>
        <Section title="Customer orders · last 12 months" className="min-w-0">
          <MonthColumns data={d.trend} series={[{ key: "orders", label: "Orders" }]} unit="count" />
        </Section>
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
        <Section title="Best-selling outfits">
          <BarList
            items={d.outfits.map((o) => ({ label: o.label, value: o.value, note: `${o.count} made` }))}
            empty="No customer orders in this period."
          />
        </Section>
        <Section title="Top customers">
          <BarList
            items={d.topCustomers.map((c) => ({ label: c.label, value: c.value, href: `/customers/${c.id}`, note: `${c.orders} order${c.orders === 1 ? "" : "s"}` }))}
            empty="No customer orders in this period."
          />
        </Section>
        <Section title="Where the money goes">
          <BarList items={d.spending.map((s) => ({ label: s.label, value: s.value }))} empty="Nothing spent in this period." />
        </Section>
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
        <Section title={`Work in progress · ${d.openCount}`}>
          <BarList items={d.pipeline} unit="count" empty="Nothing in progress." limit={10} />
          {d.overdue > 0 && (
            <Link href="/orders" className="inline-flex items-center gap-1.5 text-sm text-red-700 mt-3 hover:underline">
              <span aria-hidden>⚠</span> {d.overdue} past the due date
            </Link>
          )}
        </Section>

        <Section title="Deliveries">
          {d.delivery.count === 0 ? (
            <p className="text-sm text-muted py-2">No outfits delivered in this period.</p>
          ) : (
            <dl className="grid grid-cols-2 gap-4">
              <div><dt className="text-xs text-muted">Delivered</dt><dd className="text-xl font-semibold">{d.delivery.count}</dd></div>
              <div>
                <dt className="text-xs text-muted">On time or early</dt>
                <dd className="text-xl font-semibold">{pct(onTime)}</dd>
                {d.delivery.avgLate > 0 && <dd className="text-xs text-muted">late ones by {d.delivery.avgLate} day{d.delivery.avgLate === 1 ? "" : "s"} on average</dd>}
              </div>
              <div><dt className="text-xs text-muted">Days to make, on average</dt><dd className="text-xl font-semibold">{d.delivery.avgDays ?? "—"}</dd></div>
              <div>
                <dt className="text-xs text-muted">Profit per outfit</dt>
                <dd className="text-xl font-semibold">{d.delivery.profitEach === null ? "—" : naira(d.delivery.profitEach)}</dd>
                <dd className="text-xs text-muted">margin {pct(d.delivery.margin)}</dd>
              </div>
            </dl>
          )}
        </Section>

        <Section title="Customers">
          {d.customers.active === 0 ? (
            <p className="text-sm text-muted py-2">No customer orders in this period.</p>
          ) : (
            <>
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted">{d.customers.active} ordered</span>
                <span className="text-sm"><span className="font-semibold">{pct(repeat)}</span> <span className="text-muted">came back</span></span>
              </div>
              {/* One whole split in two: returning vs first-time customers. */}
              <div className="flex gap-0.5 h-2 rounded-full overflow-hidden mt-2" role="img" aria-label={`${d.customers.returning} returning, ${d.customers.firstTime} first-time`}>
                {d.customers.returning > 0 && <div style={{ flex: d.customers.returning, background: SERIES[0] }} />}
                {d.customers.firstTime > 0 && <div style={{ flex: d.customers.firstTime, background: SERIES[1] }} />}
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-muted mt-2">
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: SERIES[0] }} />Returning · {d.customers.returning}</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: SERIES[1] }} />First order · {d.customers.firstTime}</span>
              </div>
            </>
          )}
          <p className="text-sm text-muted mt-4">{d.customers.newProfiles} new customer{d.customers.newProfiles === 1 ? "" : "s"} added</p>
          <div className="mt-4">
            <div className="text-xs text-muted mb-1">How customers pay</div>
            <BarList items={d.paymentsByMethod} empty="No payments in this period." />
          </div>
        </Section>
      </div>
    </div>
  );
}
