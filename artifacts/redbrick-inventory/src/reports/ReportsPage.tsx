import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getGetReportsOverviewQueryKey, useGetReportsOverview, type ReportsOverview } from "@workspace/api-client-react";
import {
  Activity, AlertCircle, Archive, ArrowDown, ArrowUp, ArrowUpDown, BarChart3,
  CalendarDays, Check, ChevronDown, Clock3, Download, FileSpreadsheet, Filter,
  Moon, Package, Printer, RefreshCw, Search, ShieldCheck, Sun, Users, Wallet,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";

type ViewKey = "overview" | "sales" | "receivables" | "inventory" | "returns" | "losses" | "promotions" | "customers" | "audit";
type RowData = Record<string, string | number | boolean | null | undefined>;
type ReportRows = Array<RowData>;
type ColumnDef = { key: string; label: string; kind?: "currency" | "date" | "quantity" | "status" };

const CHART_COLORS = { red: "#bd493b", teal: "#327c71", gold: "#c28b37", ink: "#334753", pale: "#d78170" };
const CHART_COLOR_LIST = [CHART_COLORS.red, CHART_COLORS.teal, CHART_COLORS.gold, CHART_COLORS.ink, CHART_COLORS.pale];
const NAV_ITEMS: Array<{ key: ViewKey; label: string; icon: typeof BarChart3 }> = [
  { key: "overview", label: "Overview", icon: BarChart3 },
  { key: "sales", label: "Sales", icon: Activity },
  { key: "receivables", label: "Receivables", icon: Wallet },
  { key: "inventory", label: "Inventory", icon: Package },
  { key: "returns", label: "Returns", icon: ArrowDown },
  { key: "losses", label: "Losses", icon: Archive },
  { key: "promotions", label: "Promotions", icon: FileSpreadsheet },
  { key: "customers", label: "Customers", icon: Users },
  { key: "audit", label: "Audit", icon: ShieldCheck },
];
const REFRESH_OPTIONS = [
  { label: "5 minutes", ms: 5 * 60 * 1000 },
  { label: "15 minutes", ms: 15 * 60 * 1000 },
  { label: "1 hour", ms: 60 * 60 * 1000 },
  { label: "24 hours", ms: 24 * 60 * 60 * 1000 },
];

function dayString(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function parseDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}
function formatDate(value: string, withYear = false) {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return value || "—";
  return new Intl.DateTimeFormat("en-GH", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) }).format(parseDate(value.slice(0, 10)));
}
function formatMoney(value: unknown, currency = "GHS") {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return new Intl.NumberFormat("en-GH", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(number);
}
function formatNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat("en-GH", { maximumFractionDigits: 2 }).format(number) : "—";
}
function safeFilePart(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); }
function csvValue(value: unknown) {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}
function exportCsv(filename: string, rows: ReportRows, columns: ColumnDef[], range: { fromDate: string; toDate: string }, capNote = "") {
  const header = ["Date range", `${range.fromDate} to ${range.toDate}`, ...(capNote ? ["Coverage", capNote] : [])].map(csvValue).join(",");
  const tableHeader = columns.map((column) => csvValue(column.label)).join(",");
  const body = rows.map((row) => columns.map((column) => csvValue(row[column.key])).join(","));
  const blob = new Blob(["\uFEFF" + [header, tableHeader, ...body].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
function CsvButton({ rows, columns, filename, range, dark, capNote }: {
  rows: ReportRows; columns: ColumnDef[]; filename: string; range: { fromDate: string; toDate: string }; dark: boolean; capNote?: string;
}) {
  void dark;
  const disabled = rows.length === 0;
  return <button type="button" disabled={disabled} onClick={() => exportCsv(filename, rows, columns, range, capNote)} className="rb-report-icon-btn print:hidden" aria-label={`Download ${filename}`} title="Download CSV"><Download size={15} /></button>;
}
function Panel({ title, eyebrow, children, action, className = "" }: { title: string; eyebrow?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return <section className={`rb-report-panel ${className}`}>
    <div className="rb-panel-head"><div>{eyebrow && <p className="rb-eyebrow">{eyebrow}</p>}<h2>{title}</h2></div>{action}</div>
    {children}
  </section>;
}
function EmptyState({ title = "Nothing to show for this period", detail = "Try another date range or clear your search." }: { title?: string; detail?: string }) {
  return <div className="rb-empty"><span className="rb-empty-mark"><BarChart3 size={19} /></span><strong>{title}</strong><span>{detail}</span></div>;
}
function DataTable({ rows, columns, range, dark, filename, totalCount, capNote, emptyText }: {
  rows: ReportRows; columns: ColumnDef[]; range: { fromDate: string; toDate: string }; dark: boolean;
  filename: string; totalCount?: number; capNote?: string; emptyText?: string;
}) {
  void dark;
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: string; direction: "asc" | "desc" }>({ key: columns[0]?.key ?? "", direction: "asc" });
  const filtered = useMemo(() => rows.filter((row) => columns.some((column) => String(row[column.key] ?? "").toLowerCase().includes(search.toLowerCase()))), [rows, columns, search]);
  const sorted = useMemo(() => [...filtered].sort((a, b) => {
    const left = a[sort.key];
    const right = b[sort.key];
    const comparison = typeof left === "number" && typeof right === "number" ? left - right : String(left ?? "").localeCompare(String(right ?? ""), "en", { numeric: true, sensitivity: "base" });
    return sort.direction === "asc" ? comparison : -comparison;
  }), [filtered, sort]);
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [search, rows]);
  const pageSize = 12;
  const pageRows = sorted.slice(page * pageSize, (page + 1) * pageSize);
  return <div className="space-y-3">
    <div className="rb-table-controls">
      <label className="rb-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search this report" aria-label="Search report table" /></label>
      <div className="flex items-center gap-2">
        {capNote && <span className="rb-cap-note">{capNote}</span>}
        <CsvButton rows={filtered} columns={columns} filename={filename} range={range} dark={dark} capNote={capNote} />
      </div>
    </div>
    {rows.length === 0 ? <EmptyState title={emptyText || "No records in this report"} /> : filtered.length === 0 ? <EmptyState title="No matching records" /> : <>
      <div className="rb-table-wrap">
        <table className="rb-table">
          <thead><tr>{columns.map((column) => <th key={column.key}><button type="button" onClick={() => setSort((current) => ({ key: column.key, direction: current.key === column.key && current.direction === "asc" ? "desc" : "asc" }))}>{column.label}{sort.key === column.key ? sort.direction === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} /> : <ArrowUpDown size={12} />}</button></th>)}</tr></thead>
          <tbody>{pageRows.map((row, index) => <tr key={String(row.id ?? row.number ?? `${index}`)}>{columns.map((column) => <td key={column.key}>
            {column.kind === "currency" ? formatMoney(row[column.key]) : column.kind === "date" ? formatDate(String(row[column.key] ?? ""), true) : column.kind === "quantity" ? formatNumber(row[column.key]) : column.kind === "status" ? <span className="rb-status">{String(row[column.key] ?? "—")}</span> : String(row[column.key] ?? "—")}
          </td>)}</tr>)}</tbody>
        </table>
      </div>
      <div className="rb-table-foot"><span>Showing {page * pageSize + 1}–{Math.min((page + 1) * pageSize, filtered.length)} of {filtered.length}{totalCount != null && totalCount > rows.length ? ` shown (${formatNumber(totalCount)} total)` : ""}</span>
        <div className="flex gap-1"><button type="button" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Previous</button><button type="button" disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage((current) => current + 1)}>Next</button></div>
      </div>
    </>}
  </div>;
}
function Breakdown({ title, rows, columns, labelKey, valueKey, range, dark, filename, capNote }: {
  title: string; rows: ReportRows; columns: ColumnDef[]; labelKey: string; valueKey: string; range: { fromDate: string; toDate: string }; dark: boolean; filename: string; capNote?: string;
}) {
  const chartRows = rows.slice(0, 8).map((row) => ({ ...row, shortLabel: String(row[labelKey] ?? "—").length > 22 ? `${String(row[labelKey]).slice(0, 20)}…` : String(row[labelKey] ?? "—") }));
  const gridColor = dark ? "rgba(255,255,255,.09)" : "#e8e1d8";
  const tickColor = dark ? "#a9b4b8" : "#777b7b";
  return <Panel title={title} action={<CsvButton rows={rows} columns={columns} filename={filename} range={range} dark={dark} capNote={capNote} />}>
    {rows.length ? <div className="rb-breakdown">
      <div className="rb-chart"><ResponsiveContainer width="100%" height={220} debounce={0}><BarChart data={chartRows} layout="vertical" margin={{ left: 5, right: 20, top: 3, bottom: 3 }}>
        <CartesianGrid stroke={gridColor} horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} tickFormatter={(value) => Number(value).toLocaleString("en-GH", { notation: "compact" })} />
        <YAxis type="category" dataKey="shortLabel" width={106} tick={{ fontSize: 11, fill: tickColor }} stroke={tickColor} />
        <Tooltip isAnimationActive={false} cursor={{ fill: "rgba(70,70,70,.05)", stroke: "none" }} formatter={(value: number) => valueKey.toLowerCase().includes("cost") || valueKey.toLowerCase().includes("sales") || valueKey.toLowerCase().includes("value") || valueKey.toLowerCase().includes("balance") || valueKey.toLowerCase().includes("amount") ? formatMoney(value) : formatNumber(value)} />
        <Bar dataKey={valueKey} fill={CHART_COLORS.red} fillOpacity={0.82} activeBar={{ fillOpacity: 1 }} isAnimationActive={false} radius={[0, 4, 4, 0]} />
      </BarChart></ResponsiveContainer></div>
      <div className="rb-breakdown-list">{rows.slice(0, 6).map((row, index) => <div className="rb-breakdown-row" key={`${String(row[labelKey])}-${index}`}><span className="rb-dot" style={{ background: CHART_COLOR_LIST[index % CHART_COLOR_LIST.length] }} /><span className="truncate">{String(row[labelKey] ?? "—")}</span><strong>{valueKey.toLowerCase().includes("cost") || valueKey.toLowerCase().includes("sales") || valueKey.toLowerCase().includes("value") || valueKey.toLowerCase().includes("balance") || valueKey.toLowerCase().includes("amount") ? formatMoney(row[valueKey]) : formatNumber(row[valueKey])}</strong></div>)}</div>
    </div> : <EmptyState title="No breakdown available" />}
  </Panel>;
}
function ReportTablePanel({ title, rows, columns, range, dark, filename, totalCount, capNote, emptyText }: {
  title: string; rows: ReportRows; columns: ColumnDef[]; range: { fromDate: string; toDate: string }; dark: boolean; filename: string; totalCount?: number; capNote?: string; emptyText?: string;
}) {
  return <Panel title={title} action={capNote ? <span className="rb-cap-note">{capNote}</span> : undefined}><DataTable rows={rows} columns={columns} range={range} dark={dark} filename={filename} totalCount={totalCount} capNote={capNote} emptyText={emptyText} /></Panel>;
}

