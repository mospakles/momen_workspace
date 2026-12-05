import { db } from "./db";
import { EXPENSE_CATEGORIES, OPEN_STATUSES, ORDER_COST_CATEGORIES, ORDER_STATUSES, labelFor } from "./constants";
import { currentMonth, monthRange, shiftMonth, startOfDay } from "./format";
import { deliveryDelta, orderTotals } from "./orders";

export const RANGES = [
  { value: "month", label: "This month", months: 1 },
  { value: "3m", label: "Last 3 months", months: 3 },
  { value: "12m", label: "Last 12 months", months: 12 },
  { value: "year", label: "This year", months: 0 },
] as const;
export type RangeKey = (typeof RANGES)[number]["value"];

const DAY = 86_400_000;
const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
const shiftDate = (d: Date, months: number) => {
  const x = new Date(d);
  x.setMonth(x.getMonth() + months);
  return x;
};
/** Group, total and sort biggest first. */
function rank<T>(xs: T[], key: (x: T) => string, val: (x: T) => number) {
  const m = new Map<string, number>();
  for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + val(x));
  return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

/**
 * The period to date and the same span one period earlier, so "this month so far" is
 * compared with the same days of last month rather than a whole month.
 */
export function periodFor(range: RangeKey, now = new Date()) {
  const end = new Date(now.getTime() + 1);
  const r = RANGES.find((x) => x.value === range)!;
  const start = range === "year" ? new Date(now.getFullYear(), 0, 1) : monthRange(shiftMonth(currentMonth(), 1 - r.months)).start;
  const back = range === "year" ? 12 : r.months;
  return { start, end, prevStart: shiftDate(start, -back), prevEnd: shiftDate(end, -back), label: r.label };
}

async function money(start: Date, end: Date) {
  const span = { gte: start, lt: end };
  const [inc, costs, running] = await Promise.all([
    db.payment.aggregate({ _sum: { amount: true }, where: { paidAt: span } }),
    db.orderCost.aggregate({ _sum: { amount: true }, where: { date: span } }),
    db.expense.aggregate({ _sum: { amount: true }, where: { date: span, kind: { not: "CAPITAL" } } }),
  ]);
  const income = inc._sum.amount ?? 0;
  const out = (costs._sum.amount ?? 0) + (running._sum.amount ?? 0);
  return { income, out, profit: income - out };
}

export async function dashboard(range: RangeKey) {
  const p = periodFor(range);
  const span = { gte: p.start, lt: p.end };
  const firstTrendMonth = shiftMonth(currentMonth(), -11);
  const trendStart = monthRange(firstTrendMonth).start;

  const [now, before, payments, costs, expenses, booked, prevBooked, delivered, live, newCustomers, trendPay, trendCost, trendExp, trendOrders] =
    await Promise.all([
      money(p.start, p.end),
      money(p.prevStart, p.prevEnd),
      db.payment.findMany({ where: { paidAt: span }, select: { amount: true, method: true } }),
      db.orderCost.findMany({ where: { date: span }, select: { amount: true, category: true } }),
      db.expense.findMany({ where: { date: span }, select: { amount: true, category: true, kind: true } }),
      db.order.findMany({ where: { orderDate: span, status: { not: "CANCELLED" } }, include: { customer: true, payments: true, costs: true } }),
      db.order.count({ where: { orderDate: { gte: p.prevStart, lt: p.prevEnd }, status: { not: "CANCELLED" } } }),
      db.order.findMany({ where: { deliveredAt: span, status: "DELIVERED", purpose: "CUSTOMER" }, include: { payments: true, costs: true } }),
      db.order.findMany({ where: { status: { not: "CANCELLED" } }, include: { payments: true, costs: true } }),
      db.customer.count({ where: { createdAt: span } }),
      db.payment.findMany({ where: { paidAt: { gte: trendStart } }, select: { amount: true, paidAt: true } }),
      db.orderCost.findMany({ where: { date: { gte: trendStart } }, select: { amount: true, date: true } }),
      db.expense.findMany({ where: { date: { gte: trendStart }, kind: { not: "CAPITAL" } }, select: { amount: true, date: true } }),
      db.order.findMany({ where: { orderDate: { gte: trendStart }, status: { not: "CANCELLED" } }, select: { orderDate: true, purpose: true } }),
    ]);

  // ---- 12-month trend, bucketed by month ----
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(firstTrendMonth, i));
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const bucket = <T,>(xs: T[], date: (x: T) => Date, val: (x: T) => number) => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(key(date(x)), (m.get(key(date(x))) ?? 0) + val(x));
    return m;
  };
  const inBy = bucket(trendPay, (x) => x.paidAt, (x) => x.amount);
  const costBy = bucket(trendCost, (x) => x.date, (x) => x.amount);
  const expBy = bucket(trendExp, (x) => x.date, (x) => x.amount);
  const ordersBy = bucket(trendOrders.filter((o) => o.purpose === "CUSTOMER"), (x) => x.orderDate, () => 1);
  const trend = months.map((m) => {
    const income = inBy.get(m) ?? 0;
    const out = (costBy.get(m) ?? 0) + (expBy.get(m) ?? 0);
    return { month: m, income, out, profit: income - out, orders: ordersBy.get(m) ?? 0 };
  });

  // ---- Orders and what sells ----
  const customerOrders = booked.filter((o) => o.purpose === "CUSTOMER");
  const bookedValue = sum(customerOrders, (o) => o.price);
  const bookedPaid = sum(customerOrders, (o) => orderTotals(o).paid);
  const norm = (t: string) => t.trim().replace(/\s+/g, " ");
  const outfitNames = new Map<string, string>();
  for (const o of customerOrders) outfitNames.set(norm(o.title).toLowerCase(), norm(o.title));
  const outfits = rank(customerOrders, (o) => norm(o.title).toLowerCase(), (o) => o.price).map((x) => ({
    ...x,
    label: outfitNames.get(x.label) ?? x.label,
    count: sum(customerOrders.filter((o) => norm(o.title).toLowerCase() === x.label), (o) => Math.max(1, o.quantity)),
  }));
  const byCustomer = new Map<number, { label: string; id: number; value: number; orders: number }>();
  for (const o of customerOrders) {
    if (!o.customer) continue;
    const c = byCustomer.get(o.customer.id) ?? { label: o.customer.name, id: o.customer.id, value: 0, orders: 0 };
    c.value += o.price;
    c.orders += 1;
    byCustomer.set(o.customer.id, c);
  }
  const topCustomers = [...byCustomer.values()].sort((a, b) => b.value - a.value);

  // Returning = ordered from you before this period began.
  const ids = [...byCustomer.keys()];
  const earlier = ids.length
    ? await db.order.findMany({ where: { customerId: { in: ids }, purpose: "CUSTOMER", orderDate: { lt: p.start }, status: { not: "CANCELLED" } }, distinct: ["customerId"], select: { customerId: true } })
    : [];
  const returning = earlier.length;

  // ---- Where the money goes (costs of making outfits + shop running costs, not big buys) ----
  const spending = rank(
    [
      ...costs.map((c) => ({ label: labelFor(ORDER_COST_CATEGORIES, c.category), amount: c.amount })),
      ...expenses.filter((e) => e.kind !== "CAPITAL").map((e) => ({ label: labelFor(EXPENSE_CATEGORIES, e.category), amount: e.amount })),
    ],
    (x) => x.label,
    (x) => x.amount,
  );
  const bigBuys = sum(expenses.filter((e) => e.kind === "CAPITAL"), (e) => e.amount);

  // ---- Work in progress and owed ----
  const today = startOfDay();
  const open = live.filter((o) => OPEN_STATUSES.includes(o.status));
  const pipeline = OPEN_STATUSES.map((s) => ({ label: labelFor(ORDER_STATUSES, s), value: open.filter((o) => o.status === s).length }));
  const overdue = open.filter((o) => o.dueDate && o.dueDate < today).length;
  const owed = sum(live, (o) => Math.max(0, orderTotals(o).balance));
  const owedDelivered = sum(live.filter((o) => o.status === "DELIVERED"), (o) => Math.max(0, orderTotals(o).balance));

  // ---- Delivery ----
  const deltas = delivered.map(deliveryDelta).filter((d): d is number => d !== null);
  const turnaround = delivered.map((o) => (o.deliveredAt!.getTime() - o.orderDate.getTime()) / DAY).filter((d) => d >= 0);
  const deliveredValue = sum(delivered, (o) => o.price);
  const deliveredCost = sum(delivered, (o) => orderTotals(o).cost);

  return {
    period: p,
    now,
    before,
    trend,
    orders: { count: customerOrders.length, prevCount: prevBooked, value: bookedValue, paid: bookedPaid, avg: customerOrders.length ? Math.round(bookedValue / customerOrders.length) : 0 },
    inHouseCount: booked.length - customerOrders.length,
    outfits,
    topCustomers,
    customers: { active: ids.length, returning, firstTime: ids.length - returning, newProfiles: newCustomers },
    spending,
    bigBuys,
    paymentsByMethod: rank(payments, (x) => x.method ?? "Not recorded", (x) => x.amount),
    pipeline,
    openCount: open.length,
    overdue,
    owed,
    owedDelivered,
    delivery: {
      count: delivered.length,
      withDue: deltas.length,
      onTime: deltas.filter((d) => d >= 0).length,
      avgLate: deltas.filter((d) => d < 0).length ? Math.round(-sum(deltas.filter((d) => d < 0), (d) => d) / deltas.filter((d) => d < 0).length) : 0,
      avgDays: turnaround.length ? Math.round(sum(turnaround, (d) => d) / turnaround.length) : null,
      margin: deliveredValue ? (deliveredValue - deliveredCost) / deliveredValue : null,
      profitEach: delivered.length ? Math.round((deliveredValue - deliveredCost) / delivered.length) : null,
    },
  };
}