export default function ReportsPage() {
  const today = new Date();
  const initialFrom = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
  const [range, setRange] = useState({ fromDate: dayString(initialFrom), toDate: dayString(today) });
  const [draftRange, setDraftRange] = useState(range);
  const [view, setView] = useState<ViewKey>("overview");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [intervalMs, setIntervalMs] = useState(5 * 60 * 1000);
  const [refreshMenu, setRefreshMenu] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [isDark, setIsDark] = useState(() => typeof document !== "undefined" && document.documentElement.classList.contains("dark"));
  const refreshMenuRef = useRef<HTMLDivElement>(null);
  const query = useGetReportsOverview({ fromDate: range.fromDate, toDate: range.toDate }, { query: { queryKey: getGetReportsOverviewQueryKey({ fromDate: range.fromDate, toDate: range.toDate }), refetchInterval: autoRefresh ? intervalMs : false, refetchOnWindowFocus: false, staleTime: 5 * 60 * 1000 } });
  const data = query.data as ReportsOverview | undefined;
  const loading = query.isLoading || query.isFetching;
  const lastRefreshed = query.dataUpdatedAt ? new Intl.DateTimeFormat("en-GH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(query.dataUpdatedAt)) : null;
  const rangeParams = range;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    try { localStorage.setItem("redbrick-theme", isDark ? "dark" : "light"); } catch { /* storage may be unavailable */ }
  }, [isDark]);
  useEffect(() => {
    const observer = new MutationObserver(() => setIsDark(document.documentElement.classList.contains("dark")));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (loading) { setIsSpinning(true); return undefined; }
    const timeout = window.setTimeout(() => setIsSpinning(false), 600);
    return () => window.clearTimeout(timeout);
  }, [loading]);
  useEffect(() => {
    const closeOnOutside = (event: MouseEvent) => { if (refreshMenuRef.current && !refreshMenuRef.current.contains(event.target as Node)) setRefreshMenu(false); };
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, []);

  const choosePreset = (key: "7" | "30" | "90" | "month" | "year") => {
    const end = new Date();
    let start = new Date(end);
    if (key === "month") start = new Date(end.getFullYear(), end.getMonth(), 1);
    else if (key === "year") start = new Date(end.getFullYear(), 0, 1);
    else start.setDate(end.getDate() - (Number(key) - 1));
    const next = { fromDate: dayString(start), toDate: dayString(end) };
    setRange(next); setDraftRange(next);
  };
  const applyCustom = () => {
    if (draftRange.fromDate && draftRange.toDate && draftRange.fromDate <= draftRange.toDate) setRange(draftRange);
  };
  const dateInput = (key: "fromDate" | "toDate", label: string) => <label className="rb-date-field"><span>{label}</span><span className="rb-date-input"><CalendarDays size={14} /><input type="date" value={draftRange[key]} max={key === "fromDate" ? draftRange.toDate : undefined} min={key === "toDate" ? draftRange.fromDate : undefined} onChange={(event) => setDraftRange((current) => ({ ...current, [key]: event.target.value }))} /></span></label>;

  const kpiItems = data ? [
    { label: "Sales today", value: formatMoney(data.kpis.todaySales, data.currency), note: "Posted invoices · today", tone: "red", icon: Activity },
    { label: "Sales this month", value: formatMoney(data.kpis.monthlySales, data.currency), note: "Posted invoices · month to date", tone: "ink", icon: BarChart3 },
    { label: "Sales in period", value: formatMoney(data.kpis.periodSales, data.currency), note: `${formatNumber(data.kpis.invoiceCount)} posted invoices`, tone: "red", icon: FileSpreadsheet },
    { label: "Outstanding", value: formatMoney(data.kpis.outstandingReceivables, data.currency), note: `${formatMoney(data.kpis.overdueReceivables, data.currency)} overdue`, tone: "gold", icon: Wallet },
    { label: "Inventory value", value: formatMoney(data.kpis.inventoryValue, data.currency), note: `As of ${formatDate(data.asOfDate, true)} · known cost only`, tone: "teal", icon: Package },
    { label: "Low stock", value: formatNumber(data.kpis.lowStockItems), note: `${formatNumber(data.kpis.outOfStockItems)} out of stock`, tone: "gold", icon: AlertCircle },
    { label: "Return credits", value: formatMoney(data.kpis.returnCredits, data.currency), note: "Shown separately from sales", tone: "ink", icon: ArrowDown },
    { label: "Posted costs", value: formatMoney(data.kpis.postedWriteoffCost + data.kpis.postedPromotionCost, data.currency), note: `${formatMoney(data.kpis.postedWriteoffCost, data.currency)} write-offs · ${formatMoney(data.kpis.postedPromotionCost, data.currency)} promotions`, tone: "teal", icon: Archive },
  ] : [];
  const trendRows: ReportRows = (data?.sales.trend ?? []).map((row: ReportsOverview["sales"]["trend"][number]) => ({ date: row.date, sales: row.sales, invoiceCount: row.invoiceCount }));
  const trendColumns: ColumnDef[] = [{ key: "date", label: "Date", kind: "date" }, { key: "sales", label: "Posted sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }];

  const salesCustomer = (data?.sales.byCustomer ?? []) as unknown as ReportRows;
  const salesProduct = (data?.sales.byProduct ?? []) as unknown as ReportRows;
  const salesWarehouse = (data?.sales.byWarehouse ?? []) as unknown as ReportRows;
  const salesCategory = (data?.sales.byCategory ?? []) as unknown as ReportRows;
  const salesPeople = (data?.sales.bySalesperson ?? []) as unknown as ReportRows;
  const file = (title: string) => `${safeFilePart(title)}-${range.fromDate}-to-${range.toDate}${title === "Audit" ? "-max-250" : ""}.csv`;
  const adjustmentRows: ReportRows = data ? [
    { adjustment: "Invoice discounts", amount: data.sales.adjustments.invoiceDiscounts, basis: "Posted invoices · issue date" },
    { adjustment: "Invoice-applied credit notes", amount: data.sales.adjustments.invoiceCredits, basis: "Credit notes · issue date" },
    { adjustment: "Account-level credit notes", amount: data.sales.adjustments.accountCredits, basis: "Credit notes · issue date" },
    { adjustment: "Credit note reversal impact", amount: -data.sales.adjustments.creditNoteReversals, basis: "Reversals · reversal date" },
    { adjustment: "Net credit-note impact", amount: data.sales.adjustments.netCreditNotes, basis: "Issued less reversed" },
  ] : [];
  const adjustmentColumns: ColumnDef[] = [
    { key: "adjustment", label: "Adjustment" },
    { key: "amount", label: "Amount (GHS)", kind: "currency" },
    { key: "basis", label: "Date basis" },
  ];
  const adjustmentPanel = data ? <Panel title="Invoice discounts & credit notes" eyebrow="Selected period · GHS" action={<CsvButton rows={adjustmentRows} columns={adjustmentColumns} filename={file("invoice-discounts-credit-notes")} range={rangeParams} dark={isDark} />}>
    <div className="space-y-1">
      {adjustmentRows.map((row, index) => <div className="rb-watch-stat" key={`${String(row.adjustment)}-${index}`}><span>{String(row.adjustment)} <small>· {String(row.basis)}</small></span><strong>{formatMoney(Number(row.amount), data.currency)}</strong></div>)}
    </div>
    <p className="rb-support-note">Invoice discounts are already reflected in posted sales. Return credits are reported separately under Returns and are not included in credit-note totals.</p>
  </Panel> : null;
  const receivableStatus = (data?.receivables.byStatus ?? []) as unknown as ReportRows;
  const receivableInvoices = (data?.receivables.openInvoices ?? []) as unknown as ReportRows;
  const openInvoiceCount = (data?.receivables.byStatus ?? [])
    .filter((item: ReportsOverview["receivables"]["byStatus"][number]) => ["issued", "partially_paid", "overdue"].includes(item.status))
    .reduce((total: number, item: ReportsOverview["receivables"]["byStatus"][number]) => total + item.invoiceCount, 0);
  const inventoryProducts = (data?.inventory.products ?? []) as unknown as ReportRows;
  const inventoryWarehouse = (data?.inventory.byWarehouse ?? []) as unknown as ReportRows;
  const movements = (data?.inventory.movements ?? []) as unknown as ReportRows;
  const returnsReason = (data?.returns.byReason ?? []) as unknown as ReportRows;
  const returnDisposition = (data?.returns.byDisposition ?? []) as unknown as ReportRows;
  const returnItems = (data?.returns.items ?? []) as unknown as ReportRows;
  const lossReasons = (data?.losses.byReason ?? []) as unknown as ReportRows;
  const lossItems = (data?.losses.items ?? []) as unknown as ReportRows;
  const promoCampaigns = (data?.promotions.byCampaign ?? []) as unknown as ReportRows;
  const promoDestinations = (data?.promotions.byDestination ?? []) as unknown as ReportRows;
  const promoProducts = (data?.promotions.byProduct ?? []) as unknown as ReportRows;
  const promoItems = (data?.promotions.items ?? []) as unknown as ReportRows;
  const customerRows = (data?.customers.performance ?? []) as unknown as ReportRows;
  const auditRows = (data?.audit.items ?? []) as unknown as ReportRows;
  const reportTitle = NAV_ITEMS.find((item) => item.key === view)?.label ?? "Overview";
  const reportSubtitle = view === "overview" ? "A clear read on sales, stock and money owed." : `${reportTitle} across ${formatDate(range.fromDate, true)} – ${formatDate(range.toDate, true)}.`;
  const trendChart = <Panel title="Posted sales trend" eyebrow="Sales · GHS" action={<CsvButton rows={trendRows} columns={trendColumns} filename={file("posted-sales-trend")} range={rangeParams} dark={isDark} />}>
    {trendRows.length ? <div className="rb-chart rb-trend-chart"><ResponsiveContainer width="100%" height={286} debounce={0}><AreaChart data={trendRows} margin={{ left: 4, right: 14, top: 12, bottom: 0 }}>
      <defs><linearGradient id="redbrickSalesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CHART_COLORS.red} stopOpacity={0.3} /><stop offset="100%" stopColor={CHART_COLORS.red} stopOpacity={0.015} /></linearGradient></defs>
      <CartesianGrid strokeDasharray="3 5" stroke={isDark ? "rgba(255,255,255,.09)" : "#e8e1d8"} vertical={false} />
      <XAxis dataKey="date" tickFormatter={(value) => formatDate(value)} tick={{ fontSize: 11, fill: isDark ? "#a9b4b8" : "#777b7b" }} stroke={isDark ? "#53636a" : "#d8d0c6"} tickLine={false} axisLine={false} minTickGap={22} />
      <YAxis tickFormatter={(value) => Number(value).toLocaleString("en-GH", { notation: "compact" })} tick={{ fontSize: 11, fill: isDark ? "#a9b4b8" : "#777b7b" }} stroke="transparent" tickLine={false} axisLine={false} width={47} />
      <Tooltip isAnimationActive={false} cursor={{ fill: "rgba(70,70,70,.05)", stroke: "none" }} labelFormatter={(value) => formatDate(String(value), true)} formatter={(value: number) => [formatMoney(value, data?.currency), "Posted sales"]} contentStyle={{ borderRadius: 10, border: "1px solid #ded7cc", boxShadow: "0 10px 26px rgba(30,40,40,.12)", fontSize: 13 }} />
      <Area type="monotone" dataKey="sales" name="Posted sales" fill="url(#redbrickSalesFill)" stroke={CHART_COLORS.red} strokeWidth={2.5} activeDot={{ r: 4, fill: CHART_COLORS.red, stroke: isDark ? "#1c292d" : "#fff", strokeWidth: 2 }} isAnimationActive={false} />
    </AreaChart></ResponsiveContainer></div> : <EmptyState title="No posted sales in this period" detail="Posted invoice values will appear here. Returns are shown separately as credits." />}
  </Panel>;
  const trendPanel = <div className="space-y-4">{trendChart}{adjustmentPanel}<Panel title="Sales dimensions" eyebrow="Compare posted invoice values">
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      <Breakdown title="By customer" rows={salesCustomer} columns={[{ key: "customerName", label: "Customer" }, { key: "customerCode", label: "Code" }, { key: "sales", label: "Posted sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} labelKey="customerName" valueKey="sales" range={rangeParams} dark={isDark} filename={file("sales-by-customer")} />
      <Breakdown title="By product" rows={salesProduct} columns={[{ key: "productName", label: "Product" }, { key: "sku", label: "SKU" }, { key: "category", label: "Category" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "sales", label: "Posted sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} labelKey="productName" valueKey="sales" range={rangeParams} dark={isDark} filename={file("sales-by-product")} />
      <Breakdown title="By warehouse" rows={salesWarehouse} columns={[{ key: "warehouseName", label: "Warehouse" }, { key: "warehouseCode", label: "Code" }, { key: "sales", label: "Posted sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} labelKey="warehouseName" valueKey="sales" range={rangeParams} dark={isDark} filename={file("sales-by-warehouse")} />
      <Breakdown title="By category" rows={salesCategory} columns={[{ key: "category", label: "Category" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "sales", label: "Posted sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} labelKey="category" valueKey="sales" range={rangeParams} dark={isDark} filename={file("sales-by-category")} />
      <Breakdown title="By salesperson" rows={salesPeople} columns={[{ key: "salesperson", label: "Salesperson" }, { key: "sales", label: "Posted sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} labelKey="salesperson" valueKey="sales" range={rangeParams} dark={isDark} filename={file("sales-by-salesperson")} />
    </div>
  </Panel></div>;

  const reportContent = () => {
    if (!data) return null;
    switch (view) {
      case "sales": return <div className="space-y-4">{trendChart}{adjustmentPanel}<Panel title="Posted sales by dimension" eyebrow="All available breakdowns"><div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <ReportTablePanel title="Customers" rows={salesCustomer} columns={[{ key: "customerName", label: "Customer" }, { key: "customerCode", label: "Code" }, { key: "sales", label: "Sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} range={rangeParams} dark={isDark} filename={file("sales-by-customer")} />
        <ReportTablePanel title="Products" rows={salesProduct} columns={[{ key: "productName", label: "Product" }, { key: "sku", label: "SKU" }, { key: "category", label: "Category" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "sales", label: "Sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} range={rangeParams} dark={isDark} filename={file("sales-by-product")} />
        <ReportTablePanel title="Warehouses" rows={salesWarehouse} columns={[{ key: "warehouseName", label: "Warehouse" }, { key: "warehouseCode", label: "Code" }, { key: "sales", label: "Sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} range={rangeParams} dark={isDark} filename={file("sales-by-warehouse")} />
        <ReportTablePanel title="Categories" rows={salesCategory} columns={[{ key: "category", label: "Category" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "sales", label: "Sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} range={rangeParams} dark={isDark} filename={file("sales-by-category")} />
        <ReportTablePanel title="Salespeople" rows={salesPeople} columns={[{ key: "salesperson", label: "Salesperson" }, { key: "sales", label: "Sales", kind: "currency" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }]} range={rangeParams} dark={isDark} filename={file("sales-by-salesperson")} />
      </div></Panel></div>;
      case "receivables": return <div className="space-y-4"><div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Breakdown title="Balance by status" rows={receivableStatus} columns={[{ key: "status", label: "Status" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }, { key: "balance", label: "Outstanding balance", kind: "currency" }]} labelKey="status" valueKey="balance" range={rangeParams} dark={isDark} filename={file("receivables-by-status")} />
        <Panel title="Receivables at a glance"><div className="rb-note-cards"><div><span>Open invoice records</span><strong>{formatNumber(openInvoiceCount)}</strong></div><div><span>Opening balances included</span><strong>{data.receivables.includesOpeningBalances ? "Yes" : "No"}</strong></div><div><span>Balances as of</span><strong>{formatDate(data.asOfDate, true)}</strong></div></div><p className="rb-support-note">Customer balances include carried-forward opening balances. These balances do not imply historical receipt records.</p></Panel>
       </div><ReportTablePanel title="Open invoices" rows={receivableInvoices} columns={[{ key: "number", label: "Invoice" }, { key: "customerName", label: "Customer" }, { key: "customerCode", label: "Customer code" }, { key: "issueDate", label: "Issued", kind: "date" }, { key: "dueDate", label: "Due", kind: "date" }, { key: "status", label: "Status", kind: "status" }, { key: "total", label: "Invoice total", kind: "currency" }, { key: "amountPaid", label: "Paid", kind: "currency" }, { key: "creditedAmount", label: "Credits", kind: "currency" }, { key: "balance", label: "Balance", kind: "currency" }]} range={rangeParams} dark={isDark} filename={file("open-receivables-max-500")} totalCount={openInvoiceCount} capNote="Detail list capped at 500" emptyText="No open invoices" /></div>;
      case "inventory": return <div className="space-y-4"><div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Breakdown title="Stock value by warehouse" rows={inventoryWarehouse} columns={[{ key: "warehouseName", label: "Warehouse" }, { key: "warehouseCode", label: "Code" }, { key: "productCount", label: "Products", kind: "quantity" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "stockValue", label: "Known-cost value", kind: "currency" }]} labelKey="warehouseName" valueKey="stockValue" range={rangeParams} dark={isDark} filename={file("inventory-by-warehouse")} />
        <Panel title="Current stock position"><div className="rb-note-cards"><div><span>Products tracked</span><strong>{formatNumber(inventoryProducts.length)}</strong></div><div><span>Movement records</span><strong>{formatNumber(data.inventory.movementCount)}</strong></div><div><span>Valuation basis</span><strong>Known cost only</strong></div></div><p className="rb-support-note">Stock and receivable balances are current as of {formatDate(data.asOfDate, true)}. Seeded inventory with unknown cost remains zero-valued, not estimated from selling price.</p></Panel>
       </div><ReportTablePanel title="Product stock" rows={inventoryProducts} columns={[{ key: "productName", label: "Product" }, { key: "sku", label: "SKU" }, { key: "category", label: "Category" }, { key: "unit", label: "Unit" }, { key: "stockOnHand", label: "On hand", kind: "quantity" }, { key: "reorderLevel", label: "Reorder at", kind: "quantity" }, { key: "stockValue", label: "Known-cost value", kind: "currency" }, { key: "lowStock", label: "Low stock" }, { key: "outOfStock", label: "Out of stock" }]} range={rangeParams} dark={isDark} filename={file("inventory-products")} totalCount={inventoryProducts.length} />
      <ReportTablePanel title="Stock movements" rows={movements} columns={[{ key: "occurredAt", label: "Occurred", kind: "date" }, { key: "movementType", label: "Movement", kind: "status" }, { key: "productName", label: "Product" }, { key: "productSku", label: "SKU" }, { key: "warehouseName", label: "Warehouse" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "unitCost", label: "Unit cost", kind: "currency" }, { key: "reference", label: "Reference" }, { key: "reason", label: "Reason" }]} range={rangeParams} dark={isDark} filename={file("inventory-movements-max-500")} totalCount={data.inventory.movementCount} capNote="Detail list capped at 500" /></div>;
      case "returns": return <div className="space-y-4"><div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Breakdown title="Credits by reason" rows={returnsReason} columns={[{ key: "reason", label: "Reason" }, { key: "returnCount", label: "Returns", kind: "quantity" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "creditAmount", label: "Credit", kind: "currency" }]} labelKey="reason" valueKey="creditAmount" range={rangeParams} dark={isDark} filename={file("returns-by-reason")} />
        <Breakdown title="Returned items by disposition" rows={returnDisposition} columns={[{ key: "disposition", label: "Disposition" }, { key: "lineCount", label: "Lines", kind: "quantity" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "returnedValue", label: "Returned value", kind: "currency" }]} labelKey="disposition" valueKey="quantity" range={rangeParams} dark={isDark} filename={file("returns-by-disposition")} />
      </div><ReportTablePanel title="Return register" rows={returnItems} columns={[{ key: "returnDate", label: "Return date", kind: "date" }, { key: "number", label: "Return" }, { key: "customerName", label: "Customer" }, { key: "invoiceNumber", label: "Invoice" }, { key: "reason", label: "Reason" }, { key: "status", label: "Status", kind: "status" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "creditAmount", label: "Credit amount", kind: "currency" }]} range={rangeParams} dark={isDark} filename={file("returns-max-500")} totalCount={data.returns.totalCount} capNote="Detail list capped at 500" /></div>;
      case "losses": return <div className="space-y-4"><Breakdown title="Write-offs by reason" rows={lossReasons} columns={[{ key: "reason", label: "Reason" }, { key: "writeoffCount", label: "Write-offs", kind: "quantity" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "totalCost", label: "Posted cost", kind: "currency" }]} labelKey="reason" valueKey="totalCost" range={rangeParams} dark={isDark} filename={file("losses-by-reason")} />
        <ReportTablePanel title="Write-off register" rows={lossItems} columns={[{ key: "createdAt", label: "Created", kind: "date" }, { key: "number", label: "Write-off" }, { key: "warehouseName", label: "Warehouse" }, { key: "status", label: "Status", kind: "status" }, { key: "reason", label: "Reason" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "totalCost", label: "Posted cost", kind: "currency" }, { key: "requestedBy", label: "Requested by" }, { key: "approvedBy", label: "Approved by" }]} range={rangeParams} dark={isDark} filename={file("losses-max-500")} totalCount={data.losses.totalCount} capNote="Detail list capped at 500" /></div>;
      case "promotions": return <div className="space-y-4"><div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Breakdown title="Cost by campaign" rows={promoCampaigns} columns={[{ key: "campaignName", label: "Campaign" }, { key: "campaignCount", label: "Campaigns", kind: "quantity" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "totalCost", label: "Posted cost", kind: "currency" }]} labelKey="campaignName" valueKey="totalCost" range={rangeParams} dark={isDark} filename={file("promotions-by-campaign")} />
        <Breakdown title="Cost by destination" rows={promoDestinations} columns={[{ key: "destination", label: "Destination" }, { key: "distributionCount", label: "Distributions", kind: "quantity" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "totalCost", label: "Posted cost", kind: "currency" }]} labelKey="destination" valueKey="totalCost" range={rangeParams} dark={isDark} filename={file("promotions-by-destination")} />
        <Breakdown title="Cost by product" rows={promoProducts} columns={[{ key: "productName", label: "Product" }, { key: "productSku", label: "SKU" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "totalCost", label: "Posted cost", kind: "currency" }]} labelKey="productName" valueKey="totalCost" range={rangeParams} dark={isDark} filename={file("promotions-by-product")} />
        <Panel title="Promotion period" eyebrow="Applied date filter"><p className="rb-support-note rb-period-copy">Campaign, customer destination and product costs reflect the selected period. Inventory and receivable balances remain current as of {formatDate(data.asOfDate, true)}.</p></Panel>
      </div><ReportTablePanel title="Promotion register" rows={promoItems} columns={[{ key: "campaignDate", label: "Date", kind: "date" }, { key: "number", label: "Reference" }, { key: "campaignName", label: "Campaign" }, { key: "destination", label: "Destination" }, { key: "status", label: "Status", kind: "status" }, { key: "quantity", label: "Quantity", kind: "quantity" }, { key: "totalCost", label: "Posted cost", kind: "currency" }]} range={rangeParams} dark={isDark} filename={file("promotions-max-500")} totalCount={data.promotions.totalCount} capNote="Detail list capped at 500" /></div>;
      case "customers": return <div className="space-y-4"><Panel title="Customer performance" eyebrow="Purchase, payment and current balance"><div className="rb-customer-note"><Wallet size={16} /><span>Current balances include carried-forward opening balances. Opening balances do not have fabricated receipt history.</span></div><DataTable rows={customerRows} columns={[{ key: "customerName", label: "Customer" }, { key: "customerCode", label: "Code" }, { key: "category", label: "Category" }, { key: "status", label: "Status", kind: "status" }, { key: "invoiceCount", label: "Invoices", kind: "quantity" }, { key: "salesTotal", label: "Purchases", kind: "currency" }, { key: "receivedTotal", label: "Received", kind: "currency" }, { key: "currentBalance", label: "Current balance", kind: "currency" }, { key: "overdueBalance", label: "Overdue", kind: "currency" }]} range={rangeParams} dark={isDark} filename={file("customer-performance-max-500")} totalCount={data.customers.totalCount} capNote="Detail list capped at 500" /></Panel></div>;
      case "audit": return <div className="space-y-4"><Panel title="Audit trail" eyebrow="Recorded activity"><div className="rb-audit-callout"><Clock3 size={16} /><span>{data.audit.truncated ? "Showing the latest 250 activity records; earlier matching activity is omitted." : `${formatNumber(data.audit.totalCount)} activity records for this date range.`}</span></div><DataTable rows={auditRows} columns={[{ key: "createdAt", label: "When", kind: "date" }, { key: "actor", label: "Actor" }, { key: "action", label: "Action" }, { key: "entityType", label: "Record type" }, { key: "entityId", label: "Record ID" }]} range={rangeParams} dark={isDark} filename={file("Audit")} totalCount={data.audit.totalCount} capNote="Audit detail capped at 250" emptyText="No audit activity in this period" /></Panel></div>;
      default: return <>{kpiItems.length > 0 && <div className="rb-kpi-grid">{kpiItems.map((item) => <article className={`rb-kpi rb-kpi-${item.tone}`} key={item.label}><div className="rb-kpi-top"><span>{item.label}</span><item.icon size={16} /></div><strong>{item.value}</strong><small>{item.note}</small></article>)}</div>}
        <div className="rb-overview-grid">{trendPanel}<div className="rb-overview-aside">
          <Panel title="Receivables by status" eyebrow="Current outstanding" action={<CsvButton rows={receivableStatus} columns={[{ key: "status", label: "Status" }, { key: "invoiceCount", label: "Invoices" }, { key: "balance", label: "Outstanding balance" }]} filename={file("receivables-by-status")} range={rangeParams} dark={isDark} />}><BreakdownMini rows={receivableStatus} labelKey="status" amountKey="balance" countKey="invoiceCount" /></Panel>
          <Panel title="Stock watch" eyebrow={`As of ${formatDate(data.asOfDate, true)}`} action={<CsvButton rows={[{ metric: "Low stock", count: data.kpis.lowStockItems }, { metric: "Out of stock", count: data.kpis.outOfStockItems }]} columns={[{ key: "metric", label: "Stock status" }, { key: "count", label: "Products" }]} filename={file("stock-watch-current")} range={rangeParams} dark={isDark} />}><div className="rb-watch-stat"><span>Low stock</span><strong>{formatNumber(data.kpis.lowStockItems)}</strong></div><div className="rb-watch-stat"><span>Out of stock</span><strong>{formatNumber(data.kpis.outOfStockItems)}</strong></div><p className="rb-support-note">Valuation uses known cost only. Unknown seeded cost is not estimated.</p></Panel>
          <Panel title="Credits & posted costs" eyebrow="Separate from sales" action={<CsvButton rows={[{ metric: "Return credits", amount: data.kpis.returnCredits }, { metric: "Write-offs", amount: data.kpis.postedWriteoffCost }, { metric: "Promotions", amount: data.kpis.postedPromotionCost }]} columns={[{ key: "metric", label: "Type" }, { key: "amount", label: "Amount (GHS)" }]} filename={file("credits-and-posted-costs")} range={rangeParams} dark={isDark} />}><div className="rb-watch-stat"><span>Return credits</span><strong>{formatMoney(data.kpis.returnCredits, data.currency)}</strong></div><div className="rb-watch-stat"><span>Write-offs</span><strong>{formatMoney(data.kpis.postedWriteoffCost, data.currency)}</strong></div><div className="rb-watch-stat"><span>Promotions</span><strong>{formatMoney(data.kpis.postedPromotionCost, data.currency)}</strong></div></Panel>
        </div></div>
         <ReportTablePanel title="Open receivables" rows={receivableInvoices.slice(0, 8)} columns={[{ key: "number", label: "Invoice" }, { key: "customerName", label: "Customer" }, { key: "dueDate", label: "Due date", kind: "date" }, { key: "status", label: "Status", kind: "status" }, { key: "balance", label: "Open balance", kind: "currency" }]} range={rangeParams} dark={isDark} filename={file("open-receivables-max-500")} totalCount={openInvoiceCount} capNote="Current open invoices · list capped at 500" />
      </>;
    }
  };

  return <main className={`rb-reports min-h-[100dvh] ${isDark ? "rb-dark" : ""}`}>
    <div className="rb-report-shell">
      <header className="rb-report-header">
        <div className="rb-heading"><div className="rb-kicker"><span className="rb-live-dot" /> REDBRICK / OPERATIONS</div><h1>Reports<span className="rb-title-period">.</span></h1><p>{reportSubtitle}</p>
          <div className="rb-source-line"><span>DATA SOURCE</span><b>App DB</b><i />{lastRefreshed ? <span>Last refreshed {lastRefreshed}</span> : <span>Not refreshed yet</span>}</div>
        </div>
        <div className="rb-header-actions print:hidden">
          <div className="relative" ref={refreshMenuRef}>
            <div className="rb-refresh-split"><button type="button" onClick={() => query.refetch()} disabled={loading}><RefreshCw className={isSpinning ? "animate-spin" : ""} size={14} />Refresh</button><button type="button" onClick={() => setRefreshMenu((open) => !open)} aria-label="Refresh options"><ChevronDown size={14} /></button></div>
            {refreshMenu && <div className="rb-refresh-menu"><div className="rb-menu-title">Refresh settings</div><label className="rb-auto-row"><span><strong>Auto-refresh</strong><small>Off by default</small></span><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} /></label><div className="rb-menu-title">Interval</div>{REFRESH_OPTIONS.map((option) => <button type="button" key={option.ms} onClick={() => { setIntervalMs(option.ms); setRefreshMenu(false); }} className="rb-interval-option"><span>{option.label}</span>{intervalMs === option.ms && <Check size={14} />}</button>)}</div>}
          </div>
          <button type="button" className="rb-action-btn" onClick={() => window.print()} aria-label="Print or save as PDF" title="Print / Save as PDF"><Printer size={15} /><span>Print</span></button>
          <button type="button" className="rb-action-btn rb-theme-toggle" onClick={() => setIsDark((dark) => !dark)} aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"} title="Toggle dark mode">{isDark ? <Sun size={15} /> : <Moon size={15} />}</button>
        </div>
      </header>
      <section className="rb-filter-bar print:hidden">
        <div className="rb-date-fields">{dateInput("fromDate", "FROM")}{dateInput("toDate", "TO")}<button type="button" className="rb-apply-btn" onClick={applyCustom} disabled={draftRange.fromDate > draftRange.toDate}>Apply range</button></div>
        <div className="rb-presets"><span>QUICK RANGE</span><button onClick={() => choosePreset("7")}>7 days</button><button onClick={() => choosePreset("30")}>30 days</button><button onClick={() => choosePreset("90")}>90 days</button><button onClick={() => choosePreset("month")}>This month</button><button onClick={() => choosePreset("year")}>This year</button></div>
      </section>
      <nav className="rb-view-nav print:hidden" aria-label="Report views"><div className="rb-nav-caption"><Filter size={13} /> REPORT VIEW</div><div className="rb-nav-scroll">{NAV_ITEMS.map((item) => { const Icon = item.icon; return <button key={item.key} type="button" onClick={() => setView(item.key)} className={view === item.key ? "active" : ""}><Icon size={15} />{item.label}</button>; })}</div></nav>
      <div className="rb-content">
        {query.isError && !data ? <div className="rb-error"><span><AlertCircle size={19} /></span><div><strong>Reports could not be loaded</strong><p>Check your connection and try the selected date range again.</p></div><button type="button" onClick={() => query.refetch()}><RefreshCw size={14} />Retry</button></div> : loading && !data ? <div className="rb-loading"><div className="rb-skeleton rb-skeleton-title" /><div className="rb-skeleton-grid">{[0, 1, 2, 3].map((item) => <div className="rb-skeleton" key={item} />)}</div><div className="rb-skeleton rb-skeleton-chart" /><p>Loading your operating picture…</p></div> : data && <div className="rb-enter" key={view}>{reportContent()}</div>}
        {query.isError && data && <div className="rb-inline-error"><AlertCircle size={14} />Refresh failed. Showing the last successful data. <button onClick={() => query.refetch()}>Try again</button></div>}
      </div>
      <footer className="rb-report-footer"><span>MALO FOOD INDUSTRIES · GHS</span><span>Selected period: {formatDate(range.fromDate, true)} — {formatDate(range.toDate, true)}{data ? ` · balances as of ${formatDate(data.asOfDate, true)}` : ""}</span><span>Exports reflect the visible report data; bounded lists state their record cap.</span></footer>
    </div>
    <style>{`
      .rb-reports{--rb-bg:#f4f0e8;--rb-card:#fcfaf5;--rb-ink:#253b42;--rb-muted:#758085;--rb-line:#e4ddd2;--rb-red:#bd493b;--rb-teal:#327c71;--rb-gold:#b77d28;--rb-soft:#f0e7dc;background:var(--rb-bg);color:var(--rb-ink);font-family:var(--app-font-sans,Manrope,sans-serif);transition:background-color .2s,color .2s}
      .rb-reports.rb-dark{--rb-bg:#18262a;--rb-card:#203237;--rb-ink:#e8eeeb;--rb-muted:#a8b3b4;--rb-line:#35484b;--rb-soft:#2c4144}
      .rb-report-shell{max-width:1480px;margin:0 auto;padding:34px 32px 40px}
      .rb-report-header{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;padding-bottom:25px}
      .rb-kicker,.rb-source-line,.rb-nav-caption,.rb-presets>span{font-family:var(--app-font-mono,monospace);letter-spacing:.08em}
      .rb-kicker{font-size:10px;color:var(--rb-muted);display:flex;align-items:center;gap:8px}.rb-live-dot{height:7px;width:7px;background:var(--rb-teal);border-radius:50%;box-shadow:0 0 0 3px color-mix(in srgb,var(--rb-teal) 15%,transparent)}
      .rb-heading h1{font-size:36px;line-height:1.1;letter-spacing:-.055em;margin:12px 0 7px;font-weight:800}.rb-title-period{color:var(--rb-red)}.rb-heading>p{font-size:14px;color:var(--rb-muted);margin:0}
      .rb-source-line{display:flex;align-items:center;gap:9px;margin-top:14px;color:var(--rb-muted);font-size:10px;letter-spacing:.025em}.rb-source-line>span:first-child{font-size:9px;letter-spacing:.12em}.rb-source-line b{font-family:var(--app-font-sans,Manrope,sans-serif);font-size:11px;font-weight:700;color:var(--rb-teal);background:color-mix(in srgb,var(--rb-teal) 10%,transparent);padding:4px 8px;border-radius:4px}.rb-source-line i{width:3px;height:3px;background:var(--rb-muted);border-radius:100%}
      .rb-header-actions{display:flex;align-items:center;gap:8px;padding-top:13px}.rb-refresh-split,.rb-action-btn{height:34px;display:flex;align-items:center;background:var(--rb-card);border:1px solid var(--rb-line);border-radius:7px;color:var(--rb-ink);font-size:12px;box-shadow:0 1px 1px rgba(32,43,40,.025)}.rb-refresh-split{overflow:hidden}.rb-refresh-split button{height:100%;display:flex;align-items:center;gap:7px;padding:0 10px;color:inherit}.rb-refresh-split button+button{border-left:1px solid var(--rb-line);padding:0 8px}.rb-refresh-split button:hover,.rb-action-btn:hover{background:var(--rb-soft)}.rb-refresh-split button:disabled{opacity:.5}.rb-action-btn{gap:7px;padding:0 10px;transition:background .15s,color .15s}.rb-theme-toggle{width:34px;justify-content:center;padding:0}
      .rb-refresh-menu{position:absolute;z-index:30;right:0;top:42px;width:230px;padding:8px;background:var(--rb-card);border:1px solid var(--rb-line);border-radius:9px;box-shadow:0 16px 38px rgba(30,40,40,.17)}.rb-menu-title{font-family:var(--app-font-mono,monospace);font-size:9px;letter-spacing:.1em;color:var(--rb-muted);padding:7px 8px 5px;text-transform:uppercase}.rb-auto-row{display:flex;align-items:center;justify-content:space-between;padding:8px;border-bottom:1px solid var(--rb-line);margin-bottom:3px}.rb-auto-row span{display:grid;gap:2px}.rb-auto-row strong{font-size:12px}.rb-auto-row small{font-size:10px;color:var(--rb-muted)}.rb-auto-row input{accent-color:var(--rb-red);width:16px;height:16px}.rb-interval-option{display:flex;width:100%;align-items:center;justify-content:space-between;padding:8px;border-radius:5px;font-size:12px;color:var(--rb-ink);text-align:left}.rb-interval-option:hover{background:var(--rb-soft)}
      .rb-filter-bar{background:var(--rb-card);border:1px solid var(--rb-line);border-radius:9px;padding:13px 14px;margin-bottom:13px;display:flex;align-items:flex-end;justify-content:space-between;gap:18px;box-shadow:0 2px 8px rgba(49,49,37,.025)}
      .rb-date-fields{display:flex;align-items:flex-end;gap:9px}.rb-date-field{display:grid;gap:5px;width:174px}.rb-date-field>span:first-child{font:9px var(--app-font-mono,monospace);letter-spacing:.1em;color:var(--rb-muted)}.rb-date-input{display:flex;align-items:center;gap:7px;height:34px;border:1px solid var(--rb-line);border-radius:6px;padding:0 9px;color:var(--rb-muted);background:var(--rb-bg)}.rb-date-input input{width:100%;font:11px var(--app-font-mono,monospace);color:var(--rb-ink);background:transparent;outline:none}.rb-apply-btn{height:34px;background:var(--rb-ink);color:var(--rb-card);font-size:11px;font-weight:700;padding:0 14px;border-radius:6px;transition:opacity .15s}.rb-apply-btn:hover{opacity:.87}.rb-apply-btn:disabled{opacity:.35}
      .rb-presets{display:flex;align-items:center;gap:4px;flex-wrap:wrap}.rb-presets>span{font-size:9px;color:var(--rb-muted);margin-right:5px}.rb-presets button{font-size:10px;padding:7px 9px;border-radius:5px;color:var(--rb-muted);transition:background .15s,color .15s}.rb-presets button:hover{background:var(--rb-soft);color:var(--rb-ink)}
      .rb-view-nav{display:flex;align-items:center;gap:17px;border-bottom:1px solid var(--rb-line);padding:8px 0 0;margin-bottom:19px}.rb-nav-caption{font-size:9px;color:var(--rb-muted);display:flex;align-items:center;gap:6px;white-space:nowrap;padding-bottom:11px}.rb-nav-scroll{display:flex;gap:3px;overflow-x:auto;scrollbar-width:none}.rb-nav-scroll::-webkit-scrollbar{display:none}.rb-nav-scroll button{display:flex;align-items:center;gap:7px;padding:10px 11px 12px;color:var(--rb-muted);font-size:11px;white-space:nowrap;border-bottom:2px solid transparent;transition:color .15s,border .15s}.rb-nav-scroll button:hover{color:var(--rb-ink)}.rb-nav-scroll button.active{color:var(--rb-red);border-color:var(--rb-red);font-weight:700}
      .rb-content{min-height:350px}.rb-kpi-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}.rb-kpi{background:var(--rb-card);border:1px solid var(--rb-line);border-radius:8px;padding:15px 16px 13px;min-height:110px;position:relative;overflow:hidden}.rb-kpi:before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--rb-red)}.rb-kpi-teal:before{background:var(--rb-teal)}.rb-kpi-gold:before{background:var(--rb-gold)}.rb-kpi-ink:before{background:var(--rb-ink)}.rb-kpi-top{display:flex;align-items:center;justify-content:space-between;color:var(--rb-muted);font-size:11px}.rb-kpi-top svg{opacity:.75}.rb-kpi-red .rb-kpi-top svg{color:var(--rb-red)}.rb-kpi-teal .rb-kpi-top svg{color:var(--rb-teal)}.rb-kpi-gold .rb-kpi-top svg{color:var(--rb-gold)}.rb-kpi-ink .rb-kpi-top svg{color:var(--rb-ink)}.rb-kpi>strong{display:block;font-family:var(--app-font-mono,monospace);font-size:21px;letter-spacing:-.055em;margin-top:8px;line-height:1.1;color:var(--rb-ink);font-weight:500}.rb-kpi small{display:block;font-size:9px;color:var(--rb-muted);margin-top:7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .rb-overview-grid{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(265px,.75fr);gap:14px;margin-bottom:14px}.rb-overview-aside{display:flex;flex-direction:column;gap:12px}.rb-report-panel{background:var(--rb-card);border:1px solid var(--rb-line);border-radius:8px;padding:16px;min-width:0;box-shadow:0 2px 9px rgba(48,48,36,.025)}.rb-panel-head{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:13px}.rb-panel-head h2{font-size:13px;letter-spacing:-.015em;margin:0;font-weight:750}.rb-eyebrow{font:9px var(--app-font-mono,monospace);letter-spacing:.095em;color:var(--rb-muted);text-transform:uppercase;margin:0 0 4px}
      .rb-report-icon-btn{width:29px;height:29px;border:1px solid var(--rb-line);background:var(--rb-bg);border-radius:6px;display:grid;place-items:center;color:var(--rb-muted);flex:0 0 auto;transition:background .15s,color .15s}.rb-report-icon-btn:hover:not(:disabled){background:var(--rb-soft);color:var(--rb-red)}.rb-report-icon-btn:disabled{opacity:.38;cursor:not-allowed}
      .rb-chart{width:100%;min-width:0}.rb-trend-chart{margin-left:-5px}.rb-breakdown{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(160px,.8fr);gap:13px;align-items:center}.rb-breakdown-list{display:grid;gap:10px}.rb-breakdown-row{display:grid;grid-template-columns:7px minmax(0,1fr) auto;align-items:center;gap:7px;font-size:10px;color:var(--rb-muted)}.rb-breakdown-row strong{font-family:var(--app-font-mono,monospace);font-weight:500;color:var(--rb-ink);font-size:10px}.rb-dot{width:6px;height:6px;border-radius:2px}
      .rb-note-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.rb-note-cards>div{border:1px solid var(--rb-line);background:var(--rb-bg);border-radius:6px;padding:11px;display:grid;gap:8px}.rb-note-cards span{font-size:10px;color:var(--rb-muted)}.rb-note-cards strong{font-family:var(--app-font-mono,monospace);font-size:13px}.rb-support-note{font-size:11px;line-height:1.6;color:var(--rb-muted);margin:12px 0 0}.rb-period-copy{font-size:13px}.rb-watch-stat{display:flex;align-items:center;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--rb-line);font-size:11px;color:var(--rb-muted)}.rb-watch-stat:last-of-type{border:0}.rb-watch-stat strong{font:500 12px var(--app-font-mono,monospace);color:var(--rb-ink)}.rb-customer-note,.rb-audit-callout{display:flex;gap:9px;align-items:flex-start;padding:10px 12px;background:var(--rb-soft);border-radius:6px;margin-bottom:13px;font-size:11px;line-height:1.5;color:var(--rb-muted)}.rb-customer-note svg,.rb-audit-callout svg{color:var(--rb-teal);flex:0 0 auto;margin-top:1px}
      .rb-table-controls{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:9px}.rb-search{height:32px;display:flex;align-items:center;gap:8px;padding:0 9px;background:var(--rb-bg);border:1px solid var(--rb-line);border-radius:6px;color:var(--rb-muted);width:min(270px,100%)}.rb-search input{outline:0;background:transparent;width:100%;font-size:11px;color:var(--rb-ink)}.rb-search input::placeholder{color:var(--rb-muted)}.rb-cap-note{font:9px var(--app-font-mono,monospace);color:var(--rb-muted);white-space:nowrap}.rb-table-wrap{overflow:auto;border:1px solid var(--rb-line);border-radius:6px}.rb-table{border-collapse:collapse;width:100%;font-size:11px;text-align:left;white-space:nowrap}.rb-table th{padding:0 11px;height:35px;background:var(--rb-bg);border-bottom:1px solid var(--rb-line);color:var(--rb-muted);font:9px var(--app-font-mono,monospace);letter-spacing:.045em;text-transform:uppercase}.rb-table th button{display:flex;align-items:center;gap:5px;color:inherit;width:100%;text-align:left}.rb-table th button:hover{color:var(--rb-red)}.rb-table td{height:38px;padding:7px 11px;border-bottom:1px solid color-mix(in srgb,var(--rb-line) 70%,transparent);color:var(--rb-ink);max-width:310px;overflow:hidden;text-overflow:ellipsis}.rb-table tbody tr:last-child td{border-bottom:0}.rb-table tbody tr:hover{background:color-mix(in srgb,var(--rb-soft) 58%,transparent)}.rb-status{display:inline-flex;border:1px solid var(--rb-line);border-radius:99px;padding:3px 7px;font-size:9px;color:var(--rb-muted);background:var(--rb-bg)}.rb-table-foot{display:flex;align-items:center;justify-content:space-between;font-size:10px;color:var(--rb-muted);padding-top:9px}.rb-table-foot>div{display:flex;gap:5px}.rb-table-foot button{border:1px solid var(--rb-line);border-radius:5px;padding:5px 8px;font-size:10px;color:var(--rb-ink)}.rb-table-foot button:hover:not(:disabled){background:var(--rb-soft)}.rb-table-foot button:disabled{opacity:.4;cursor:not-allowed}
      .rb-empty{min-height:145px;border:1px dashed var(--rb-line);border-radius:7px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:20px;color:var(--rb-muted);gap:5px}.rb-empty-mark{width:35px;height:35px;border-radius:50%;background:var(--rb-soft);display:grid;place-items:center;color:var(--rb-red);margin-bottom:3px}.rb-empty strong{font-size:12px;color:var(--rb-ink)}.rb-empty>span:last-child{font-size:10px;max-width:310px}.rb-report-footer{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;border-top:1px solid var(--rb-line);margin-top:21px;padding-top:13px;color:var(--rb-muted);font:9px var(--app-font-mono,monospace)}
      .rb-error{display:flex;align-items:center;gap:12px;padding:17px;border:1px solid color-mix(in srgb,var(--rb-red) 35%,var(--rb-line));border-radius:8px;background:var(--rb-card)}.rb-error>span{color:var(--rb-red)}.rb-error strong{font-size:13px}.rb-error p{margin:4px 0 0;color:var(--rb-muted);font-size:11px}.rb-error>button{margin-left:auto;display:flex;align-items:center;gap:6px;background:var(--rb-red);color:#fff;border-radius:5px;padding:8px 11px;font-size:11px}.rb-inline-error{display:flex;align-items:center;gap:7px;padding:9px 12px;margin-top:12px;border-radius:6px;background:color-mix(in srgb,var(--rb-red) 10%,var(--rb-card));color:var(--rb-red);font-size:11px}.rb-inline-error button{text-decoration:underline;font-weight:700}.rb-loading{display:grid;gap:13px}.rb-loading>p{text-align:center;color:var(--rb-muted);font-size:11px}.rb-skeleton{height:112px;background:linear-gradient(100deg,var(--rb-soft),var(--rb-card),var(--rb-soft));background-size:220% 100%;animation:rbPulse 1.5s ease-in-out infinite;border-radius:8px;border:1px solid var(--rb-line)}.rb-skeleton-title{height:37px;width:25%}.rb-skeleton-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.rb-skeleton-chart{height:310px}@keyframes rbPulse{from{background-position:100% 0}to{background-position:-120% 0}}
      @media(max-width:1050px){.rb-report-shell{padding:26px 22px}.rb-filter-bar{align-items:flex-start;flex-direction:column}.rb-presets{width:100%}.rb-overview-grid{grid-template-columns:1fr}.rb-overview-aside{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.rb-kpi-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
      @media(max-width:700px){.rb-report-shell{padding:20px 14px 28px}.rb-report-header{display:block;padding-bottom:17px}.rb-heading h1{font-size:31px}.rb-header-actions{padding-top:15px}.rb-filter-bar{padding:11px}.rb-date-fields{width:100%;display:grid;grid-template-columns:1fr 1fr;align-items:end}.rb-date-field{width:auto}.rb-apply-btn{grid-column:1 / -1}.rb-presets{gap:2px}.rb-presets>span{width:100%;margin:0 0 3px}.rb-presets button{padding:7px}.rb-view-nav{display:block}.rb-nav-caption{padding:0 0 7px}.rb-nav-scroll{margin:0 -14px;padding:0 14px}.rb-kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.rb-kpi{padding:12px;min-height:103px}.rb-kpi>strong{font-size:17px}.rb-kpi small{font-size:8px}.rb-report-panel{padding:12px}.rb-overview-aside{grid-template-columns:1fr}.rb-breakdown{grid-template-columns:1fr}.rb-breakdown-list{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.rb-note-cards{grid-template-columns:1fr}.rb-table-controls{align-items:flex-start}.rb-cap-note{white-space:normal;text-align:right}.rb-report-footer{display:grid}.rb-skeleton-grid{grid-template-columns:repeat(2,1fr)}.rb-skeleton-title{width:50%}.rb-header-actions .rb-action-btn span{display:none}.rb-action-btn{width:34px;justify-content:center;padding:0}}
      @media print{.rb-reports{background:#fff!important;color:#202832!important}.rb-report-shell{max-width:none;padding:0}.rb-report-header{padding-bottom:12px}.rb-heading h1{font-size:26px}.rb-filter-bar,.rb-view-nav,.rb-header-actions,.rb-report-icon-btn,.rb-table-controls .rb-search,.rb-table-foot,.rb-inline-error{display:none!important}.rb-report-panel,.rb-kpi{background:#fff!important;break-inside:avoid;box-shadow:none;border-color:#d5d5d5}.rb-overview-grid{grid-template-columns:1fr 270px}.rb-kpi-grid{grid-template-columns:repeat(4,1fr)}.rb-table-wrap{overflow:visible}.rb-table{white-space:normal;font-size:9px}.rb-table th,.rb-table td{padding:5px}.rb-report-footer{color:#444}.rb-reports .rb-content{min-height:0}}
    `}</style>
  </main>;
}

function BreakdownMini({ rows, labelKey, amountKey, countKey }: { rows: ReportRows; labelKey: string; amountKey: string; countKey: string }) {
  return rows.length ? <div className="space-y-1">{rows.map((row, index) => <div className="rb-watch-stat" key={`${String(row[labelKey])}-${index}`}><span className="truncate pr-2">{String(row[labelKey] ?? "—")} <small>· {formatNumber(row[countKey])} invoices</small></span><strong>{formatMoney(row[amountKey])}</strong></div>)}</div> : <EmptyState title="No receivables" detail="There are no outstanding balances for this period." />;
}
