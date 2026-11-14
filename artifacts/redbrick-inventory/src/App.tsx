import { lazy, Suspense, useEffect, useMemo, useState, type ButtonHTMLAttributes, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { ClerkProvider, SignIn, SignUp, useUser } from '@clerk/react';
import { shadcn } from '@clerk/themes';
import { MutationCache, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { AuthProvider, useMaloAuth } from '@/auth/AuthProvider';
import { ClerkLoadStatus } from '@/auth/ClerkLoadStatus';
import { AppLoadingScreen } from '@/components/AppLoadingScreen';
import { WorkspaceAccessGate } from '@/auth/WorkspaceAccessGate';
import { ModulePageGate } from '@/auth/ModulePageGate';
import { canOpenPage, canUseModule } from '@/auth/module-access';
import { useWorkflowCustomers, useWorkflowProducts, useWorkflowWarehouses } from '@/hooks/useWorkflowLookups';
import { ModuleAccessPicker } from '@/components/ModuleAccessPicker';
import { searchReturnRecords } from '@/lib/returnSearch';
import type { WorkspaceModule } from '@workspace/api-client-react';
import { getClerkPublishableKey } from '@/auth/clerk-config';
import { WorkspaceMemberRolesPanel } from '@/components/WorkspaceMemberRolesPanel';
import { BUSINESS_NAME, maloLogo } from '@/lib/brand';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowDownLeft,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Bell,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Clock3,
  CreditCard,
  FileBarChart,
  FilePlus2,
  FileText,
  Filter,
  HelpCircle,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  Package,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Store,
  Truck,
  Trash2,
  Undo2,
  Users,
  Warehouse as WarehouseIcon,
  X,
  CheckCircle2,
} from 'lucide-react';
import {
  getGetInventorySummaryQueryKey,
  getGetDashboardActivityQueryKey,
  getGetDashboardSalesTrendQueryKey,
  getGetDashboardSummaryQueryKey,
  getGetInvoiceQueryKey,
  getGetTenantContextQueryKey,
  getGetTenantSettingsQueryKey,
  getHealthCheckQueryKey,
  getListCustomersQueryKey,
  getListCreditNotesQueryKey,
  getListCustomerReturnsQueryKey,
  getListInventoryBalancesQueryKey,
  getListInventoryMovementsQueryKey,
  getListInvoicesQueryKey,
  getListPaymentsQueryKey,
  getListProductsQueryKey,
  getListTenantMembersQueryKey,
  getListWarehousesQueryKey,
  useCreateInventoryMovement,
  useCreateTenantInvitation,
  useCreateCustomer,
  useCreateProduct,
  useCreateWarehouse,
  useCreateInvoice,
  useDeleteInvoiceDraft,
  useDeleteWarehouse,
  useUpdateCustomer,
  useUpdateInvoiceDraft,
  useUpdateProduct,
  useUpdateWarehouse,
  useDeleteProduct,
  useGetDashboardActivity,
  useGetDashboardSalesTrend,
  useGetDashboardSummary,
  useGetInvoice,
  useGetTenantContext,
  useGetTenantSettings,
  useHealthCheck,
  useGetInventorySummary,
  useListInventoryBalances,
  useListInventoryMovements,
  useListInvoices,
  useListCustomers,
  useListCreditNotes,
  useListCustomerReturns,
  useListProducts,
  useListPayments,
  useListWarehouses,
  usePostInvoice,
  useUpdateTenantSettings,
  type CreditNote,
  type Payment,
  type Warehouse,
  getGetTenantTeamQueryKey,
  useGetTenantTeam,
  useRemoveTenantMember,
  useRevokeTenantInvitation,
  type TenantTeamMember,
} from '@workspace/api-client-react';
import { Link, Redirect, Route, Router as WouterRouter, Switch, useLocation } from 'wouter';
import NotFound from '@/pages/not-found';
import { invoiceDraftTotal } from '@/finance/money';

const ReportsPage = lazy(() => import('@/reports/ReportsPage'));
const CreditNotesPage = lazy(() => import('@/finance/FinancePages').then((m) => ({ default: m.CreditNotesPage })));
const PaymentsPage = lazy(() => import('@/finance/FinancePages').then((m) => ({ default: m.PaymentsPage })));
const InvoiceDocumentModal = lazy(() => import('@/finance/FinancePages').then((m) => ({ default: m.InvoiceDocumentModal })));
const CreditNoteDocumentModal = lazy(() => import('@/finance/FinancePages').then((m) => ({ default: m.CreditNoteDocumentModal })));
const SearchPaymentReceiptModal = lazy(() => import('@/finance/FinancePages').then((m) => ({ default: m.SearchPaymentReceiptModal })));
const PromotionsPage = lazy(() => import('@/exceptions/ExceptionPages').then((m) => ({ default: m.PromotionsPage })));
const ReturnsPage = lazy(() => import('@/exceptions/ExceptionPages').then((m) => ({ default: m.ReturnsPage })));
const WriteoffsPage = lazy(() => import('@/exceptions/ExceptionPages').then((m) => ({ default: m.WriteoffsPage })));

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: (query) =>
        String(query.queryKey[0]).includes('/module-lookups/') });
    },
  }),
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const clerkPubKey = getClerkPublishableKey(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

function stripBase(path: string) {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || '/'
    : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: new URL(maloLogo, window.location.origin).toString(),
  },
  variables: {
    colorPrimary: '#d83f43',
    colorForeground: '#1b2638',
    colorMutedForeground: '#68758a',
    colorDanger: '#b42318',
    colorBackground: '#fffefa',
    colorInput: '#ffffff',
    colorInputForeground: '#1b2638',
    colorNeutral: '#1b2638',
    fontFamily: 'Manrope, ui-sans-serif, system-ui, sans-serif',
    borderRadius: '0.75rem',
  },
  elements: {
    rootBox: 'w-full min-w-0 max-w-full flex justify-center',
    cardBox: 'bg-[#fffefa] rounded-2xl w-full min-w-0 max-w-[440px] overflow-hidden shadow-none',
    card: '!w-full !min-w-0 !max-w-full !px-5 sm:!px-10 !shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'font-extrabold tracking-tight text-[#1b2638]',
    headerSubtitle: 'text-[#68758a]',
    socialButtonsBlockButtonText: 'font-semibold text-[#1b2638]',
    formFieldLabel: 'font-semibold text-[#1b2638]',
    footerActionLink: 'font-semibold text-[#b4232a]',
    footerActionText: 'text-[#68758a]',
    dividerText: 'text-[#68758a]',
    identityPreviewEditButton: 'font-semibold text-[#b4232a]',
    formFieldSuccessText: 'text-emerald-700',
    alertText: 'text-red-800',
    logoBox: 'mb-2',
    logoImage: 'max-h-12 object-contain',
    socialButtonsBlockButton: 'border-[#e6e1d8] bg-white',
    formButtonPrimary: 'font-bold shadow-none',
    formFieldInput: 'border-[#e6e1d8] bg-white text-[#1b2638]',
    footerAction: 'hidden',
    dividerLine: 'bg-[#e6e1d8]',
    alert: 'border-red-200 bg-red-50',
    otpCodeFieldInput: 'border-[#e6e1d8] bg-white text-[#1b2638]',
    formFieldRow: 'text-[#1b2638]',
    main: 'text-[#1b2638]',
  },
};

const navGroups = [
  {
    label: 'Operate',
    items: [
      { href: '/workspace', label: 'Overview', icon: LayoutDashboard },
      { href: '/inventory', label: 'Inventory', icon: Boxes },
      { href: '/invoices', label: 'Invoices', icon: FileText },
      { href: '/credit-notes', label: 'Credit notes', icon: ReceiptText },
      { href: '/payments', label: 'Payments', icon: CreditCard },
    ],
  },
  {
    label: 'Manage',
    items: [
      { href: '/customers', label: 'Customers', icon: Users },
      { href: '/products', label: 'Products', icon: Package },
      { href: '/warehouses', label: 'Warehouses', icon: WarehouseIcon },
      { href: '/returns', label: 'Returns', icon: Undo2 },
      { href: '/writeoffs', label: 'Write-offs', icon: ArrowDownLeft },
      { href: '/promotions', label: 'Marketing', icon: Store },
    ],
  },
];

const formatMoney = (value: number | null | undefined, _currency = 'GHS') =>
  new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', maximumFractionDigits: 0 }).format(value ?? 0);
const formatMoneyExact = (value: number | null | undefined, _currency = 'GHS') =>
  new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value ?? 0);

const formatDate = (value: string | undefined) =>
  value
    ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(
        new Date(value),
      )
    : '—';

function LogoMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5" data-testid="brand-malo">
      <img src={maloLogo} alt="MALO logo" className={compact ? "h-9 w-20 object-contain" : "h-10 w-24 object-contain"} />
    </div>
  );
}

function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`rb-shimmer rounded-md ${className}`} aria-hidden="true" />;
}

function QueryError({ message = 'We could not load this workspace.' }: { message?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive" data-testid="status-query-error">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p className="font-semibold">{message}</p>
        <p className="mt-1 text-destructive/75">Check the connection and try refreshing this view.</p>
      </div>
    </div>
  );
}

function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col justify-between gap-5 md:flex-row md:items-end">
      <div>
        <div className="mb-2 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-primary">{eyebrow}</div>
        <h1 className="text-[28px] font-extrabold tracking-[-0.055em] text-foreground md:text-[34px]" data-testid="text-page-title">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-6 text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

function Button({
  children,
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  const variants = {
    primary: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
    secondary: 'border border-border bg-card text-foreground hover:bg-muted',
    ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
    danger: 'border border-destructive/25 bg-destructive/5 text-destructive hover:bg-destructive/10',
  };
  return (
    <button
      {...props}
      className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-[12px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <input
        {...props}
        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-[13px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-primary/10"
      />
    </label>
  );
}

function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-foreground/30 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" role="dialog" aria-modal="true">
      <div className="rb-enter max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-card p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold tracking-[-0.04em]">{title}</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close dialog" data-testid="button-close-dialog">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AppShell({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const { signOut } = useMaloAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);
  const [viewCreditNote, setViewCreditNote] = useState<CreditNote | null>(null);
  const [viewPayment, setViewPayment] = useState<Payment | null>(null);
  const tenant = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const accessUser = tenant.data?.currentUser;
  useEffect(() => {
    if (!canUseModule(accessUser, 'invoices')) setViewInvoiceId(null);
    if (!canUseModule(accessUser, 'credit-notes')) setViewCreditNote(null);
    if (!canUseModule(accessUser, 'payments')) setViewPayment(null);
  }, [accessUser]);
  const health = useHealthCheck({ query: { queryKey: getHealthCheckQueryKey(), retry: false } });
  const searchEnabled = globalSearch.trim().length >= 2;
  const searchCustomers = useListCustomers({
    query: { queryKey: getListCustomersQueryKey(), enabled: searchEnabled && canUseModule(accessUser, 'customers') },
  });
  const searchInvoices = useListInvoices({
    query: { queryKey: getListInvoicesQueryKey(), enabled: searchEnabled && canUseModule(accessUser, 'invoices') },
  });
  const searchCreditNotes = useListCreditNotes(undefined, {
    query: { queryKey: getListCreditNotesQueryKey(undefined), enabled: searchEnabled && canUseModule(accessUser, 'credit-notes') },
  });
  const searchPayments = useListPayments(undefined, {
    query: { queryKey: getListPaymentsQueryKey(undefined), enabled: searchEnabled && canUseModule(accessUser, 'payments') },
  });
  const searchReturns = useListCustomerReturns({
    query: { queryKey: getListCustomerReturnsQueryKey(), enabled: searchEnabled && canUseModule(accessUser, 'returns') },
  });
  const searchTerm = globalSearch.trim().toLocaleLowerCase();
  const searchResults = useMemo(() => {
    if (searchTerm.length < 2) return [];
    const includes = (value: string | null | undefined) => (value ?? '').toLocaleLowerCase().includes(searchTerm);
    return [
      ...(canUseModule(accessUser, 'customers') ? searchCustomers.data ?? [] : []).filter((item) =>
        [item.code, item.name, item.email, item.phone].some(includes),
      ).slice(0, 3).map((customer) => ({ type: 'customer' as const, customer })),
      ...(canUseModule(accessUser, 'invoices') ? searchInvoices.data ?? [] : []).filter((item) =>
        [item.number, item.customerName, item.warehouseName].some(includes),
      ).slice(0, 4).map((invoice) => ({ type: 'invoice' as const, invoice })),
      ...(canUseModule(accessUser, 'credit-notes') ? searchCreditNotes.data ?? [] : []).filter((item) =>
        [item.number, item.customerName, item.reason].some(includes),
      ).slice(0, 4).map((creditNote) => ({ type: 'credit-note' as const, creditNote })),
      ...(canUseModule(accessUser, 'returns') ? searchReturnRecords(searchReturns.data ?? [], searchTerm) : [])
        .map(({ record, matchingItem }) => ({ type: 'return' as const, record, matchingItem })),
      ...(canUseModule(accessUser, 'payments') ? searchPayments.data ?? [] : []).filter((item) =>
        [item.number, item.customerName, item.reference].some(includes),
      ).slice(0, 4).map((payment) => ({ type: 'payment' as const, payment })),
    ];
  }, [searchTerm, searchCustomers.data, searchInvoices.data, searchCreditNotes.data, searchPayments.data, searchReturns.data, accessUser]);
  const searchLoading = (canUseModule(accessUser, 'customers') && searchCustomers.isFetching)
    || (canUseModule(accessUser, 'invoices') && searchInvoices.isFetching)
    || (canUseModule(accessUser, 'credit-notes') && searchCreditNotes.isFetching)
    || (canUseModule(accessUser, 'payments') && searchPayments.isFetching)
    || (canUseModule(accessUser, 'returns') && searchReturns.isFetching);
  const searchFailed = (canUseModule(accessUser, 'customers') && searchCustomers.isError)
    || (canUseModule(accessUser, 'invoices') && searchInvoices.isError)
    || (canUseModule(accessUser, 'credit-notes') && searchCreditNotes.isError)
    || (canUseModule(accessUser, 'payments') && searchPayments.isError)
    || (canUseModule(accessUser, 'returns') && searchReturns.isError);
  const closeGlobalSearch = () => {
    setGlobalSearch('');
    setGlobalSearchOpen(false);
  };
  const openGlobalResult = (result: (typeof searchResults)[number]) => {
    closeGlobalSearch();
    if (result.type === 'customer') {
      setLocation(canUseModule(accessUser, 'payments') ? `/payments?customerId=${encodeURIComponent(result.customer.id)}` : '/customers');
    } else if (result.type === 'invoice') {
      setViewInvoiceId(result.invoice.id);
    } else if (result.type === 'credit-note') {
      setViewCreditNote(result.creditNote);
    } else if (result.type === 'return') {
      setLocation(`/returns?returnId=${encodeURIComponent(result.record.id)}`);
    } else {
      setViewPayment(result.payment);
    }
  };
  const context = tenant.data;
  const initials = context?.currentUser?.name
    ?.split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() ?? 'OP';

  const closeMobile = () => setMobileOpen(false);

  return (
    <div className="rb-noise min-h-[100dvh] bg-background text-foreground">
      <div className={`fixed inset-0 z-20 bg-foreground/25 transition-opacity md:hidden ${mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={closeMobile} />
      <aside className={`fixed inset-y-0 left-0 z-30 flex w-[248px] flex-col border-r border-sidebar-border bg-sidebar px-3 py-4 transition-transform duration-200 md:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="mb-8 flex items-center justify-between px-2">
          <LogoMark />
          <button onClick={closeMobile} className="rounded-lg p-1.5 text-sidebar-foreground/50 hover:bg-sidebar-accent md:hidden" aria-label="Close navigation" data-testid="button-close-navigation">
            <X className="h-4 w-4" />
          </button>
        </div>
        <nav className="flex-1 space-y-6 overflow-y-auto" aria-label="Primary navigation">
          {navGroups.filter((group) => group.items.some((item) => canOpenPage(accessUser, item.href))).map((group) => (
            <div key={group.label}>
              <div className="mb-2 px-3 font-mono text-[9px] font-medium uppercase tracking-[0.2em] text-sidebar-foreground/35">{group.label}</div>
              <div className="space-y-0.5">
                {group.items.filter((item) => canOpenPage(accessUser, item.href)).map((item) => {
                  const active = location === item.href;
                  const Icon = item.icon;
                  return (
                    <Link
                      href={item.href}
                      key={item.href}
                      onClick={closeMobile}
                      data-testid={`link-nav-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                      className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12px] font-semibold transition-colors ${active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-foreground'}`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-primary-foreground' : 'text-sidebar-foreground/45 group-hover:text-sidebar-foreground'}`} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
          {canUseModule(accessUser, 'reports') && <div>
            <div className="mb-2 px-3 font-mono text-[9px] font-medium uppercase tracking-[0.2em] text-sidebar-foreground/35">Insights</div>
            <Link href="/reports" onClick={closeMobile} data-testid="link-nav-reports" className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12px] font-semibold transition-colors ${location === '/reports' ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-foreground'}`}>
              <BarChart3 className="h-4 w-4" /> Reports
            </Link>
          </div>}
        </nav>
        <div className="mt-5 space-y-1 border-t border-sidebar-border pt-4">
          {(context?.currentUser.role === 'Tenant Owner' || context?.currentUser.role === 'Workspace Admin') && (
            <Link href="/settings" onClick={closeMobile} data-testid="link-nav-settings" className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12px] font-semibold ${location === '/settings' ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground'}`}>
              <Settings className="h-4 w-4" /> Settings
            </Link>
          )}
          <button onClick={() => void signOut().then(() => setLocation('/sign-in')).catch(() => setLocation('/sign-in'))} data-testid="button-sign-out" className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[12px] font-semibold text-sidebar-foreground/50 hover:bg-sidebar-accent hover:text-sidebar-foreground">
            <ArrowUpRight className="h-4 w-4 rotate-180" /> Sign out
          </button>
          <div className="mt-3 flex items-center gap-2.5 px-3 pt-2">
            <div className="grid h-7 w-7 place-items-center rounded-full bg-[#f6b24c] text-[10px] font-extrabold text-[#4b3421]" data-testid="avatar-current-user">{initials}</div>
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold text-sidebar-foreground/85">{context?.currentUser?.name ?? 'Operations user'}</div>
              <div className="truncate text-[10px] text-sidebar-foreground/40">{context?.currentUser?.role ?? 'Operator'}</div>
            </div>
          </div>
        </div>
      </aside>
      <div className="md:pl-[248px]">
        <header className="sticky top-0 z-10 flex h-[68px] items-center justify-between border-b border-border/80 bg-background/90 px-4 backdrop-blur-md sm:px-7">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted md:hidden" aria-label="Open navigation" data-testid="button-open-navigation">
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 text-[11px] text-muted-foreground sm:flex">
              <span className="font-mono uppercase tracking-[0.12em] text-muted-foreground/60">Workspace</span>
              <ChevronRight className="h-3 w-3" />
              <span className="font-semibold text-foreground">{location === '/workspace' ? 'Overview' : location.slice(1).replace('-', ' ')}</span>
            </div>
          </div>
          <div className="flex min-w-0 flex-1 justify-center px-2 sm:px-4 lg:px-6">
            <div className="relative w-full max-w-[360px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/70" />
              <input
                type="search"
                placeholder="Search customers, returns or documents..."
                className="h-9 w-full rounded-full border border-border bg-card pl-9 pr-3 text-[10px] outline-none placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/10"
                aria-label="Search customers, returns and documents"
                aria-autocomplete="list"
                aria-expanded={globalSearchOpen && searchEnabled}
                aria-controls="global-search-results"
                data-testid="input-global-search"
                value={globalSearch}
                onFocus={() => setGlobalSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setGlobalSearchOpen(false), 120)}
                onChange={(event) => { setGlobalSearch(event.target.value); setGlobalSearchOpen(true); }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setGlobalSearchOpen(false);
                  if (event.key === 'Enter' && searchResults[0]) {
                    event.preventDefault();
                    openGlobalResult(searchResults[0]);
                  }
                }}
              />
              {globalSearchOpen && searchEnabled && <div id="global-search-results" role="listbox" aria-label="Search results" className="absolute left-0 right-0 top-11 z-40 max-h-[min(70vh,520px)] overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-xl">
                {searchLoading && <div className="px-3 py-3 text-[11px] text-muted-foreground">Searching customers, returns and documents…</div>}
                {!searchLoading && searchFailed && <div className="flex items-center justify-between gap-3 px-3 py-2 text-[10px] text-destructive">
                  <p>Some document types could not be searched.</p>
                  <button type="button" className="shrink-0 font-bold underline" onMouseDown={(event) => event.preventDefault()} onClick={() => {
                    if (canUseModule(accessUser, 'customers')) void searchCustomers.refetch();
                    if (canUseModule(accessUser, 'invoices')) void searchInvoices.refetch();
                    if (canUseModule(accessUser, 'credit-notes')) void searchCreditNotes.refetch();
                    if (canUseModule(accessUser, 'payments')) void searchPayments.refetch();
                    if (canUseModule(accessUser, 'returns')) void searchReturns.refetch();
                  }}>Retry search</button>
                </div>}
                {!searchLoading && searchResults.length === 0 && <div className="px-3 py-3 text-[11px] text-muted-foreground">No customers, return items or document references match “{globalSearch.trim()}”.</div>}
                {!searchLoading && searchResults.map((result) => {
                  const isCustomer = result.type === 'customer';
                  const title = isCustomer ? result.customer.name
                    : result.type === 'invoice' ? result.invoice.number
                      : result.type === 'credit-note' ? result.creditNote.number
                        : result.type === 'payment' ? result.payment.number : result.record.number;
                  const subtitle = isCustomer ? `${result.customer.code} · Open account statement`
                    : result.type === 'invoice' ? `Invoice · ${result.invoice.customerName}`
                      : result.type === 'credit-note' ? `Credit note · ${result.creditNote.customerName}`
                        : result.type === 'payment' ? `Payment receipt · ${result.payment.customerName}`
                          : `Return · ${result.record.customerName} · Invoice ${result.record.invoiceNumber}${result.matchingItem ? ` · Item: ${result.matchingItem}` : ''}`;
                  const key = isCustomer ? `customer-${result.customer.id}`
                    : result.type === 'invoice' ? `invoice-${result.invoice.id}`
                      : result.type === 'credit-note' ? `credit-note-${result.creditNote.id}`
                        : result.type === 'payment' ? `payment-${result.payment.id}` : `return-${result.record.id}`;
                  return <button key={key} type="button" role="option" aria-selected="false" onMouseDown={(event) => event.preventDefault()} onClick={() => openGlobalResult(result)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted">
                    <span className="min-w-0"><span className="block truncate text-[11px] font-bold">{title}</span><span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{subtitle}</span></span>
                    <span className="shrink-0 rounded-full bg-secondary px-2 py-1 text-[8px] font-bold uppercase tracking-wide text-secondary-foreground">{isCustomer ? 'Customer' : result.type === 'credit-note' ? 'Credit note' : result.type === 'payment' ? 'Receipt' : result.type === 'return' ? 'Return' : 'Invoice'}</span>
                  </button>;
                })}
              </div>}
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold sm:flex ${health.isError ? 'border-destructive/20 bg-destructive/5 text-destructive' : 'border-accent/20 bg-accent/5 text-accent'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${health.isError ? 'bg-destructive' : 'bg-accent'}`} />
              {health.isError ? 'Offline' : 'Live'}
            </div>
            <button onClick={() => setNotificationsOpen((open) => !open)} className="relative rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="View notifications" data-testid="button-notifications">
              <Bell className="h-[17px] w-[17px]" />
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary" />
            </button>
            {notificationsOpen && <div className="absolute right-16 top-14 w-64 rounded-xl border border-border bg-card p-4 shadow-lg" data-testid="popover-notifications"><div className="flex items-center justify-between"><span className="text-xs font-extrabold">Notifications</span><button onClick={() => setNotificationsOpen(false)} className="text-muted-foreground hover:text-foreground" aria-label="Close notifications" data-testid="button-close-notifications"><X className="h-3.5 w-3.5" /></button></div><p className="mt-3 text-[11px] leading-5 text-muted-foreground">You are all caught up. New operational alerts will appear here.</p></div>}
            <Link href="/settings" className="grid h-8 w-8 place-items-center rounded-full bg-secondary text-[10px] font-extrabold text-secondary-foreground" data-testid="link-user-settings">{initials}</Link>
          </div>
        </header>
        <main className="mx-auto max-w-[1500px] px-4 py-7 sm:px-7 lg:px-9">{children}</main>
      </div>
      {viewInvoiceId && <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-background/90"><AppLoadingScreen compact message="Preparing your invoice…" /></div>}><InvoiceDocumentModal invoiceId={viewInvoiceId} onClose={() => setViewInvoiceId(null)} /></Suspense>}
      {viewCreditNote && <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-background/90"><AppLoadingScreen compact message="Preparing your credit note…" /></div>}><CreditNoteDocumentModal note={viewCreditNote} onClose={() => setViewCreditNote(null)} /></Suspense>}
      {viewPayment && <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-background/90"><AppLoadingScreen compact message="Preparing your receipt…" /></div>}><SearchPaymentReceiptModal payment={viewPayment} onClose={() => setViewPayment(null)} /></Suspense>}
    </div>
  );
}

function MetricCard({ label, value, detail, icon: Icon, tone = 'red', loading = false }: { label: string; value: string; detail: string; icon: typeof Activity; tone?: 'red' | 'amber' | 'teal' | 'navy'; loading?: boolean }) {
  const colors = { red: 'bg-primary/10 text-primary', amber: 'bg-[#f6b24c]/20 text-[#9a651f]', teal: 'bg-accent/10 text-accent', navy: 'bg-secondary text-secondary-foreground' };
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-xs transition-shadow hover:shadow-sm" data-testid={`card-metric-${label.toLowerCase().replace(/\s+/g, '-')}`}>
      <div className="flex items-start justify-between">
        <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
        <div className={`grid h-8 w-8 place-items-center rounded-lg ${colors[tone]}`}><Icon className="h-4 w-4" /></div>
      </div>
      {loading ? <Skeleton className="mt-4 h-8 w-28" /> : <div className="mt-4 text-[25px] font-extrabold tracking-[-0.06em]" data-testid={`text-metric-${label.toLowerCase().replace(/\s+/g, '-')}`}>{value}</div>}
      <div className="mt-1 text-[11px] text-muted-foreground">{detail}</div>
    </div>
  );
}

type DashboardDatePreset = 'today' | 'yesterday' | 'last7days';
const dashboardDateLabels: Record<DashboardDatePreset, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  last7days: 'Last 7 days',
};

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dashboardDateRange(preset: DashboardDatePreset, now = new Date()) {
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const from = new Date(to);
  if (preset === 'yesterday') {
    from.setDate(from.getDate() - 1);
    to.setDate(to.getDate() - 1);
  } else if (preset === 'last7days') {
    from.setDate(from.getDate() - 6);
  }
  return { fromDate: localDateKey(from), toDate: localDateKey(to) };
}

function DashboardPage() {
  const summary = useGetDashboardSummary({ query: { queryKey: getGetDashboardSummaryQueryKey() } });
  const activity = useGetDashboardActivity({ query: { queryKey: getGetDashboardActivityQueryKey() } });
  const products = useWorkflowProducts();
  const tenant = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const { user: authUser } = useMaloAuth();
  const queryClient = useQueryClient();
  const [currentHour, setCurrentHour] = useState(() => new Date().getHours());
  const [datePreset, setDatePreset] = useState<DashboardDatePreset>('today');
  const dateRange = useMemo(() => dashboardDateRange(datePreset), [datePreset, currentHour]);
  const salesTrend = useGetDashboardSalesTrend(dateRange, {
    query: { queryKey: getGetDashboardSalesTrendQueryKey(dateRange), staleTime: 60_000 },
  });
  const currency = tenant.data?.currency ?? 'GHS';
  const data = summary.data;
  const greeting = currentHour < 12 ? 'Good morning' : currentHour < 17 ? 'Good afternoon' : 'Good evening';
  const profileName = tenant.data?.currentUser?.name.trim();
  const profileFirstName = profileName && profileName.toLowerCase() !== 'workspace member'
    ? profileName.split(/\s+/)[0]
    : '';
  const authFirstName = authUser?.firstName?.trim() ?? '';
  const authFullName = authUser?.fullName?.trim() ?? '';
  const firstName = authFirstName
    || authFullName.split(/\s+/)[0]
    || profileFirstName;
  const recentInvoices = activity.data?.filter((item) => item.type === 'invoice').slice(0, 4) ?? [];
  useEffect(() => {
    const syncLocalHour = () => setCurrentHour(new Date().getHours());
    syncLocalHour();
    const interval = window.setInterval(syncLocalHour, 60_000);
    return () => window.clearInterval(interval);
  }, []);
  const chartBars = useMemo(() => {
    const salesByDate = new Map((salesTrend.data ?? []).map((item) => [item.date, item.sales]));
    const days: Array<{ label: string; total: number }> = [];
    const date = new Date(`${dateRange.fromDate}T00:00:00`);
    const lastDate = new Date(`${dateRange.toDate}T00:00:00`);
    while (date <= lastDate) {
      const key = localDateKey(date);
      days.push({
        label: date.toLocaleDateString('en-GH', { month: 'short', day: 'numeric' }),
        total: salesByDate.get(key) ?? 0,
      });
      date.setDate(date.getDate() + 1);
    }
    return days;
  }, [salesTrend.data, dateRange]);
  const chartMax = Math.max(...chartBars.map((bar) => bar.total), 1);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetDashboardActivityQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetDashboardSalesTrendQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
  };

  return (
    <div className="rb-enter">
      <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="mt-1 grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-primary"><CircleDollarSign className="h-5 w-5" /></div>
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">Workspace / Overview</div>
            <h1 className="mt-1 text-[23px] font-extrabold tracking-[-0.06em] sm:text-[27px]" data-testid="dashboard-greeting">{greeting}{firstName ? `, ${firstName}` : ''}!</h1>
            <p className="mt-1 text-[11px] text-muted-foreground">Here’s what’s happening with your business today.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={refresh} data-testid="button-refresh-dashboard"><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
          <label className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[11px] font-semibold">
            <Clock3 className="h-3.5 w-3.5 text-primary" />
            <span className="sr-only">Sales chart date range</span>
            <select
              aria-label="Sales chart date range"
              className="cursor-pointer appearance-none bg-transparent outline-none"
              data-testid="select-dashboard-date-range"
              value={datePreset}
              onChange={(event) => setDatePreset(event.target.value as DashboardDatePreset)}
            >
              {Object.entries(dashboardDateLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <ChevronDown className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
          </label>
        </div>
      </div>
      {summary.isError || activity.isError || products.isError ? <QueryError message="Dashboard data is temporarily unavailable." /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <DashboardKpiCard label="Total Sales" value={formatMoney(data?.monthlySales, currency)} detail="This month" icon={CircleDollarSign} tone="red" loading={summary.isLoading} />
            <DashboardKpiCard label="Outstanding Receivables" value={formatMoney(data?.outstandingReceivables, currency)} detail="Total due" icon={Users} tone="violet" loading={summary.isLoading} />
            <DashboardKpiCard label="Overdue Invoices" value={formatMoney(data?.overdueReceivables, currency)} detail="Past due" icon={AlertCircle} tone="rose" loading={summary.isLoading} />
            <DashboardKpiCard label="Inventory Value" value={formatMoney(data?.inventoryValue, currency)} detail="Cost value" icon={Boxes} tone="green" loading={summary.isLoading} />
            <DashboardKpiCard label="Low Stock Items" value={String(data?.lowStockItems ?? 0)} detail="Below reorder level" icon={AlertCircle} tone="amber" loading={summary.isLoading} />
            <DashboardKpiCard label="Paid Invoices" value={String(data?.paidInvoicesThisMonth ?? 0)} detail="Paid this month" icon={FileText} tone="blue" loading={summary.isLoading} />
          </div>
          <div className="mt-4 grid gap-4 xl:grid-cols-[1.55fr_1fr]">
            <div className="space-y-4">
              <SalesOverview
                bars={chartBars}
                max={chartMax}
                currency={currency}
                subtitle={dashboardDateLabels[datePreset]}
                loading={salesTrend.isLoading}
                error={salesTrend.isError}
              />
              <InventoryStatus products={products.data ?? []} />
            </div>
            <div className="space-y-4">
              <QuickActions />
              <RecentActivityPanel activity={activity.data ?? []} currency={currency} loading={activity.isLoading} />
              <InvoiceDuePanel invoices={recentInvoices} currency={currency} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function DashboardKpiCard({ label, value, detail, icon: Icon, tone, loading }: { label: string; value: string; detail: string; icon: typeof Activity; tone: 'red' | 'violet' | 'rose' | 'green' | 'amber' | 'blue'; loading: boolean }) {
  const styles = {
    red: 'bg-primary/10 text-primary',
    violet: 'bg-violet-100 text-violet-600',
    rose: 'bg-rose-100 text-rose-600',
    green: 'bg-emerald-100 text-emerald-600',
    amber: 'bg-amber-100 text-amber-600',
    blue: 'bg-blue-100 text-blue-600',
  };
  return <div className="min-w-0 rounded-xl border border-border bg-card p-3.5 shadow-xs"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-[10px] font-bold text-muted-foreground">{label}</div>{loading ? <Skeleton className="mt-3 h-6 w-20" /> : <div className="mt-3 truncate text-[18px] font-extrabold tracking-[-0.06em]" data-testid={`text-kpi-${label.toLowerCase().replace(/\s+/g, '-')}`}>{value}</div>}<div className="mt-1 truncate text-[9px] text-muted-foreground">{detail}</div></div><div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${styles[tone]}`}><Icon className="h-4 w-4" /></div></div></div>;
}

function DashboardPanel({ title, subtitle, action, children, className = '' }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-border bg-card shadow-xs ${className}`}><div className="flex items-center justify-between border-b border-border px-4 py-3.5"><div><h2 className="text-[13px] font-extrabold tracking-[-0.02em]">{title}</h2>{subtitle && <p className="mt-1 text-[10px] text-muted-foreground">{subtitle}</p>}</div>{action}</div>{children}</section>;
}

function SalesOverview({ bars, max, currency, subtitle, loading, error }: {
  bars: { label: string; total: number }[];
  max: number;
  currency: string;
  subtitle: string;
  loading: boolean;
  error: boolean;
}) {
  return <DashboardPanel title="Sales Overview" subtitle={subtitle} action={<Link href="/reports" className="text-[10px] font-bold text-primary hover:underline">View all</Link>}>
    {loading ? <div className="p-4"><Skeleton className="h-[190px] w-full" /></div> : error
      ? <div role="status" className="px-4 py-10 text-center text-[11px] text-muted-foreground">Sales data is unavailable. Use Refresh to try again.</div>
      : <div className="px-4 pb-4 pt-3">
        <div className="mb-2 flex items-center justify-end gap-4 text-[9px] text-muted-foreground"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-primary" />Sales</span></div>
        <div className="relative h-[150px]">
          <div className="absolute inset-0 flex flex-col justify-between text-[9px] text-muted-foreground/70"><span>{formatMoney(max, currency)}</span><span>{formatMoney(max * .66, currency)}</span><span>{formatMoney(max * .33, currency)}</span><span>0</span></div>
          <div className="absolute inset-0 left-12 flex flex-col justify-between"><div className="border-t border-dashed border-border" /><div className="border-t border-dashed border-border" /><div className="border-t border-dashed border-border" /><div className="border-t border-border" /></div>
          <div className="absolute inset-x-0 bottom-0 left-12 top-1 flex items-end justify-around gap-2">{bars.map((bar) => <div key={bar.label} className="flex h-full flex-1 items-end justify-center"><div className="w-3 rounded-t bg-primary transition-all" style={{ height: bar.total > 0 ? `${Math.max((bar.total / max) * 100, 5)}%` : '0%' }} title={`${bar.label}: ${formatMoney(bar.total, currency)}`} /></div>)}</div>
        </div>
        <div className="ml-12 mt-2 flex justify-around text-[9px] text-muted-foreground">{bars.map((bar) => <span key={bar.label}>{bar.label}</span>)}</div>
      </div>}
  </DashboardPanel>;
}

function InventoryStatus({ products }: { products: { id: string; name: string; sku: string; stockOnHand: number; reorderLevel: number }[] }) {
  return <DashboardPanel title="Inventory Status" subtitle="Items that need a quick read" action={<Link href="/inventory" className="text-[10px] font-bold text-primary hover:underline">View all</Link>}><div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left"><thead><tr className="border-b border-border bg-muted/35 font-mono text-[8px] uppercase tracking-[0.12em] text-muted-foreground"><th className="px-4 py-2.5 font-medium">Product</th><th className="px-3 py-2.5 font-medium">Current stock</th><th className="px-3 py-2.5 font-medium">Reorder level</th><th className="px-4 py-2.5 font-medium">Status</th></tr></thead><tbody className="divide-y divide-border">{products.slice(0, 5).map((product) => { const low = product.stockOnHand <= product.reorderLevel; return <tr key={product.id} className="text-[10px]"><td className="px-4 py-2.5"><div className="font-semibold">{product.name}</div><div className="mt-0.5 font-mono text-[8px] text-muted-foreground">{product.sku}</div></td><td className="px-3 py-2.5 font-mono">{product.stockOnHand}</td><td className="px-3 py-2.5 font-mono text-muted-foreground">{product.reorderLevel}</td><td className="px-4 py-2.5"><span className={`rounded-full px-2 py-1 text-[8px] font-bold ${low ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>{low ? 'Low stock' : 'In stock'}</span></td></tr>; })}{products.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-[11px] text-muted-foreground">No products in this workspace yet.</td></tr>}</tbody></table></div></DashboardPanel>;
}

function RecentActivityPanel({ activity, currency, loading }: { activity: { id: string; type: string; title: string; description: string; amount: number | null; occurredAt: string; actor: string }[]; currency: string; loading: boolean }) {
  return <DashboardPanel title="Recent Activity" action={<Link href="/reports" className="text-[10px] font-bold text-primary hover:underline">View all</Link>}><div className="divide-y divide-border">{loading && [1, 2, 3, 4].map((item) => <div key={item} className="flex gap-3 px-4 py-3"><Skeleton className="h-7 w-7 rounded-lg" /><Skeleton className="h-7 flex-1" /></div>)}{!loading && activity.slice(0, 4).map((item) => <ActivityRow key={item.id} item={item} currency={currency} />)}{!loading && activity.length === 0 && <div className="px-4 py-8 text-center text-[11px] text-muted-foreground">No activity yet.</div>}</div></DashboardPanel>;
}

function InvoiceDuePanel({ invoices, currency }: { invoices: { id: string; title: string; description: string; amount: number | null; occurredAt: string }[]; currency: string }) {
  return <DashboardPanel title="Due & Overdue Invoices" action={<Link href="/invoices" className="text-[10px] font-bold text-primary hover:underline">View all</Link>}><div className="divide-y divide-border">{invoices.map((invoice, index) => <div key={invoice.id} className="flex items-center gap-2.5 px-4 py-3"><div className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${index === 0 ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'}`}><FileText className="h-3.5 w-3.5" /></div><div className="min-w-0 flex-1"><div className="truncate text-[10px] font-bold">{invoice.title}</div><div className="mt-0.5 truncate text-[9px] text-muted-foreground">{invoice.description}</div></div><div className="shrink-0 text-right"><div className={`font-mono text-[9px] font-bold ${index === 0 ? 'text-rose-600' : 'text-amber-700'}`}>{index === 0 ? 'Overdue' : 'Due soon'}</div><div className="mt-0.5 font-mono text-[9px] text-muted-foreground">{formatMoney(invoice.amount, currency)}</div></div></div>)}{invoices.length === 0 && <div className="px-4 py-8 text-center text-[11px] text-muted-foreground">No invoice activity yet.</div>}</div></DashboardPanel>;
}

function QuickActions() {
  const tenant = useGetTenantContext();
  const actions = [{ href: '/invoices', label: 'New Invoice', icon: FileText, primary: true }, { href: '/customers', label: 'Add Customer', icon: Users }, { href: '/products', label: 'Add Product', icon: Package }, { href: '/payments', label: 'Record Payment', icon: CreditCard }];
  const allowed = actions.filter((action) => canOpenPage(tenant.data?.currentUser, action.href));
  return <DashboardPanel title="Quick Actions" className="xl:col-start-2 xl:row-start-2">
    <div className="grid grid-cols-2 gap-2 p-3">{allowed.map(({ href, label, icon: Icon, primary }) =>
      <Link key={href} href={href} className={`flex min-h-[62px] flex-col items-center justify-center gap-2 rounded-lg border text-center text-[10px] font-bold transition-colors ${primary ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'border-border bg-card text-foreground hover:bg-muted'}`} data-testid={`quick-action-${label.toLowerCase().replace(/\s+/g, '-')}`}>
        <Icon className="h-4 w-4" />{label}
      </Link>)}
      {!allowed.length && <p className="col-span-2 p-3 text-[11px] text-muted-foreground">No operational shortcuts are assigned to your account.</p>}
    </div>
    {canUseModule(tenant.data?.currentUser, 'inventory') && <div className="mx-3 mb-3 overflow-hidden rounded-lg border border-primary/15 bg-primary/5 p-3">
      <div className="flex items-center gap-2 text-[10px] font-bold text-primary"><Boxes className="h-4 w-4" /> Keep your stock in check</div>
      <p className="mt-1 text-[9px] leading-4 text-muted-foreground">Review low stock items before they interrupt sales.</p>
      <Link href="/inventory" className="mt-2 inline-flex items-center gap-1 text-[9px] font-bold text-primary">View stock <ChevronRight className="h-3 w-3" /></Link>
    </div>}
  </DashboardPanel>;
}

function Sparkline() {
  return <svg viewBox="0 0 120 32" className="h-full w-full" fill="none" aria-label="Sales trend"><path d="M1 25C10 24 12 18 19 21C27 24 31 17 38 18C45 19 49 11 56 14C65 18 67 9 76 12C84 15 90 4 97 8C104 12 108 3 119 1" stroke="#f6b24c" strokeWidth="2" strokeLinecap="round" /><path d="M1 25C10 24 12 18 19 21C27 24 31 17 38 18C45 19 49 11 56 14C65 18 67 9 76 12C84 15 90 4 97 8C104 12 108 3 119 1V32H1Z" fill="url(#fill)" opacity=".12" /><defs><linearGradient id="fill" x1="60" y1="0" x2="60" y2="32"><stop stopColor="#f6b24c" /><stop offset="1" stopColor="#f6b24c" stopOpacity="0" /></linearGradient></defs></svg>;
}

function ActivityRow({ item, currency }: { item: { id: string; type: string; title: string; description: string; amount: number | null; occurredAt: string; actor: string }; currency: string }) {
  const iconMap: Record<string, typeof FileText> = { invoice: FileText, payment: CreditCard, stock: Boxes, return: Undo2, writeoff: ArrowDownLeft, promotion: Store, setting: Settings };
  const Icon = iconMap[item.type] ?? Activity;
  return (
    <div className="flex items-center gap-3 px-5 py-3.5" data-testid={`row-activity-${item.id}`}>
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"><Icon className="h-3.5 w-3.5" /></div>
      <div className="min-w-0 flex-1"><div className="truncate text-[12px] font-bold">{item.title}</div><div className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.description} · {item.actor}</div></div>
      <div className="shrink-0 text-right"><div className="font-mono text-[11px] font-medium">{item.amount !== null ? formatMoney(item.amount, currency) : '—'}</div><div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-muted-foreground"><Clock3 className="h-2.5 w-2.5" />{formatDate(item.occurredAt)}</div></div>
    </div>
  );
}

function AttentionItem({ count, label, href, quiet = false }: { count: number; label: string; href: string; quiet?: boolean }) {
  return <Link href={href} className={`flex items-center justify-between rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted ${quiet ? 'border-border/70' : 'border-[#f6b24c]/25 bg-[#f6b24c]/5'}`} data-testid={`link-attention-${href.slice(1)}`}><span className={`text-[11px] ${quiet ? 'text-muted-foreground' : 'font-semibold'}`}><strong className="mr-1.5 font-mono text-[13px]">{count}</strong>{label}</span><ChevronRight className="h-3.5 w-3.5 text-muted-foreground" /></Link>;
}

function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <div className="relative w-full sm:max-w-[320px]"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-[12px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10" data-testid="input-search" /></div>;
}

function TableFrame({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs"><div className="overflow-x-auto">{children}</div></div>;
}

function StatusPill({ status }: { status: string }) {
  const active = status === 'active';
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 font-mono text-[9px] font-medium uppercase tracking-[0.08em] ${active ? 'bg-accent/10 text-accent' : 'bg-muted text-muted-foreground'}`} data-testid={`status-${status}`}><span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-accent' : 'bg-muted-foreground/50'}`} />{status}</span>;
}

function CustomersPage() {
  const customers = useListCustomers({ query: { queryKey: getListCustomersQueryKey() } });
  const tenant = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const currency = tenant.data?.currency ?? 'GHS';
  const create = useCreateCustomer();
  const update = useUpdateCustomer();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [form, setForm] = useState<{ name: string; category: string; customCategory: string; phone: string; email: string; status: 'active' | 'inactive' }>({ name: '', category: '', customCategory: '', phone: '', email: '', status: 'active' });
  const [formError, setFormError] = useState('');
  const [customerFeedback, setCustomerFeedback] = useState<{ title: string; detail: string; code: string } | null>(null);
  const editingCustomer = (customers.data ?? []).find((customer) => customer.id === editingCustomerId);
  const filtered = useMemo(() => (customers.data ?? []).filter((item) => `${item.code} ${item.name} ${item.category} ${item.email}`.toLowerCase().includes(search.toLowerCase())), [customers.data, search]);
  const emptyForm = (): typeof form => ({ name: '', category: '', customCategory: '', phone: '', email: '', status: 'active' });
  const closeCustomer = () => {
    setOpen(false);
    setEditingCustomerId(null);
    setForm(emptyForm());
    setFormError('');
    create.reset();
    update.reset();
  };
  const openNewCustomer = () => {
    create.reset();
    update.reset();
    setEditingCustomerId(null);
    setForm(emptyForm());
    setFormError('');
    setCustomerFeedback(null);
    setOpen(true);
  };
  const openEditCustomer = (customer: NonNullable<typeof customers.data>[number]) => {
    const presetTypes = ['Retail', 'Wholesale', 'Contractor', 'Distributor'];
    const hasPresetType = presetTypes.includes(customer.category);
    create.reset();
    update.reset();
    setEditingCustomerId(customer.id);
    setForm({
      name: customer.name,
      category: hasPresetType ? customer.category : 'Other',
      customCategory: hasPresetType ? '' : customer.category,
      phone: customer.phone,
      email: customer.email,
      status: customer.status === 'inactive' ? 'inactive' : 'active',
    });
    setFormError('');
    setCustomerFeedback(null);
    setOpen(true);
  };
  const refreshCustomerViews = () => {
    void queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getListInvoicesQueryKey() });
    void queryClient.invalidateQueries({
      predicate: (query) => query.queryKey.some((part) =>
        typeof part === 'string' &&
        (part.startsWith('/api/invoices') || part.startsWith('/api/customer-statements') || part.startsWith('/api/reports')),
      ),
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const category = form.category === 'Other' ? form.customCategory.trim() : form.category;
    if (!form.name.trim() || !category) {
      setFormError('Enter a customer name and customer type.');
      return;
    }
    const profile = {
      name: form.name.trim(),
      category,
      phone: form.phone.trim(),
      email: form.email.trim(),
      status: form.status,
    };
    if (editingCustomerId) {
      update.mutate(
        { customerId: editingCustomerId, data: profile },
        {
          onSuccess: (customer) => {
            refreshCustomerViews();
            setCustomerFeedback({ title: 'Customer updated', detail: 'Profile changes have been saved.', code: customer.code });
            closeCustomer();
          },
        },
      );
      return;
    }
    create.mutate(
      { data: { name: profile.name, category: profile.category, phone: profile.phone, email: profile.email } },
      {
        onSuccess: (customer) => {
          void queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
          setCustomerFeedback({ title: 'Customer added', detail: 'Use this account code on orders and statements.', code: customer.code });
          closeCustomer();
        },
      },
    );
  };
  return (
    <div className="rb-enter">
      <PageHeader eyebrow="Manage / customer book" title="Customers" description="Keep the people and businesses behind every order easy to find." action={<Button onClick={openNewCustomer} data-testid="button-create-customer"><Plus className="h-3.5 w-3.5" /> Add customer</Button>} />
      {customerFeedback && <div role="status" aria-live="polite" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/5 px-4 py-3" data-testid="status-customer-saved"><div><div className="text-[12px] font-bold">{customerFeedback.title}</div><div className="mt-0.5 text-[11px] text-muted-foreground">{customerFeedback.detail}</div></div><code className="rounded-md bg-background px-2.5 py-1.5 font-mono text-[12px] font-bold text-primary">{customerFeedback.code}</code></div>}
      {customers.isError ? <QueryError /> : <TableFrame>
        <div className="flex flex-col justify-between gap-3 border-b border-border p-4 sm:flex-row sm:items-center"><div><div className="text-sm font-extrabold">Customer directory</div><div className="mt-1 text-[11px] text-muted-foreground">{customers.data?.length ?? 0} accounts in this workspace</div></div><SearchBar value={search} onChange={setSearch} placeholder="Search customers..." /></div>
        <table className="w-full min-w-[900px] text-left"><thead><tr className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground"><th className="px-5 py-3 font-medium">Account</th><th className="px-4 py-3 font-medium">Customer type</th><th className="px-4 py-3 font-medium">Contact</th><th className="px-4 py-3 font-medium">Outstanding</th><th className="px-4 py-3 font-medium">Status</th><th className="px-5 py-3 font-medium">Added</th><th className="px-4 py-3 text-right font-medium">Actions</th></tr></thead>
          <tbody className="divide-y divide-border">
            {customers.isLoading && [1, 2, 3, 4].map((item) => <tr key={item}><td colSpan={7} className="px-5 py-4"><Skeleton className="h-5 w-full" /></td></tr>)}
            {!customers.isLoading && filtered.map((customer) => <tr key={customer.id} className="text-[12px] transition-colors hover:bg-muted/30" data-testid={`row-customer-${customer.id}`}><td className="px-5 py-3.5"><div className="font-mono text-[10px] text-primary">{customer.code}</div><div className="mt-1 font-bold">{customer.name}</div></td><td className="px-4 py-3.5 text-muted-foreground">{customer.category || 'General'}</td><td className="px-4 py-3.5"><div>{customer.phone || '—'}</div><div className="mt-0.5 text-[10px] text-muted-foreground">{customer.email || '—'}</div></td><td className="px-4 py-3.5 font-mono font-medium">{formatMoneyExact(customer.outstandingBalance, currency)}</td><td className="px-4 py-3.5"><StatusPill status={customer.status} /></td><td className="px-5 py-3.5 text-muted-foreground">{customer.createdAt ? new Date(customer.createdAt).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</td><td className="px-4 py-3.5"><div className="flex items-center justify-end gap-3 whitespace-nowrap"><Button variant="secondary" className="min-h-8 px-2.5 text-[10px]" onClick={() => openEditCustomer(customer)} data-testid={`button-edit-customer-${customer.id}`}><Pencil className="h-3 w-3" /> Edit</Button><Link href={`/payments?customerId=${encodeURIComponent(customer.id)}`} className="font-bold text-primary hover:underline" data-testid={`link-customer-statement-${customer.id}`}>Open statement</Link></div></td></tr>)}
            {!customers.isLoading && filtered.length === 0 && <tr><td colSpan={7}><EmptyState icon={Users} title={search ? 'No matching customers' : 'Your customer book is empty'} description={search ? 'Try a different name, code, or category.' : 'Add the first account to begin your customer book.'} action={!search ? <Button onClick={openNewCustomer}><Plus className="h-3.5 w-3.5" /> Add customer</Button> : undefined} /></td></tr>}
          </tbody>
        </table>
      </TableFrame>}
      {open && <Modal title={editingCustomerId ? 'Edit customer' : 'Add customer'} description={editingCustomerId ? 'Update customer details and account status. The account code and outstanding balance are protected.' : 'Create a customer account for orders and receivables.'} onClose={closeCustomer}><form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="block space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Account code</span>
            {editingCustomer ? <div className="flex h-10 items-center rounded-lg border border-dashed border-border bg-muted/30 px-3 font-mono text-[12px] font-bold text-primary">{editingCustomer.code}</div> : <div className="flex h-10 items-center rounded-lg border border-dashed border-border bg-muted/30 px-3 text-[12px]"><span className="font-mono font-bold text-primary">CUS-</span><span className="ml-1 text-muted-foreground">number assigned on save</span></div>}
            <p className="text-[10px] leading-4 text-muted-foreground">{editingCustomer ? `Balance remains ${formatMoneyExact(editingCustomer.outstandingBalance, currency)}.` : 'Generated automatically for this customer.'}</p>
          </div>
          <Field label="Customer name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Northline Market" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Customer type" value={form.category} onChange={(category) => setForm({ ...form, category, customCategory: category === 'Other' ? form.customCategory : '' })} options={[{ value: 'Retail', label: 'Retail' }, { value: 'Wholesale', label: 'Wholesale' }, { value: 'Contractor', label: 'Contractor' }, { value: 'Distributor', label: 'Distributor' }, { value: 'Other', label: 'Other' }]} placeholder="Select customer type" required testId="select-customer-type" />
          <Field label="Phone" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+233 20 000 0000" />
        </div>
        {form.category === 'Other' && <Field label="Enter customer type" required value={form.customCategory} onChange={(event) => setForm({ ...form, customCategory: event.target.value })} placeholder="e.g. Government" />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="orders@example.gh" />
          {editingCustomerId && <SelectField label="Account status" value={form.status} onChange={(status) => setForm({ ...form, status: status === 'inactive' ? 'inactive' : 'active' })} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} required testId="select-customer-status" />}
        </div>
        {formError && <QueryError message={formError} />}
        {create.isError && !editingCustomerId && <QueryError message="Customer could not be created. Check the details and try again." />}
        {update.isError && editingCustomerId && <QueryError message="Customer could not be updated. Refresh the customer list and try again." />}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={closeCustomer}>Cancel</Button>
          <Button type="submit" disabled={create.isPending || update.isPending || !form.name.trim() || !form.category || (form.category === 'Other' && !form.customCategory.trim())} data-testid="button-save-customer">{create.isPending || update.isPending ? 'Saving…' : editingCustomerId ? 'Save changes' : 'Save customer'}</Button>
        </div>
      </form></Modal>}
    </div>
  );
}

function ProductsPage() {
  const products = useListProducts({ query: { queryKey: getListProductsQueryKey() } });
  const create = useCreateProduct();
  const update = useUpdateProduct();
  const remove = useDeleteProduct();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NonNullable<typeof products.data>[number] | null>(null);
  const [statusChangeTarget, setStatusChangeTarget] = useState<NonNullable<typeof products.data>[number] | null>(null);
  const [form, setForm] = useState<{ name: string; category: string; unit: string; sellingPrice: string; reorderLevel: string; status: 'active' | 'inactive' }>({ name: '', category: '', unit: 'unit', sellingPrice: '', reorderLevel: '', status: 'active' });
  const [feedback, setFeedback] = useState<{ title: string; detail: string; sku: string } | null>(null);
  const editingProduct = (products.data ?? []).find((product) => product.id === editingProductId);
  const filtered = useMemo(() => (products.data ?? []).filter((item) => `${item.sku} ${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase())), [products.data, search]);
  const activeProductCount = (products.data ?? []).filter((product) => product.status === 'active').length;
  const standardCategories = [
    'Frozen Chicken & Poultry',
    'Frozen Fish & Seafood',
    'Frozen Meat',
    'Frozen Vegetables & Fruits',
    'Other Frozen Foods',
    'Dry Goods & Staples',
    'Dairy & Eggs',
    'Beverages',
    'Snacks & Confectionery',
    'Household & Personal Care',
    'Other',
  ];
  const categoryOptions = [
    ...(form.category && !standardCategories.includes(form.category)
      ? [{ value: form.category, label: `${form.category} (existing)` }]
      : []),
    ...standardCategories.map((category) => ({ value: category, label: category })),
  ];
  const emptyForm = (): typeof form => ({ name: '', category: '', unit: 'unit', sellingPrice: '', reorderLevel: '', status: 'active' });
  const closeEditor = () => {
    setOpen(false);
    setEditingProductId(null);
    setForm(emptyForm());
    create.reset();
    update.reset();
  };
  const openNewProduct = () => {
    create.reset();
    update.reset();
    setEditingProductId(null);
    setForm(emptyForm());
    setFeedback(null);
    setOpen(true);
  };
  const openEditProduct = (product: NonNullable<typeof products.data>[number]) => {
    create.reset();
    update.reset();
    setEditingProductId(product.id);
    setForm({
      name: product.name,
      category: product.category,
      unit: product.unit,
      sellingPrice: String(product.sellingPrice),
      reorderLevel: String(product.reorderLevel),
      status: product.status === 'inactive' ? 'inactive' : 'active',
    });
    setFeedback(null);
    setOpen(true);
  };
  const refreshProductViews = () => {
    const productRelatedApiPaths = [
      '/api/products',
      '/api/inventory',
      '/api/invoices',
      '/api/returns',
      '/api/defective-stock',
      '/api/writeoffs',
      '/api/promotions',
      '/api/reports',
      '/api/dashboard',
    ];
    void queryClient.invalidateQueries({
      predicate: (query) => query.queryKey.some((part) =>
        typeof part === 'string' && productRelatedApiPaths.some((path) => part.startsWith(path)),
      ),
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = {
      name: form.name.trim(),
      category: form.category.trim(),
      unit: form.unit.trim(),
      sellingPrice: Number(form.sellingPrice),
      reorderLevel: Number(form.reorderLevel),
      status: form.status,
    };
    if (!data.name || !data.unit || form.sellingPrice === '' || form.reorderLevel === '') return;
    if (editingProductId) {
      update.mutate(
        { productId: editingProductId, data },
        {
          onSuccess: (product) => {
            refreshProductViews();
            setFeedback({ title: 'Product updated', detail: 'Product details and pricing have been saved.', sku: product.sku });
            closeEditor();
          },
        },
      );
      return;
    }
    create.mutate(
      { data: { name: data.name, category: data.category, unit: data.unit, sellingPrice: data.sellingPrice, reorderLevel: data.reorderLevel } },
      {
        onSuccess: (product) => {
          refreshProductViews();
          setFeedback({ title: 'Product added', detail: 'Use this SKU when recording stock and sales.', sku: product.sku });
          closeEditor();
        },
      },
    );
  };
  const deleteProduct = () => {
    if (!deleteTarget) return;
    remove.mutate(
      { productId: deleteTarget.id },
      {
        onSuccess: (product) => {
          refreshProductViews();
          setFeedback({ title: 'Product deleted', detail: 'The product was permanently removed. No stock or transaction history was changed.', sku: product.sku });
          setDeleteTarget(null);
        },
      },
    );
  };
  const changeProductStatus = () => {
    if (!statusChangeTarget) return;
    const product = statusChangeTarget;
    const nextStatus = product.status === 'active' ? 'inactive' : 'active';
    update.mutate(
      {
        productId: product.id,
        data: {
          name: product.name,
          category: product.category,
          unit: product.unit,
          sellingPrice: product.sellingPrice,
          reorderLevel: product.reorderLevel,
          status: nextStatus,
        },
      },
      {
        onSuccess: () => {
          refreshProductViews();
          setFeedback({
            title: nextStatus === 'inactive' ? 'Product archived' : 'Product restored',
            detail: nextStatus === 'inactive'
              ? 'Stock balances and past records are unchanged. This product is no longer available for new sales.'
              : 'The product is active and available for new sales again.',
            sku: product.sku,
          });
          setStatusChangeTarget(null);
        },
      },
    );
  };

  return (
    <div className="rb-enter">
      <PageHeader
        eyebrow="Manage / product catalogue"
        title="Products"
        description="A single source of truth for what you sell, where it sits, and when to replenish."
        action={<Button onClick={openNewProduct} data-testid="button-create-product"><Plus className="h-3.5 w-3.5" /> Add product</Button>}
      />
      <details className="group mb-4 rounded-xl border border-border bg-card px-4 py-3">
        <summary className="cursor-pointer list-none text-[11px] font-bold text-muted-foreground marker:hidden">
          What do these product numbers mean? <span className="ml-1 text-primary group-open:hidden">Show</span><span className="ml-1 hidden text-primary group-open:inline">Hide</span>
        </summary>
        <div className="mt-3 grid gap-3 border-t border-border pt-3 text-[11px] sm:grid-cols-2 xl:grid-cols-4">
          <div><div className="font-bold text-foreground">Counted as</div><p className="mt-1 leading-4 text-muted-foreground">How you measure or sell an item, like a bag, piece, or kilogram.</p></div>
          <div><div className="font-bold text-foreground">Price per unit</div><p className="mt-1 leading-4 text-muted-foreground">What you charge for one bag, piece, or other unit, in Ghana cedis.</p></div>
          <div><div className="font-bold text-foreground">In stock</div><p className="mt-1 leading-4 text-muted-foreground">How many units you currently have available.</p></div>
          <div><div className="font-bold text-foreground">Low-stock alert</div><p className="mt-1 leading-4 text-muted-foreground">The quantity that triggers a low-stock warning when stock reaches or falls below it.</p></div>
        </div>
      </details>
      {feedback && (
        <div role="status" aria-live="polite" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/5 px-4 py-3" data-testid="status-product-saved">
          <div>
            <div className="text-[12px] font-bold">{feedback.title}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">{feedback.detail}</div>
          </div>
          <code className="rounded-md bg-background px-2.5 py-1.5 font-mono text-[12px] font-bold text-primary">{feedback.sku}</code>
        </div>
      )}
      {products.isError ? <QueryError /> : (
        <TableFrame>
          <div className="flex flex-col justify-between gap-3 border-b border-border p-4 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-extrabold">Product catalogue</div>
              <div className="mt-1 text-[11px] text-muted-foreground">{activeProductCount} active · {products.data?.length ?? 0} total items</div>
            </div>
            <SearchBar value={search} onChange={setSearch} placeholder="Search products..." />
          </div>
          <table className="w-full min-w-[900px] text-left">
            <thead>
              <tr className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground">
                <th className="px-5 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium" title="How you count or sell this product">Counted as</th>
                <th className="px-4 py-3 font-medium" title="Selling price for one unit">Price / unit</th>
                <th className="px-4 py-3 font-medium" title="Current quantity in stock">In stock</th>
                <th className="px-4 py-3 font-medium" title="Low-stock warning threshold">Low-stock alert</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {products.isLoading && [1, 2, 3, 4].map((item) => <tr key={item}><td colSpan={8} className="px-5 py-4"><Skeleton className="h-5 w-full" /></td></tr>)}
              {!products.isLoading && filtered.map((product) => (
                <tr key={product.id} className="text-[12px] transition-colors hover:bg-muted/30" data-testid={`row-product-${product.id}`}>
                  <td className="px-5 py-3.5"><div className="font-mono text-[10px] text-primary">{product.sku}</div><div className="mt-1 font-bold">{product.name}</div></td>
                  <td className="px-4 py-3.5 text-muted-foreground">{product.category || 'General'}</td>
                  <td className="px-4 py-3.5 text-muted-foreground">{product.unit}</td>
                  <td className="px-4 py-3.5"><div className="font-mono font-medium">{formatMoney(product.sellingPrice)}</div><div className="mt-0.5 text-[10px] text-muted-foreground">per {product.unit}</div></td>
                  <td className={`px-4 py-3.5 font-mono font-medium ${product.stockOnHand <= product.reorderLevel ? 'text-[#b87826]' : ''}`}>{product.stockOnHand} <span className="font-sans text-[10px] text-muted-foreground">{product.unit}</span></td>
                  <td className="px-4 py-3.5 font-mono text-muted-foreground">{product.reorderLevel} <span className="font-sans text-[10px]">{product.unit}</span></td>
                  <td className="px-5 py-3.5"><StatusPill status={product.status} /></td>
                  <td className="px-5 py-3.5"><div className="flex justify-end gap-1 whitespace-nowrap">
                    <Button variant="secondary" className="min-h-8 px-2.5 text-[10px]" onClick={() => openEditProduct(product)} data-testid={`button-edit-product-${product.id}`}><Pencil className="h-3 w-3" /> Edit</Button>
                    <Button variant="secondary" className="min-h-8 px-2.5 text-[10px]" onClick={() => { update.reset(); setStatusChangeTarget(product); }} data-testid={`${product.status === 'active' ? 'button-archive' : 'button-restore'}-product-${product.id}`}>{product.status === 'active' ? <Archive className="h-3 w-3" /> : <Undo2 className="h-3 w-3" />} {product.status === 'active' ? 'Archive' : 'Restore'}</Button>
                    <Button variant="danger" className="min-h-8 px-2.5 text-[10px]" onClick={() => { remove.reset(); setDeleteTarget(product); }} data-testid={`button-delete-product-${product.id}`}><Trash2 className="h-3 w-3" /> Delete</Button>
                  </div></td>
                </tr>
              ))}
              {!products.isLoading && filtered.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      icon={Package}
                      title={search ? 'No matching products' : 'Your product catalogue is empty'}
                      description={search ? 'Try another SKU, name, or category.' : 'Add a product to start tracking stock and sales.'}
                      action={!search ? <Button onClick={openNewProduct}><Plus className="h-3.5 w-3.5" /> Add product</Button> : undefined}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </TableFrame>
      )}
      {open && (
        <Modal title={editingProductId ? 'Edit product' : 'Add product'} description={editingProductId ? 'Update product details and pricing. Stock is managed separately in Inventory.' : 'Add a sellable item to your catalogue.'} onClose={closeEditor}>
          <form onSubmit={submit} className="space-y-5">
            <section aria-labelledby="product-details-heading" className="space-y-3">
              <div>
                <h3 id="product-details-heading" className="text-[12px] font-extrabold">Product details</h3>
                <p className="mt-0.5 text-[10px] text-muted-foreground">{editingProductId ? 'The SKU stays fixed so existing records remain linked.' : 'Name the item and how you stock it.'}</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="block space-y-1.5" role="group" aria-label={editingProduct ? `SKU ${editingProduct.sku} cannot be changed` : 'SKU generated automatically'}>
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">SKU</span>
                  <div className="flex h-10 items-center rounded-lg border border-dashed border-border bg-muted/30 px-3 text-[12px]">
                    {editingProduct ? <span className="font-mono font-bold text-primary">{editingProduct.sku}</span> : <><span className="font-mono font-bold text-primary">SKU-</span><span className="ml-1 text-muted-foreground">number assigned on save</span></>}
                  </div>
                  <p className="text-[10px] leading-4 text-muted-foreground">{editingProduct ? `On hand: ${editingProduct.stockOnHand} ${editingProduct.unit}. Adjust quantity in Inventory.` : 'Generated automatically.'}</p>
                </div>
                <Field label="Product name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Classic red brick" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField label="Category" value={form.category} onChange={(category) => setForm({ ...form, category })} options={categoryOptions} placeholder="Choose a category" testId="select-product-category" />
                <div>
                  <Field label="Counted as" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="bag, piece, kg…" />
                  <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">Choose the unit you sell and count in, such as a bag or piece.</p>
                </div>
              </div>
            </section>
            <section aria-labelledby="product-pricing-heading" className="space-y-3 border-t border-border pt-4">
              <div>
                <h3 id="product-pricing-heading" className="text-[12px] font-extrabold">Pricing & reorder</h3>
                <p className="mt-0.5 text-[10px] text-muted-foreground">Prices are recorded in Ghana cedis.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Price per {form.unit.trim() || 'unit'} <span className="text-primary">(GHS)</span></span>
                  <div className="flex h-10 overflow-hidden rounded-lg border border-input bg-background transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/10">
                    <span className="flex items-center border-r border-input bg-muted/40 px-3 font-mono text-[11px] font-bold text-primary">GHS</span>
                    <input type="number" min="0" step="0.01" required value={form.sellingPrice} onChange={(event) => setForm({ ...form, sellingPrice: event.target.value })} placeholder="0.00" aria-label={`Price per ${form.unit.trim() || 'unit'} in Ghana cedis`} className="h-full min-w-0 flex-1 bg-transparent px-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground/60" />
                  </div>
                  <p className="text-[10px] leading-4 text-muted-foreground">Amount you charge for one {form.unit.trim() || 'unit'}.</p>
                </label>
                <div>
                  <Field label="Low-stock alert at" type="number" min="0" required value={form.reorderLevel} onChange={(event) => setForm({ ...form, reorderLevel: event.target.value })} placeholder="40" />
                  <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">Show a warning when you have this many {form.unit.trim() || 'units'} or fewer.</p>
                </div>
              </div>
            </section>
            {editingProductId && <div className="space-y-1.5">
              <SelectField label="Product status" value={form.status} onChange={(status) => setForm({ ...form, status: status === 'inactive' ? 'inactive' : 'active' })} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} required testId="select-product-status" />
              <p className="text-[10px] leading-4 text-muted-foreground">Inactive products are omitted from new invoices, promotions, and write-offs. Existing stock and history remain available.</p>
            </div>}
            {create.isError && !editingProductId && <QueryError message="Product could not be created. Check the details and try again." />}
            {update.isError && editingProductId && <QueryError message="Product could not be updated. Refresh the catalogue and try again." />}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={closeEditor}>Cancel</Button>
              <Button type="submit" disabled={create.isPending || update.isPending || !form.name.trim() || !form.unit.trim() || form.sellingPrice === '' || form.reorderLevel === ''} data-testid="button-save-product">{create.isPending || update.isPending ? 'Saving…' : editingProductId ? 'Save changes' : 'Save product'}</Button>
            </div>
          </form>
        </Modal>
      )}
      {deleteTarget && (
        <Modal title="Permanently delete product?" description={`${deleteTarget.name} will be removed from the catalogue. This cannot be undone.`} onClose={() => { if (remove.isPending) return; setDeleteTarget(null); remove.reset(); }}>
          <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-3 text-[11px] leading-5 text-muted-foreground" role="note">
            <div><span className="font-bold text-foreground">SKU:</span> <span className="font-mono">{deleteTarget.sku}</span></div>
            <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span><span className="font-bold text-foreground">Safety check:</span> permanent deletion is allowed only when on-hand stock is zero and no stock balance, movement, invoice, return, write-off, or marketing record refers to this product. If it has stock or history, deletion is blocked. Use Archive instead to stop new sales while preserving the stock and all past records.</span></div>
            {deleteTarget.stockOnHand !== 0 && <div className="font-bold text-destructive">Current on-hand stock: {deleteTarget.stockOnHand} {deleteTarget.unit}. Deletion will be blocked.</div>}
          </div>
          {remove.isError && <div className="mt-4 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-[12px] text-destructive" role="alert" data-testid="status-delete-product-error"><p className="font-semibold">{remove.error instanceof Error ? remove.error.message : 'Product could not be deleted. Refresh the catalogue and try again.'}</p>{(remove.error as { status?: number } | null)?.status === 409 && <p className="mt-1 text-destructive/80">No changes were made. Archive the product to preserve its stock and history.</p>}</div>}
          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="secondary" onClick={() => { setDeleteTarget(null); remove.reset(); }} disabled={remove.isPending}>Cancel</Button>
            <Button type="button" variant="danger" onClick={deleteProduct} disabled={remove.isPending} data-testid="button-confirm-delete-product">{remove.isPending ? 'Deleting…' : 'Permanently delete'}</Button>
          </div>
        </Modal>
      )}
      {statusChangeTarget && (
        <Modal
          title={statusChangeTarget.status === 'active' ? 'Archive this product?' : 'Restore this product?'}
          description={statusChangeTarget.status === 'active'
            ? 'It will be hidden from new sales and promotion forms. Existing stock and transaction history remain unchanged.'
            : 'It will become available for new sales again.'}
          onClose={() => { if (!update.isPending) setStatusChangeTarget(null); }}
        >
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-[11px] leading-5">
            <div className="font-bold">{statusChangeTarget.name} <span className="font-mono text-primary">{statusChangeTarget.sku}</span></div>
            <div className="mt-1 text-muted-foreground">Current stock remains {statusChangeTarget.stockOnHand} {statusChangeTarget.unit}; archiving does not write off, transfer, or delete stock.</div>
          </div>
          {update.isError && <div className="mt-3" role="alert"><QueryError message="Product status could not be changed. Refresh the catalogue and try again." /></div>}
          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="secondary" onClick={() => setStatusChangeTarget(null)} disabled={update.isPending}>Cancel</Button>
            <Button type="button" onClick={changeProductStatus} disabled={update.isPending} data-testid="button-confirm-product-status">{update.isPending ? 'Saving…' : statusChangeTarget.status === 'active' ? 'Archive product' : 'Restore product'}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function WarehousesPage() {
  const warehouses = useListWarehouses({ query: { queryKey: getListWarehousesQueryKey() } });
  const create = useCreateWarehouse();
  const update = useUpdateWarehouse();
  const archive = useDeleteWarehouse();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<Warehouse | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Warehouse | null>(null);
  const [form, setForm] = useState({ code: '', name: '', location: '', supervisor: '', isDefault: false, active: true });
  const busy = create.isPending || update.isPending;
  const invalidateWarehouses = () => {
    void queryClient.invalidateQueries({ queryKey: getListWarehousesQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetInventorySummaryQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetTenantContextQueryKey() });
  };
  const resetForm = () => {
    setOpen(false);
    setEditingWarehouse(null);
    setForm({ code: '', name: '', location: '', supervisor: '', isDefault: false, active: true });
  };
  const openCreate = () => {
    setEditingWarehouse(null);
    setForm({ code: '', name: '', location: '', supervisor: '', isDefault: false, active: true });
    setOpen(true);
  };
  const openEdit = (warehouse: Warehouse) => {
    setEditingWarehouse(warehouse);
    setForm({
      code: warehouse.code,
      name: warehouse.name,
      location: warehouse.location,
      supervisor: warehouse.supervisor,
      isDefault: warehouse.isDefault,
      active: warehouse.active,
    });
    setOpen(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const data = {
      code: form.code.trim(),
      name: form.name.trim(),
      location: form.location.trim(),
      supervisor: form.supervisor.trim(),
      isDefault: form.isDefault,
      active: form.active,
    };
    if (editingWarehouse) {
      update.mutate({ warehouseId: editingWarehouse.id, data }, { onSuccess: () => { invalidateWarehouses(); resetForm(); } });
      return;
    }
    create.mutate({
      data: { code: data.code, name: data.name, location: data.location, supervisor: data.supervisor, isDefault: data.isDefault },
    }, { onSuccess: () => { invalidateWarehouses(); resetForm(); } });
  };
  const confirmDelete = () => {
    if (!deleteTarget) return;
    archive.mutate({ warehouseId: deleteTarget.id }, {
      onSuccess: () => {
        invalidateWarehouses();
        setDeleteTarget(null);
      },
    });
  };

  return (
    <div className="rb-enter">
      <PageHeader
        eyebrow="Manage / physical network"
        title="Warehouses"
        description="Know every place your goods live, with ownership and value close at hand."
        action={<Button onClick={openCreate} data-testid="button-create-warehouse"><Plus className="h-3.5 w-3.5" /> Add warehouse</Button>}
      />
      {warehouses.isError ? <QueryError /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {warehouses.isLoading && [1, 2, 3].map((item) => (
            <div key={item} className="rounded-xl border border-border bg-card p-5">
              <Skeleton className="h-4 w-1/2" /><Skeleton className="mt-4 h-8 w-2/5" /><Skeleton className="mt-5 h-3 w-full" />
            </div>
          ))}
          {!warehouses.isLoading && warehouses.data?.map((warehouse) => (
            <div key={warehouse.id} className="group rounded-xl border border-border bg-card p-5 shadow-xs transition-shadow hover:shadow-sm" data-testid={`card-warehouse-${warehouse.id}`}>
              <div className="flex items-start justify-between">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-secondary text-secondary-foreground"><WarehouseIcon className="h-5 w-5" /></div>
                <div className="flex items-center gap-2">
                  {warehouse.isDefault && <span className="rounded-full bg-[#f6b24c]/15 px-2 py-1 font-mono text-[9px] font-medium uppercase tracking-[0.08em] text-[#9a651f]">Default</span>}
                  <StatusPill status={warehouse.active ? 'active' : 'inactive'} />
                </div>
              </div>
              <div className="mt-5 font-mono text-[10px] text-primary">{warehouse.code}</div>
              <h2 className="mt-1 text-lg font-extrabold tracking-[-0.04em]">{warehouse.name}</h2>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground"><Truck className="h-3 w-3" />{warehouse.location || 'Location not set'}</div>
              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-border pt-4">
                <div><div className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Stock value</div><div className="mt-1 font-mono text-sm font-medium">{formatMoney(warehouse.stockValue)}</div></div>
                <div><div className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Supervisor</div><div className="mt-1 truncate text-[11px] font-semibold">{warehouse.supervisor || 'Unassigned'}</div></div>
              </div>
              <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
                <Button variant="secondary" onClick={() => openEdit(warehouse)} data-testid={`button-edit-warehouse-${warehouse.id}`}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                {warehouse.active && <Button variant="danger" onClick={() => setDeleteTarget(warehouse)} data-testid={`button-delete-warehouse-${warehouse.id}`}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>}
              </div>
            </div>
          ))}
          {!warehouses.isLoading && (warehouses.data?.length ?? 0) === 0 && (
            <div className="md:col-span-2 xl:col-span-3">
              <EmptyState icon={WarehouseIcon} title="No warehouses yet" description="Add a warehouse to start separating stock by location." action={<Button onClick={openCreate}><Plus className="h-3.5 w-3.5" /> Add warehouse</Button>} />
            </div>
          )}
        </div>
      )}
      {open && (
        <Modal
          title={editingWarehouse ? 'Edit warehouse' : 'Add warehouse'}
          description={editingWarehouse ? 'Update its details or change whether it can be used for new operations.' : 'Create a physical stock location for your workspace.'}
          onClose={resetForm}
        >
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Warehouse code" required value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder="WH-01" />
              <Field label="Warehouse name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="East yard" />
            </div>
            <Field label="Location" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="14 Foundry Road" />
            <Field label="Supervisor" value={form.supervisor} onChange={(event) => setForm({ ...form, supervisor: event.target.value })} placeholder="Avery Cole" />
            <label className="flex items-center gap-2 text-[12px] font-semibold">
              <input type="checkbox" checked={form.isDefault} disabled={!form.active} onChange={(event) => setForm({ ...form, isDefault: event.target.checked })} className="h-4 w-4 accent-primary" />
              Make this the default warehouse {!form.active && <span className="font-normal text-muted-foreground">(activate it first)</span>}
            </label>
            {editingWarehouse && (
              <label className="flex items-center gap-2 text-[12px] font-semibold">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(event) => setForm((current) => ({ ...current, active: event.target.checked, isDefault: event.target.checked ? current.isDefault : false }))}
                  className="h-4 w-4 accent-primary"
                />
                Active — available for new operations
              </label>
            )}
            {(create.isError || update.isError) && <QueryError message={editingWarehouse ? 'Warehouse changes could not be saved. Check the details and try again.' : 'Warehouse could not be created. Check the details and try again.'} />}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={resetForm} disabled={busy}>Cancel</Button>
              <Button type="submit" disabled={busy || !form.code.trim() || !form.name.trim()} data-testid="button-save-warehouse">
                {busy ? (editingWarehouse ? 'Saving…' : 'Creating…') : (editingWarehouse ? 'Save changes' : 'Save warehouse')}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {deleteTarget && (
        <Modal
          title="Delete warehouse?"
          description={`${deleteTarget.name} will be archived rather than permanently erased. Its existing stock, invoices, and movement history will be kept.`}
          onClose={() => !archive.isPending && setDeleteTarget(null)}
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-3 text-[11px] leading-5 text-amber-950">
              It will no longer be available for new invoices, stock movements, write-offs, or promotions. You can reactivate it later by editing the warehouse.
            </div>
            {archive.isError && <QueryError message="Warehouse could not be archived. Refresh the list and try again." />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={archive.isPending}>Cancel</Button>
              <Button variant="danger" onClick={confirmDelete} disabled={archive.isPending} data-testid="button-confirm-delete-warehouse">
                {archive.isPending ? 'Deleting…' : 'Delete warehouse'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function EmptyState({ icon: Icon, title, description, action }: { icon: typeof Package; title: string; description: string; action?: ReactNode }) {
  return <div className="flex min-h-[220px] flex-col items-center justify-center px-5 py-12 text-center"><div className="grid h-11 w-11 place-items-center rounded-xl bg-secondary text-secondary-foreground"><Icon className="h-5 w-5" /></div><h3 className="mt-4 text-sm font-extrabold">{title}</h3><p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">{description}</p>{action && <div className="mt-4">{action}</div>}</div>;
}

function WorkspacePage({ title, eyebrow, description, icon: Icon, primary, note }: { title: string; eyebrow: string; description: string; icon: typeof FileText; primary: string; note: string }) {
  return <div className="rb-enter"><PageHeader eyebrow={eyebrow} title={title} description={description} action={<Button onClick={() => undefined} disabled data-testid={`button-${title.toLowerCase()}-primary`}><Plus className="h-3.5 w-3.5" /> {primary}</Button>} /><div className="rounded-xl border border-border bg-card shadow-xs"><div className="flex min-h-[390px] flex-col items-center justify-center px-5 py-14 text-center"><div className="relative grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary"><div className="absolute inset-0 rounded-2xl border border-primary/15" /><Icon className="h-7 w-7" /></div><h2 className="mt-6 text-xl font-extrabold tracking-[-0.04em]">The {title.toLowerCase()} workspace is ready</h2><p className="mt-2 max-w-md text-[13px] leading-6 text-muted-foreground">{note}</p><div className="mt-7 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-left text-[11px] text-muted-foreground"><SlidersHorizontal className="h-3.5 w-3.5 text-primary" /> This module is enabled for your tenant. Your operational data will appear here as it arrives.</div></div></div></div>;
}

function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
  required = false,
  testId,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  required?: boolean;
  testId: string;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <select
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-[13px] text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/10"
        data-testid={testId}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: 'bg-muted text-muted-foreground',
    issued: 'bg-blue-100 text-blue-700',
    partially_paid: 'bg-amber-100 text-amber-700',
    paid: 'bg-accent/10 text-accent',
    overdue: 'bg-rose-100 text-rose-700',
    cancelled: 'bg-destructive/10 text-destructive',
    active: 'bg-accent/10 text-accent',
    inactive: 'bg-muted text-muted-foreground',
  };
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 font-mono text-[9px] font-medium uppercase tracking-[0.08em] ${styles[status] ?? 'bg-muted text-muted-foreground'}`} data-testid={`status-${status}`}><span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />{status.replace('_', ' ')}</span>;
}

function generateInventoryMovementReference() {
  const now = new Date();
  const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
  return `MOV-${date}-${suffix}`;
}

function InventoryPage() {
  const summary = useGetInventorySummary({ query: { queryKey: getGetInventorySummaryQueryKey() } });
  const balances = useListInventoryBalances({ query: { queryKey: getListInventoryBalancesQueryKey() } });
  const movements = useListInventoryMovements({ query: { queryKey: getListInventoryMovementsQueryKey() } });
  const warehouses = useWorkflowWarehouses();
  const products = useWorkflowProducts();
  const tenant = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const create = useCreateInventoryMovement();
  const queryClient = useQueryClient();
  const currency = tenant.data?.currency ?? 'GHS';
  const [search, setSearch] = useState('');
  const [movementOpen, setMovementOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({ productId: '', warehouseId: '', movementType: 'stock_in', quantity: '', unitCost: '', reference: '', reason: '' });
  const productRows = summary.data?.products ?? products.data ?? [];
  const warehouseRows = summary.data?.warehouses ?? warehouses.data ?? [];
  const suggestedUnitCost = (productId: string, warehouseId: string) => {
    const productBalances = (balances.data ?? []).filter((balance) => balance.productId === productId);
    const warehouseBalance = warehouseId
      ? productBalances.find((balance) => balance.warehouseId === warehouseId)
      : undefined;
    if (warehouseBalance && warehouseBalance.averageCost > 0) return warehouseBalance.averageCost;

    const lastMovement = movements.data?.find((movement) =>
      movement.productId === productId &&
      (!warehouseId || movement.warehouseId === warehouseId) &&
      movement.unitCost > 0,
    );
    if (lastMovement) return lastMovement.unitCost;

    if (warehouseId) return undefined;
    const costedBalances = productBalances.filter((balance) => balance.quantity > 0 && balance.averageCost > 0);
    const quantity = costedBalances.reduce((sum, balance) => sum + balance.quantity, 0);
    return quantity > 0
      ? costedBalances.reduce((sum, balance) => sum + balance.quantity * balance.averageCost, 0) / quantity
      : undefined;
  };
  const openMovement = (productId?: string) => {
    setSaved(false);
    if (productId) {
      const suggestedCost = suggestedUnitCost(productId, '');
      setForm({
        productId,
        warehouseId: '',
        movementType: 'stock_in',
        quantity: '',
        unitCost: suggestedCost == null ? '' : String(suggestedCost),
        reference: generateInventoryMovementReference(),
        reason: '',
      });
    } else {
      setForm((current) => ({ ...current, reference: generateInventoryMovementReference() }));
    }
    setMovementOpen(true);
  };
  const filteredProducts = useMemo(
    () => productRows.filter((product) => `${product.sku} ${product.name}`.toLowerCase().includes(search.toLowerCase())),
    [productRows, search],
  );
  const submitMovement = (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    if (!form.productId || !form.warehouseId || Number(form.quantity) <= 0 || Number(form.unitCost) < 0 || !form.reference.trim()) return;
    create.mutate({
      data: {
        productId: form.productId,
        warehouseId: form.warehouseId,
        movementType: form.movementType as 'opening' | 'stock_in' | 'stock_out' | 'adjustment',
        quantity: Number(form.quantity),
        unitCost: Number(form.unitCost),
        reference: form.reference.trim(),
        reason: form.reason.trim(),
      },
    }, {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getGetInventorySummaryQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListInventoryMovementsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
        setMovementOpen(false);
        setSaved(true);
        setForm({ productId: '', warehouseId: '', movementType: 'stock_in', quantity: '', unitCost: '', reference: '', reason: '' });
      },
    });
  };
  const resetMovement = () => {
    setMovementOpen(false);
    setForm({ productId: '', warehouseId: '', movementType: 'stock_in', quantity: '', unitCost: '', reference: '', reason: '' });
  };
  const hasError = summary.isError || products.isError || warehouses.isError;

  return (
    <div className="rb-enter">
      <PageHeader
        eyebrow="Operate / stock control"
        title="Inventory"
        description="See stock across every warehouse and make the next movement with confidence."
        action={<Button onClick={() => openMovement()} data-testid="button-record-movement"><Plus className="h-3.5 w-3.5" /> Record movement</Button>}
      />
      {saved && <div className="mb-4 flex items-center gap-2 rounded-lg border border-accent/20 bg-accent/5 px-3 py-2.5 text-[11px] font-semibold text-accent" data-testid="status-movement-saved"><CheckCircle2 className="h-4 w-4" /> Movement recorded. Stock totals are up to date.</div>}
      {hasError ? <QueryError message="Inventory data is temporarily unavailable." /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricCard label="Items tracked" value={String(summary.data?.totalItems ?? 0)} detail="Across all warehouses" icon={Boxes} tone="navy" loading={summary.isLoading} />
            <MetricCard label="Low stock" value={String(summary.data?.lowStockItems ?? 0)} detail="At or below reorder level" icon={AlertCircle} tone="amber" loading={summary.isLoading} />
            <MetricCard label="Stock value" value={formatMoney(summary.data?.stockValue, currency)} detail="Current inventory value" icon={CircleDollarSign} tone="red" loading={summary.isLoading} />
          </div>
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-xs sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-[11px] font-semibold"><Filter className="h-3.5 w-3.5 text-primary" /> Operational stock ledger</div>
            <SearchBar value={search} onChange={setSearch} placeholder="Search SKU, product, warehouse..." />
          </div>
          <div className="mt-4">
            <TableFrame>
              <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
                <div><h2 className="text-[13px] font-extrabold">Current stock</h2><p className="mt-1 text-[10px] text-muted-foreground">{filteredProducts.length} items visible</p></div>
                <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">Live balance</span>
              </div>
              <table className="w-full min-w-[760px] text-left">
                <thead><tr className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground"><th className="px-4 py-3 font-medium">Product</th><th className="px-3 py-3 font-medium">On hand</th><th className="px-3 py-3 font-medium">Reorder</th><th className="px-3 py-3 font-medium">Unit price</th><th className="px-4 py-3 font-medium">Signal</th><th className="px-4 py-3 text-right font-medium">Action</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {summary.isLoading && [1, 2, 3, 4].map((item) => <tr key={item}><td colSpan={6} className="px-4 py-4"><Skeleton className="h-5 w-full" /></td></tr>)}
                  {!summary.isLoading && filteredProducts.map((product) => {
                    const low = product.stockOnHand <= product.reorderLevel;
                    return <tr key={product.id} className="text-[11px] transition-colors hover:bg-muted/30" data-testid={`row-inventory-product-${product.id}`}><td className="px-4 py-3.5"><div className="font-bold">{product.name}</div><div className="mt-1 font-mono text-[9px] text-primary">{product.sku} · {product.unit}</div></td><td className={`px-3 py-3.5 font-mono font-bold ${low ? 'text-[#a86b1e]' : ''}`}>{product.stockOnHand}</td><td className="px-3 py-3.5 font-mono text-muted-foreground">{product.reorderLevel}</td><td className="px-3 py-3.5 font-mono">{formatMoney(product.sellingPrice, currency)}</td><td className="px-4 py-3.5"><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[9px] font-bold ${low ? 'bg-amber-100 text-amber-700' : 'bg-accent/10 text-accent'}`} data-testid={`status-stock-${product.id}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{low ? 'Replenish' : 'Healthy'}</span></td><td className="px-4 py-3 text-right"><Button variant={low ? 'primary' : 'secondary'} className="min-h-8 whitespace-nowrap px-2.5 text-[10px]" onClick={() => openMovement(product.id)} data-testid={`button-stock-in-${product.id}`}><Plus className="h-3 w-3" />{low ? 'Restock' : 'Stock in'}</Button></td></tr>;
                  })}
                  {!summary.isLoading && filteredProducts.length === 0 && <tr><td colSpan={6}><EmptyState icon={Boxes} title={search ? 'No matching stock' : 'No stock recorded'} description={search ? 'Try another SKU or product name.' : 'Record an opening balance or stock-in movement to see inventory here.'} action={!search ? <Button onClick={() => openMovement()}><Plus className="h-3.5 w-3.5" /> Record movement</Button> : undefined} /></td></tr>}
                </tbody>
              </table>
            </TableFrame>
          </div>
          <div className="mt-4 rounded-xl border border-border bg-card shadow-xs">
            <div className="border-b border-border px-4 py-3.5"><h2 className="text-[13px] font-extrabold">Warehouse positions</h2><p className="mt-1 text-[10px] text-muted-foreground">Value by active stock location</p></div>
            <div className="grid divide-y border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-3">
              {warehouseRows.map((warehouse) => <div key={warehouse.id} className="flex items-center gap-3 px-4 py-3.5" data-testid={`row-inventory-warehouse-${warehouse.id}`}><div className="grid h-8 w-8 place-items-center rounded-lg bg-secondary text-secondary-foreground"><WarehouseIcon className="h-4 w-4" /></div><div className="min-w-0 flex-1"><div className="truncate text-[11px] font-bold">{warehouse.name}</div><div className="mt-1 font-mono text-[9px] text-muted-foreground">{warehouse.code} · {warehouse.active ? 'Active' : 'Inactive'}</div></div><div className="font-mono text-[10px] font-bold">{formatMoney(warehouse.stockValue, currency)}</div></div>)}
              {warehouseRows.length === 0 && <div className="px-4 py-6 text-[11px] text-muted-foreground">No warehouse positions available.</div>}
            </div>
          </div>
        </>
      )}
      {movementOpen && <Modal title="Record stock movement" description="Add a traceable entry to the inventory ledger. Quantity must be positive." onClose={resetMovement}><form onSubmit={submitMovement} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2"><SelectField label="Product" value={form.productId} onChange={(value) => setForm((current) => ({ ...current, productId: value, unitCost: value ? String(suggestedUnitCost(value, current.warehouseId) ?? '') : '' }))} options={products.data?.map((product) => ({ value: product.id, label: `${product.sku} · ${product.name}` })) ?? []} placeholder="Choose product" required testId="select-movement-product" /><SelectField label="Warehouse" value={form.warehouseId} onChange={(value) => setForm((current) => { const cost = current.productId ? suggestedUnitCost(current.productId, value) : undefined; return { ...current, warehouseId: value, ...(cost !== undefined ? { unitCost: String(cost) } : {}) }; })} options={warehouseRows.filter((warehouse) => warehouse.active).map((warehouse) => ({ value: warehouse.id, label: `${warehouse.code} · ${warehouse.name}` }))} placeholder="Choose warehouse" required testId="select-movement-warehouse" /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label="Movement type" value={form.movementType} onChange={(value) => setForm({ ...form, movementType: value })} options={[{ value: 'opening', label: 'Opening balance' }, { value: 'stock_in', label: 'Stock in' }, { value: 'stock_out', label: 'Stock out' }, { value: 'adjustment', label: 'Adjustment (increase)' }]} required testId="select-movement-type" />
          <Field label="Quantity" type="number" min="0.01" step="0.01" required value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} placeholder="0" data-testid="input-movement-quantity" />
          <div><Field label="Unit cost (GHS)" type="number" min="0" step="0.01" required value={form.unitCost} onChange={(event) => setForm({ ...form, unitCost: event.target.value })} placeholder="0.00" data-testid="input-movement-unit-cost" /><p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">Prefilled from this product’s average or latest recorded cost. You can change it for this movement.</p></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2"><div><Field label="Reference" required readOnly value={form.reference} placeholder="Generated automatically" data-testid="input-movement-reference" /><p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">Generated automatically for this movement.</p></div><Field label="Reason (optional)" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Supplier delivery" data-testid="input-movement-reason" /></div>
        {create.isError && <QueryError message="Movement could not be recorded. Check stock rules and try again." />}
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={resetMovement} data-testid="button-cancel-movement">Cancel</Button><Button type="submit" disabled={create.isPending} data-testid="button-save-movement">{create.isPending ? 'Recording…' : 'Record movement'}</Button></div>
      </form></Modal>}
    </div>
  );
}

function InvoicesPage() {
  const invoices = useListInvoices({ query: { queryKey: getListInvoicesQueryKey() } });
  const customers = useWorkflowCustomers();
  const warehouses = useWorkflowWarehouses();
  const products = useWorkflowProducts();
  const tenant = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const create = useCreateInvoice();
  const update = useUpdateInvoiceDraft();
  const deleteDraft = useDeleteInvoiceDraft();
  const post = usePostInvoice();
  const queryClient = useQueryClient();
  const currency = tenant.data?.currency ?? 'GHS';
  const canDeleteDrafts = tenant.data?.currentUser.role === 'Tenant Owner' || tenant.data?.currentUser.role === 'Workspace Admin';
  const today = new Date().toISOString().slice(0, 10);
  const dueDate = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const emptyForm = () => ({ customerId: '', warehouseId: '', issueDate: today, dueDate, notes: '', discountAmount: '0', taxAmount: '0', lines: [{ productId: '', quantity: '1', unitPrice: '' }] });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [open, setOpen] = useState(false);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [deleteInvoiceTarget, setDeleteInvoiceTarget] = useState<NonNullable<typeof invoices.data>[number] | null>(null);
  const [loadedEditInvoiceId, setLoadedEditInvoiceId] = useState<string | null>(null);
  const [editLoadError, setEditLoadError] = useState('');
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState('');
  const [postError, setPostError] = useState('');
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const editInvoiceQuery = useGetInvoice(editingInvoiceId ?? '', {
    query: {
      queryKey: getGetInvoiceQueryKey(editingInvoiceId ?? ''),
      enabled: Boolean(editingInvoiceId),
      staleTime: 0,
      refetchOnWindowFocus: false,
    },
  });
  const editInvoiceReady = !editingInvoiceId || loadedEditInvoiceId === editingInvoiceId;
  useEffect(() => {
    if (!editingInvoiceId || loadedEditInvoiceId === editingInvoiceId || editInvoiceQuery.isLoading || editInvoiceQuery.isFetching) return;
    if (editInvoiceQuery.isError) {
      setEditLoadError('The latest invoice draft could not be loaded. Close this window and try again.');
      return;
    }
    const invoice = editInvoiceQuery.data;
    if (!invoice || invoice.id !== editingInvoiceId) {
      setEditLoadError('The latest invoice draft could not be found. Close this window and refresh the invoice list.');
      return;
    }
    if (invoice.status !== 'draft') {
      setEditLoadError('This invoice has already been posted. Posted invoices cannot be edited.');
      return;
    }
    setForm({
      customerId: invoice.customerId,
      warehouseId: invoice.warehouseId,
      issueDate: invoice.issueDate.slice(0, 10),
      dueDate: invoice.dueDate.slice(0, 10),
      notes: invoice.notes,
      discountAmount: String(invoice.discountAmount),
      taxAmount: String(invoice.taxAmount),
      lines: invoice.lines.map((line) => ({
        productId: line.productId,
        quantity: String(line.quantity),
        unitPrice: String(line.unitPrice),
      })),
    });
    setLoadedEditInvoiceId(invoice.id);
    setEditLoadError('');
  }, [editingInvoiceId, loadedEditInvoiceId, editInvoiceQuery.data, editInvoiceQuery.isError, editInvoiceQuery.isFetching, editInvoiceQuery.isLoading]);
  const filtered = useMemo(() => (invoices.data ?? []).filter((invoice) => {
    const matchesSearch = `${invoice.number} ${invoice.customerName} ${invoice.warehouseName}`.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && (statusFilter === 'all' || invoice.status === statusFilter);
  }), [invoices.data, search, statusFilter]);
  const draftSubtotal = useMemo(() => invoiceDraftTotal(form.lines), [form.lines]);
  const draftDiscount = Number(form.discountAmount) || 0;
  const draftTotal = Math.max(0, Math.round((draftSubtotal - draftDiscount) * 100) / 100);
  const updateLine = (index: number, key: 'productId' | 'quantity' | 'unitPrice', value: string) => setForm((current) => ({ ...current, lines: current.lines.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line) }));
  const closeInvoice = () => {
    setOpen(false);
    setEditingInvoiceId(null);
    setLoadedEditInvoiceId(null);
    setEditLoadError('');
    setForm(emptyForm());
    setFormError('');
    create.reset();
    update.reset();
  };
  const openNewInvoice = () => {
    create.reset();
    update.reset();
    setEditingInvoiceId(null);
    setLoadedEditInvoiceId(null);
    setEditLoadError('');
    setForm(emptyForm());
    setFormError('');
    setSavedMessage('');
    setPostError('');
    setOpen(true);
  };
  const openDraftForEdit = (invoice: NonNullable<typeof invoices.data>[number]) => {
    if (invoice.status !== 'draft') return;
    create.reset();
    update.reset();
    setEditingInvoiceId(invoice.id);
    setLoadedEditInvoiceId(null);
    setEditLoadError('');
    setForm(emptyForm());
    setFormError('');
    setSavedMessage('');
    setPostError('');
    setOpen(true);
  };
  const completeSave = (invoiceId: string, message: string) => {
    void queryClient.invalidateQueries({ queryKey: getListInvoicesQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetInvoiceQueryKey(invoiceId) });
    closeInvoice();
    setSavedMessage(message);
    setViewInvoiceId(invoiceId);
  };
  const submitInvoice = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!editInvoiceReady) {
      setFormError('Wait for the latest invoice draft to finish loading before saving.');
      return;
    }
    if (!form.customerId || !form.warehouseId || !form.issueDate || !form.dueDate || form.lines.length === 0 || form.lines.some((line) => !line.productId || Number(line.quantity) <= 0 || Number(line.unitPrice) < 0)) {
      setFormError('Complete each required field and add at least one valid line item.');
      return;
    }
    if (form.dueDate < form.issueDate) {
      setFormError('The due date cannot be before the issue date.');
      return;
    }
    if (!Number.isFinite(draftDiscount) || draftDiscount < 0 || draftDiscount > draftSubtotal) {
      setFormError('The discount must be between GH₵0.00 and the invoice subtotal.');
      return;
    }
    const data = {
      customerId: form.customerId,
      warehouseId: form.warehouseId,
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      notes: form.notes,
      discountAmount: draftDiscount,
      lines: form.lines.map((line) => ({
        productId: line.productId,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
      })),
    };
    if (editingInvoiceId) {
      update.mutate({ invoiceId: editingInvoiceId, data }, {
        onSuccess: (updated) => completeSave(updated.id, 'Draft updated. Review the details before posting.'),
      });
      return;
    }
    create.mutate({ data }, {
      onSuccess: (created) => completeSave(created.id, 'Draft saved. Review the details before posting.'),
    });
  };
  const postDraft = (invoiceId: string) => {
    setPostError('');
    post.mutate({ invoiceId }, {
      onSuccess: () => {
        setSavedMessage('');
        void queryClient.invalidateQueries({ queryKey: getListInvoicesQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetInvoiceQueryKey(invoiceId) });
        void queryClient.invalidateQueries({ queryKey: getGetInventorySummaryQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListInventoryMovementsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetDashboardActivityQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
        void queryClient.invalidateQueries({ predicate: (entry) => entry.queryKey[0] === '/api/customer-statements' });
      },
      onError: () => setPostError('The invoice could not be posted. Confirm there is enough stock and try again.'),
    });
  };
  const deleteInvoiceDraft = () => {
    if (!deleteInvoiceTarget || !canDeleteDrafts || deleteInvoiceTarget.status !== 'draft') return;
    const invoice = deleteInvoiceTarget;
    deleteDraft.mutate({ invoiceId: invoice.id }, {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListInvoicesQueryKey() });
        void queryClient.removeQueries({ queryKey: getGetInvoiceQueryKey(invoice.id) });
        setDeleteInvoiceTarget(null);
        setSavedMessage(`${invoice.number} draft deleted. Stock and customer balances were not changed.`);
      },
    });
  };
  const hasError = invoices.isError || customers.isError || warehouses.isError || products.isError;

  return (
    <div className="rb-enter">
      <PageHeader eyebrow="Operate / sales ledger" title="Invoices" description="Edit drafts until posting; owners and admins can delete drafts. Posted invoices stay locked and are corrected with credit notes." action={<Button onClick={openNewInvoice} data-testid="button-new-invoice"><FilePlus2 className="h-3.5 w-3.5" /> New invoice</Button>} />
      {savedMessage && <div className="mb-4 flex items-center gap-2 rounded-lg border border-accent/20 bg-accent/5 px-3 py-2.5 text-[11px] font-semibold text-accent" data-testid="status-invoice-saved"><CheckCircle2 className="h-4 w-4" /> {savedMessage}</div>}
      {postError && <div className="mb-4"><QueryError message={postError} /></div>}
      {hasError ? <QueryError message="Invoice workspace data is temporarily unavailable." /> : <TableFrame>
        <div className="flex flex-col justify-between gap-3 border-b border-border p-4 sm:flex-row sm:items-center"><div><h2 className="text-sm font-extrabold">Sales ledger</h2><p className="mt-1 text-[11px] text-muted-foreground">{filtered.length} of {invoices.data?.length ?? 0} invoices</p></div><div className="flex flex-col gap-2 sm:flex-row"><SearchBar value={search} onChange={setSearch} placeholder="Search invoice or customer..." /><SelectField label="Status" value={statusFilter} onChange={setStatusFilter} options={[{ value: 'all', label: 'All statuses' }, { value: 'draft', label: 'Draft' }, { value: 'issued', label: 'Issued' }, { value: 'partially_paid', label: 'Partially paid' }, { value: 'paid', label: 'Paid' }, { value: 'overdue', label: 'Overdue' }, { value: 'cancelled', label: 'Cancelled' }]} testId="select-invoice-status" /></div></div>
        <table className="w-full min-w-[1040px] text-left"><thead><tr className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground"><th className="px-5 py-3 font-medium">Invoice</th><th className="px-4 py-3 font-medium">Customer</th><th className="px-4 py-3 font-medium">Dates</th><th className="px-4 py-3 font-medium">Total</th><th className="px-4 py-3 font-medium">Paid</th><th className="px-4 py-3 font-medium">Status</th><th className="px-5 py-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">
          {invoices.isLoading && [1, 2, 3, 4].map((item) => <tr key={item}><td colSpan={7} className="px-5 py-4"><Skeleton className="h-5 w-full" /></td></tr>)}
           {!invoices.isLoading && filtered.map((invoice) => <tr key={invoice.id} className="text-[11px] transition-colors hover:bg-muted/30" data-testid={`row-invoice-${invoice.id}`}><td className="px-5 py-3.5"><div className="font-mono font-bold text-primary">{invoice.number}</div><div className="mt-1 text-[10px] text-muted-foreground">{invoice.lines.length} line{invoice.lines.length === 1 ? '' : 's'} · {invoice.warehouseName}</div></td><td className="px-4 py-3.5"><div className="font-bold">{invoice.customerName}</div><div className="mt-1 text-[10px] text-muted-foreground">{invoice.notes || 'No notes'}</div></td><td className="px-4 py-3.5"><div>{new Date(invoice.issueDate).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}</div><div className={`mt-1 text-[10px] ${invoice.status === 'overdue' ? 'font-bold text-rose-600' : 'text-muted-foreground'}`}>Due {new Date(invoice.dueDate).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</div></td><td className="px-4 py-3.5 font-mono font-bold">{formatMoneyExact(invoice.total, currency)}</td><td className="px-4 py-3.5 font-mono text-muted-foreground">{formatMoneyExact(invoice.amountPaid, currency)}</td><td className="px-4 py-3.5"><StatusBadge status={invoice.status} /></td><td className="px-5 py-3.5"><div className="flex justify-end gap-1">{invoice.status === 'draft' && <Button variant="secondary" className="min-h-8 px-2.5 text-[10px]" onClick={() => openDraftForEdit(invoice)} data-testid={`button-edit-invoice-${invoice.id}`}><Pencil className="h-3 w-3" /> Edit draft</Button>}{invoice.status === 'draft' && canDeleteDrafts && <Button variant="danger" className="min-h-8 px-2.5 text-[10px]" onClick={() => { deleteDraft.reset(); setDeleteInvoiceTarget(invoice); }} data-testid={`button-delete-invoice-${invoice.id}`}><Trash2 className="h-3 w-3" /> Delete draft</Button>}<Button variant="secondary" className="min-h-8 px-2.5 text-[10px]" onClick={() => setViewInvoiceId(invoice.id)} data-testid={`button-view-invoice-${invoice.id}`}><FileText className="h-3 w-3" /> View / print</Button>{invoice.status === 'draft' && <Button variant="primary" className="min-h-8 px-2.5 text-[10px]" onClick={() => postDraft(invoice.id)} disabled={post.isPending} data-testid={`button-post-invoice-${invoice.id}`}>{post.isPending ? 'Posting…' : 'Post'}</Button>}</div></td></tr>)}
          {!invoices.isLoading && filtered.length === 0 && <tr><td colSpan={7}><EmptyState icon={ReceiptText} title={search || statusFilter !== 'all' ? 'No matching invoices' : 'No invoices yet'} description={search || statusFilter !== 'all' ? 'Try a different search or status filter.' : 'Create a draft to start your sales ledger.'} action={!search && statusFilter === 'all' ? <Button onClick={() => setOpen(true)}><FilePlus2 className="h-3.5 w-3.5" /> New invoice</Button> : undefined} /></td></tr>}
        </tbody></table>
      </TableFrame>}
      {viewInvoiceId && <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-background/90"><AppLoadingScreen compact message="Preparing your invoice…" /></div>}><InvoiceDocumentModal invoiceId={viewInvoiceId} onClose={() => setViewInvoiceId(null)} /></Suspense>}
      {deleteInvoiceTarget && <Modal
        title="Delete this invoice draft?"
        description={`${deleteInvoiceTarget.number} has not been posted. Deleting it permanently removes the draft and its lines.`}
        onClose={() => { if (!deleteDraft.isPending) { setDeleteInvoiceTarget(null); deleteDraft.reset(); } }}
      >
        <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-3 text-[11px] leading-5 text-muted-foreground">
          <div><span className="font-bold text-foreground">Customer:</span> {deleteInvoiceTarget.customerName}</div>
          <div><span className="font-bold text-foreground">Total:</span> {formatMoneyExact(deleteInvoiceTarget.total, currency)}</div>
          <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span>Only draft invoices can be deleted. This does not adjust stock or customer balances. Posted invoices stay in the ledger and must be corrected with a credit note and replacement invoice.</span></div>
        </div>
        {deleteDraft.isError && <div className="mt-3 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-[12px] text-destructive" role="alert" data-testid="status-delete-invoice-error">{deleteDraft.error instanceof Error ? deleteDraft.error.message : 'The draft could not be deleted. Refresh the invoice list and try again.'}</div>}
        <div className="flex justify-end gap-2 pt-4">
          <Button type="button" variant="secondary" onClick={() => { setDeleteInvoiceTarget(null); deleteDraft.reset(); }} disabled={deleteDraft.isPending}>Keep draft</Button>
          <Button type="button" variant="danger" onClick={deleteInvoiceDraft} disabled={deleteDraft.isPending || !canDeleteDrafts} data-testid="button-confirm-delete-invoice">{deleteDraft.isPending ? 'Deleting…' : 'Permanently delete draft'}</Button>
        </div>
      </Modal>}
      {open && <Modal title={editingInvoiceId ? 'Edit invoice draft' : 'New invoice draft'} description={editingInvoiceId ? 'Update the draft details before posting. Stock is not affected until the invoice is posted.' : 'Build the invoice now; posting deducts stock and moves it into the issued ledger.'} onClose={closeInvoice}><form onSubmit={submitInvoice} className="space-y-4">
        {editingInvoiceId && !editInvoiceReady && !editLoadError && <div role="status" className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-[11px] text-muted-foreground">Loading the latest draft details…</div>}
        {editingInvoiceId && editLoadError && <QueryError message={editLoadError} />}
        <fieldset disabled={!editInvoiceReady} className="min-w-0 space-y-4 border-0 p-0 disabled:opacity-60">
        <div className="grid gap-4 sm:grid-cols-2"><SelectField label="Customer" value={form.customerId} onChange={(value) => setForm({ ...form, customerId: value })} options={customers.data?.map((customer) => ({ value: customer.id, label: `${customer.code} · ${customer.name}` })) ?? []} placeholder="Choose customer" required testId="select-invoice-customer" /><SelectField label="Warehouse" value={form.warehouseId} onChange={(value) => setForm({ ...form, warehouseId: value })} options={warehouses.data?.filter((warehouse) => warehouse.active || warehouse.id === form.warehouseId).map((warehouse) => ({ value: warehouse.id, label: `${warehouse.code} · ${warehouse.name}${warehouse.active ? '' : ' · inactive — select an active warehouse'}` })) ?? []} placeholder="Choose warehouse" required testId="select-invoice-warehouse" /></div>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Issue date" type="date" required value={form.issueDate} onChange={(event) => setForm({ ...form, issueDate: event.target.value })} data-testid="input-invoice-issue-date" /><Field label="Due date" type="date" required value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} data-testid="input-invoice-due-date" /></div>
        <div className="rounded-xl border border-border">
          <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3 py-2.5"><span className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Invoice lines</span><button type="button" onClick={() => setForm({ ...form, lines: [...form.lines, { productId: '', quantity: '1', unitPrice: '' }] })} className="inline-flex items-center gap-1 text-[10px] font-bold text-primary hover:underline" data-testid="button-add-invoice-line"><Plus className="h-3 w-3" /> Add line</button></div>
          <div className="space-y-3 p-3">
            {form.lines.map((line, index) => (
              <div key={index} className="grid grid-cols-[minmax(0,1fr)_74px_92px_28px] items-end gap-2" data-testid={`row-invoice-line-${index}`}>
                <SelectField label={index === 0 ? 'Product' : ''} value={line.productId} onChange={(value) => { const selected = products.data?.find((product) => product.id === value); updateLine(index, 'productId', value); if (selected && value !== line.productId) updateLine(index, 'unitPrice', String(selected.sellingPrice)); }} options={products.data?.filter((product) => product.status === 'active' || product.id === line.productId).map((product) => ({ value: product.id, label: product.name })) ?? []} placeholder="Choose" required testId={`select-invoice-line-product-${index}`} />
                <Field label={index === 0 ? 'Qty' : ''} type="number" min="0.01" step="0.01" required value={line.quantity} onChange={(event) => updateLine(index, 'quantity', event.target.value)} data-testid={`input-invoice-line-quantity-${index}`} />
                <Field label={index === 0 ? 'Price incl. tax (GHS)' : ''} type="number" min="0" step="0.01" required value={line.unitPrice} onChange={(event) => updateLine(index, 'unitPrice', event.target.value)} placeholder="0.00" data-testid={`input-invoice-line-price-${index}`} />
                <button type="button" disabled={form.lines.length === 1} onClick={() => setForm({ ...form, lines: form.lines.filter((_, lineIndex) => lineIndex !== index) })} className="mb-0.5 grid h-9 w-7 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-30" aria-label="Remove invoice line" data-testid={`button-remove-invoice-line-${index}`}><X className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
            <div className="grid gap-4 border-t border-border px-3 py-3 sm:grid-cols-[1fr_1fr]">
              <div>
                <Field label="Invoice discount (GH₵)" type="number" min="0" step="0.01" value={form.discountAmount} onChange={(event) => setForm((current) => ({ ...current, discountAmount: event.target.value }))} placeholder="0.00" data-testid="input-invoice-discount" />
                <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">Prices include GETFund 2.5%, NHIL 2.5%, and VAT 15%. Discount reduces the inclusive total; taxes are recalculated internally, never added again. Saving a legacy draft converts it to this policy.</p>
              </div>
              <div className="space-y-1.5 self-end text-[11px]">
                <div className="flex justify-between gap-3"><span className="text-muted-foreground">Subtotal</span><span className="font-mono">{formatMoneyExact(draftSubtotal, currency)}</span></div>
                <div className="flex justify-between gap-3"><span className="text-muted-foreground">Discount</span><span className="font-mono text-primary">−{formatMoneyExact(draftDiscount, currency)}</span></div>
                <div className="flex justify-between gap-3 border-t border-border pt-1.5 text-[12px] font-extrabold"><span>Clean total (tax inclusive)</span><span className="font-mono">{formatMoneyExact(draftTotal, currency)}</span></div>
              </div>
            </div>
        </div>
        <label className="block space-y-1.5"><span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Notes</span><textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={2} placeholder="Optional customer or delivery note" className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2.5 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10" data-testid="input-invoice-notes" /></label>
        </fieldset>
        {formError && <QueryError message={formError} />}
        {create.isError && <QueryError message="Draft could not be created. Check the line items and try again." />}
        {update.isError && <QueryError message="Draft could not be updated. It may have been posted; refresh the invoice list and try again." />}
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={closeInvoice} data-testid="button-cancel-invoice">Cancel</Button><Button type="submit" disabled={create.isPending || update.isPending || !editInvoiceReady || draftTotal <= 0} data-testid="button-save-invoice">{create.isPending || update.isPending ? 'Saving…' : editingInvoiceId ? 'Save changes' : 'Save draft'}</Button></div>
      </form></Modal>}
    </div>
  );
}
function SettingsPage() {
  const tenant = useGetTenantContext({ query: { queryKey: getGetTenantContextQueryKey() } });
  const currentRole = tenant.data?.currentUser.role;
  const canManageSettings = currentRole === 'Tenant Owner' || currentRole === 'Workspace Admin';
  const settings = useGetTenantSettings({
    query: { queryKey: getGetTenantSettingsQueryKey(), enabled: canManageSettings },
  });
  const update = useUpdateTenantSettings();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Record<string, string | number | boolean> | null>(null);
  const current = form ?? (settings.data ? { tradingName: settings.data.tradingName, address: settings.data.address, phone: settings.data.phone, email: settings.data.email, invoicePrefix: settings.data.invoicePrefix, defaultPaymentTerms: settings.data.defaultPaymentTerms, primaryColor: settings.data.primaryColor, secondaryColor: settings.data.secondaryColor, negativeInventoryEnabled: settings.data.negativeInventoryEnabled } : null);
  const setValue = (key: string, value: string | number | boolean) => setForm({ ...(current ?? {}), [key]: value });
  const save = (event: FormEvent) => { event.preventDefault(); if (!current) return; update.mutate({ data: current as never }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetTenantSettingsQueryKey() }); setForm(null); } }); };
  if (tenant.isLoading) {
    return <div className="rb-enter"><PageHeader eyebrow="Workspace / tenant controls" title="Settings" description="Loading workspace access…" /><Skeleton className="h-40" /></div>;
  }
  if (tenant.isError || !tenant.data) {
    return <div className="rb-enter"><PageHeader eyebrow="Workspace / tenant controls" title="Settings" description="Workspace access could not be checked." /><QueryError message="Settings access could not be verified." /></div>;
  }
  if (tenant.data && !canManageSettings) {
    return <div className="rb-enter"><PageHeader eyebrow="Workspace / tenant controls" title="Settings" description="Settings access is limited to the workspace owner and Admins." /><QueryError message="You do not have permission to view workspace settings." /></div>;
  }
  return (
    <div className="rb-enter">
      <PageHeader eyebrow="Workspace / tenant controls" title="Settings" description="Shape the details your team and customers see across MALO." action={<Button form="settings-form" type="submit" disabled={update.isPending || !current} data-testid="button-save-settings"><Check className="h-3.5 w-3.5" /> {update.isPending ? 'Saving…' : 'Save changes'}</Button>} />
      {settings.isError ? <QueryError message="Tenant settings could not be loaded." /> : settings.isLoading ? (
        <div className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]"><Skeleton className="h-[490px]" /><Skeleton className="h-[490px]" /></div>
      ) : current ? (
        <>
          <form id="settings-form" onSubmit={save} className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
            <section className="rounded-xl border border-border bg-card p-5 shadow-xs sm:p-6">
              <div className="mb-6 border-b border-border pb-4"><h2 className="text-sm font-extrabold">Business identity</h2><p className="mt-1 text-[11px] text-muted-foreground">These details anchor invoices and internal views.</p></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Trading name" required value={String(current.tradingName ?? '')} onChange={(event) => setValue('tradingName', event.target.value)} />
                <Field label="Invoice prefix" required value={String(current.invoicePrefix ?? '')} onChange={(event) => setValue('invoicePrefix', event.target.value)} />
                <Field label="Phone" value={String(current.phone ?? '')} onChange={(event) => setValue('phone', event.target.value)} />
                <Field label="Email" type="email" value={String(current.email ?? '')} onChange={(event) => setValue('email', event.target.value)} />
              </div>
              <label className="mt-4 block space-y-1.5"><span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Address</span><textarea value={String(current.address ?? '')} onChange={(event) => setValue('address', event.target.value)} rows={3} className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2.5 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10" /></label>
              <div className="mt-7 border-t border-border pt-5"><h2 className="text-sm font-extrabold">Operating defaults</h2><div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Default payment terms (days)" type="number" min="0" value={String(current.defaultPaymentTerms ?? 0)} onChange={(event) => setValue('defaultPaymentTerms', Number(event.target.value))} /><Field label="Currency" value={settings.data?.currency ?? 'GHS'} disabled /></div><label className="mt-5 flex items-center gap-3 text-[12px] font-semibold"><input type="checkbox" checked={Boolean(current.negativeInventoryEnabled)} onChange={(event) => setValue('negativeInventoryEnabled', event.target.checked)} className="h-4 w-4 accent-primary" /> Allow inventory to go below zero</label></div>
              {update.isError && <div className="mt-5"><QueryError message="Changes could not be saved. Try again." /></div>}
              {!update.isError && !update.isPending && form === null && <div className="mt-5 flex items-center gap-2 text-[11px] text-accent"><Check className="h-3.5 w-3.5" /> All changes are saved.</div>}
            </section>
            <aside className="space-y-5">
              <section className="rounded-xl border border-border bg-card p-5 shadow-xs"><div className="mb-5"><h2 className="text-sm font-extrabold">Brand colors</h2><p className="mt-1 text-[11px] leading-5 text-muted-foreground">Used in your tenant-facing documents and workspace identity.</p></div><div className="space-y-4"><ColorField label="Primary color" value={String(current.primaryColor ?? '#d84a3f')} onChange={(value) => setValue('primaryColor', value)} /><ColorField label="Secondary color" value={String(current.secondaryColor ?? '#1f2937')} onChange={(value) => setValue('secondaryColor', value)} /></div><div className="mt-6 overflow-hidden rounded-xl border border-border"><div className="h-14 bg-primary" /><div className="flex items-center gap-3 bg-card p-3"><LogoMark compact /><div className="text-[11px] font-bold">Document preview</div></div></div></section>
              <section className="rounded-xl border border-border bg-muted/40 p-5"><div className="flex gap-3"><HelpCircle className="mt-0.5 h-4 w-4 text-primary" /><div><h2 className="text-xs font-extrabold">Need to make a larger change?</h2><p className="mt-1 text-[11px] leading-5 text-muted-foreground">Your tenant identity is shared across reports, invoices, and operations. Keep it recognizable.</p></div></div></section>
            </aside>
          </form>
          {(currentRole === 'Tenant Owner' || currentRole === 'Workspace Admin') && (
            <TeamInvitationPanel isOwner={currentRole === 'Tenant Owner'} />
          )}
          {currentRole === 'Tenant Owner' && <WorkspaceMemberRolesPanel />}
        </>
      ) : null}
    </div>
  );
}

function TeamInvitationPanel({ isOwner }: { isOwner: boolean }) {
  const invitation = useCreateTenantInvitation();
  const team = useGetTenantTeam({
    query: {
      queryKey: getGetTenantTeamQueryKey(),
      enabled: isOwner,
      refetchOnMount: 'always',
    },
  });
  const removeMember = useRemoveTenantMember();
  const revokeInvitation = useRevokeTenantInvitation();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'Workspace Admin' | 'Workspace Member'>('Workspace Member');
  const [moduleAccess, setModuleAccess] = useState<WorkspaceModule[]>([]);
  const [sent, setSent] = useState<{ email: string; status: string; role: string } | null>(null);
  const [removed, setRemoved] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TenantTeamMember | null>(null);
  const isRemoving = removeMember.isPending || revokeInvitation.isPending;
  const errorData = (invitation.error as { data?: unknown } | null)?.data;
  const invitationError = errorData && typeof errorData === 'object' && 'error' in errorData && typeof errorData.error === 'string'
    ? errorData.error
    : 'Could not add this teammate. Check the connection and try again.';
  const removeAccess = () => {
    if (!removeTarget) return;
    const onSuccess = () => {
      void queryClient.invalidateQueries({ queryKey: getGetTenantTeamQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getListTenantMembersQueryKey() });
      setRemoved(removeTarget.email);
      setRemoveTarget(null);
    };
    if (removeTarget.status === 'pending' && removeTarget.invitationId) {
      revokeInvitation.mutate({ id: removeTarget.invitationId }, { onSuccess });
    } else {
      removeMember.mutate({ id: removeTarget.id }, { onSuccess });
    }
  };
  const sendInvite = (event: FormEvent) => {
    event.preventDefault();
    setSent(null);
    const redirectUrl = new URL(`${basePath}/sign-up`, window.location.origin).toString();
    invitation.mutate(
      { data: { email: email.trim().toLowerCase(), role: isOwner ? role : 'Workspace Member', ...(isOwner ? { moduleAccess } : {}), redirectUrl } },
      { onSuccess: (result) => {
        setSent({ email: result.email, status: result.status, role: result.role });
        setEmail('');
        setRole('Workspace Member');
        setModuleAccess([]);
        void queryClient.invalidateQueries({ queryKey: getGetTenantTeamQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListTenantMembersQueryKey() });
      } },
    );
  };

  return (
    <>
    <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-xs sm:p-6">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Users className="h-4 w-4" /></div>
        <div><h2 className="text-sm font-extrabold">Team access</h2><p className="mt-1 max-w-2xl text-[11px] leading-5 text-muted-foreground">Add a teammate using their verified sign-in email. New accounts receive an invitation; existing accounts receive workspace access without another signup.</p></div>
      </div>
      <form onSubmit={sendInvite} className="mt-5 space-y-4">
        <fieldset disabled={invitation.isPending} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="w-full max-w-md"><Field label="Teammate email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" /></div>
        {isOwner && <label className="block space-y-1.5"><span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Workspace role</span><select value={role} onChange={(event) => setRole(event.target.value as 'Workspace Admin' | 'Workspace Member')} className="h-10 min-w-44 rounded-lg border border-input bg-background px-3 text-[13px] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/10" data-testid="select-invitation-role"><option value="Workspace Member">Member</option><option value="Workspace Admin">Admin</option></select></label>}
        <Button type="submit" disabled={invitation.isPending || !email.trim()} data-testid="button-send-team-invitation"><Users className="h-3.5 w-3.5" />{invitation.isPending ? 'Adding…' : 'Add teammate'}</Button>
        </fieldset>
        {isOwner ? <ModuleAccessPicker value={moduleAccess} onChange={setModuleAccess} disabled={invitation.isPending} idPrefix="invitation-modules" />
          : <p className="text-[11px] text-muted-foreground">New Members receive your current operational module access. Only the Owner can customize their modules.</p>}
      </form>
      {sent && <p role="status" className="mt-3 text-[11px] font-semibold text-accent">{sent.status === 'active'
        ? `${sent.role.replace('Workspace ', '')} access enabled for ${sent.email}. They can sign in or select “Check access again”.`
        : `${sent.role.replace('Workspace ', '')} invitation sent to ${sent.email}. They should open it using the invited email.`}</p>}
      {removed && <p role="status" className="mt-3 text-[11px] font-semibold text-accent">Workspace access removed for {removed}. Their invoices and activity history are unchanged.</p>}
      {invitation.isError && <p role="alert" className="mt-3 text-[11px] font-semibold text-destructive">{invitationError}</p>}
      {isOwner && (
        <div className="mt-6 border-t border-border pt-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div><h3 className="text-xs font-extrabold">Current access</h3><p className="mt-1 text-[10px] text-muted-foreground">Remove access without deleting the teammate’s historical activity.</p></div>
            <span className="font-mono text-[10px] text-muted-foreground">{team.data?.length ?? 0} people</span>
          </div>
          {team.isLoading ? <p className="py-4 text-[11px] text-muted-foreground">Loading team access…</p>
            : team.isError ? <QueryError message="Team access could not be loaded. Refresh and try again." />
              : team.data?.length ? (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {team.data.map((member) => (
                    <div key={member.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[12px] font-bold">
                          <span>{member.name}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${member.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-muted text-muted-foreground'}`}>
                            {member.status === 'pending' ? 'Invitation pending' : member.role.replace('Workspace ', '')}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[10px] text-muted-foreground">{member.email}</div>
                      </div>
                      <Button
                        type="button"
                        variant="danger"
                        className="min-h-8 shrink-0 px-2.5 text-[10px]"
                        onClick={() => { setRemoved(null); setRemoveTarget(member); }}
                        data-testid={`${member.status === 'pending' ? 'button-revoke-invitation' : 'button-remove-workspace-member'}-${member.id}`}
                      >
                        <Trash2 className="h-3 w-3" />{member.status === 'pending' ? 'Revoke invitation' : 'Remove access'}
                      </Button>
                    </div>
                  ))}
                </div>
              ) : <p className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-[11px] text-muted-foreground">No teammates or pending invitations yet.</p>}
        </div>
      )}
      {(removeMember.isError || revokeInvitation.isError) && <p role="alert" className="mt-3 text-[11px] font-semibold text-destructive">Access could not be removed. Refresh the team list and try again.</p>}
      <p className="mt-4 text-[10px] leading-5 text-muted-foreground">{isOwner
        ? 'Only the MALO owner can grant Admin access. Admins and Members cannot grant themselves access or elevate their own role.'
        : 'Admins can add Members but cannot grant Admin access. Clerk dashboard roles do not grant MALO permissions.'}</p>
    </section>
    {removeTarget && <Modal
      title={removeTarget.status === 'pending' ? 'Revoke invitation?' : 'Remove workspace access?'}
      description={removeTarget.status === 'pending'
        ? `The invitation for ${removeTarget.email} will be revoked. This does not delete their Clerk identity or any historical business records.`
        : `${removeTarget.name} will no longer be able to use MALO. Their Clerk identity, invoices, stock movements, and audit history will remain intact.`}
      onClose={() => { if (!isRemoving) setRemoveTarget(null); }}
    >
      {(removeMember.isError || revokeInvitation.isError) && <div className="mb-4"><QueryError message="The change could not be saved. Refresh the team list and try again." /></div>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => setRemoveTarget(null)} disabled={isRemoving}>Cancel</Button>
        <Button type="button" variant="danger" onClick={removeAccess} disabled={isRemoving} data-testid="button-confirm-remove-workspace-access">
          {isRemoving ? 'Removing…' : removeTarget.status === 'pending' ? 'Revoke invitation' : 'Remove access'}
        </Button>
      </div>
    </Modal>}
    </>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="flex items-center justify-between gap-4"><span className="text-[12px] font-semibold">{label}</span><div className="flex items-center gap-2 rounded-lg border border-input bg-background p-1.5"><input type="color" value={value.startsWith('#') ? value : '#d84a3f'} onChange={(event) => onChange(event.target.value)} className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0" /><input value={value} onChange={(event) => onChange(event.target.value)} className="w-20 bg-transparent px-1 font-mono text-[11px] uppercase outline-none" aria-label={label} /></div></label>;
}

function HomeRedirect() {
  const { isLoading, user } = useMaloAuth();
  if (isLoading) {
    return <ClerkLoadStatus waitingForSession message="Opening MALO…" />;
  }
  return <Redirect to={user ? "/workspace" : "/sign-in"} />;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isLoading, user } = useMaloAuth();
  if (isLoading) {
    return <ClerkLoadStatus waitingForSession message="Checking your secure session…" />;
  }
  if (!user) {
    return <Redirect to="/sign-in" />;
  }
  return <>{children}</>;
}

function ProtectedShell({ children }: { children: ReactNode }) {
  return <ProtectedRoute><WorkspaceAccessGate><AppShell><ModulePageGate>{children}</ModulePageGate></AppShell></WorkspaceAccessGate></ProtectedRoute>;
}

function LoginPage() {
  return (
      <div className="rb-noise flex min-h-[100dvh] items-center justify-center bg-[#e9e3d8] px-5 py-10 sm:px-10">
        <div className="w-full min-w-0 max-w-[440px] rb-enter">
          <div className="mb-10 lg:hidden"><LogoMark compact={false} /></div>
          <div className="mb-8">
            <div className="mb-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-primary">Welcome back</div>
            <h2 className="text-3xl font-extrabold tracking-[-0.06em]">Sign in to MALO</h2>
            <p className="mt-2 text-[13px] leading-6 text-muted-foreground">Use the email and password you set after your workspace invitation.</p>
          </div>
          <ClerkLoadStatus compact />
          <SignIn
            routing="path"
            path={`${basePath}/sign-in`}
            forceRedirectUrl={`${basePath}/workspace`}
            signUpUrl={`${basePath}/sign-up`}
            appearance={{
              elements: {
                footerAction: 'hidden',
              },
            }}
          />
          <div className="my-7 flex items-center gap-3"><div className="h-px flex-1 bg-border" /><span className="font-mono text-[9px] uppercase tracking-[0.15em] text-muted-foreground">Workspace access</span><div className="h-px flex-1 bg-border" /></div>
          <p className="text-center text-[11px] leading-5 text-muted-foreground">Accounts are invitation-only. Ask the workspace owner to invite you.</p>
        </div>
      </div>
  );
}

function InvitationSignUpPage() {
  const { isLoaded, isSignedIn } = useUser();
  const hasInvitationTicket = new URLSearchParams(window.location.search).has('__clerk_ticket');

  if (!isLoaded) return <div className="grid min-h-[100dvh] place-items-center bg-background px-5" aria-label="Checking invitation"><ClerkLoadStatus /></div>;
  if (isSignedIn) return <Redirect to="/workspace" />;
  if (!hasInvitationTicket) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-8">
        <section className="w-full max-w-md rounded-2xl border border-border bg-card p-7 text-center shadow-sm">
          <LogoMark compact />
          <h1 className="mt-6 text-xl font-extrabold tracking-[-0.04em]">Invitation required</h1>
          <p className="mt-2 text-[13px] leading-6 text-muted-foreground">MALO accounts are created by the workspace owner. Open the latest invitation email to join.</p>
          <Link href="/sign-in" className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-[12px] font-bold text-primary-foreground">Back to sign in</Link>
        </section>
      </div>
    );
  }
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-8">
      <SignUp
        routing="path"
        path={`${basePath}/sign-up`}
        forceRedirectUrl={`${basePath}/workspace`}
      />
    </div>
  );
}

function ResetPasswordRedirect() {
  return <Redirect to="/sign-in" />;
}

function OnboardingPage() {
  const [, setLocation] = useLocation();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ tradingName: '', legalName: '', timezone: 'America/New_York' });
  const submit = (event: FormEvent) => { event.preventDefault(); if (step < 2) setStep(2); else { localStorage.setItem('malo-onboarding-complete', 'true'); setLocation('/'); } };
  return (
    <div className="rb-noise min-h-[100dvh] bg-[#e9e3d8]">
      <header className="flex items-center justify-between px-5 py-5 sm:px-10">
        <LogoMark compact={false} />
        <Link href="/login" className="text-[11px] font-bold text-muted-foreground hover:text-foreground" data-testid="link-back-login">Back to sign in</Link>
      </header>
      <main className="mx-auto flex max-w-[1060px] flex-col gap-12 px-5 py-10 md:flex-row md:items-start md:gap-24 md:py-20">
        <div className="max-w-sm md:pt-10">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">First, your operating home</div>
          <h1 className="mt-5 text-[44px] font-extrabold leading-[.98] tracking-[-0.075em] sm:text-[58px]">Make room<br />for <span className="text-primary">clarity.</span></h1>
          <p className="mt-6 text-sm leading-6 text-muted-foreground">Set up the basics once. MALO will keep your day-to-day inventory work anchored to this tenant.</p>
          <div className="mt-10 space-y-4">
            <ProgressStep number="01" label="Business identity" active={step === 1} complete={step > 1} />
            <ProgressStep number="02" label="Operating defaults" active={step === 2} complete={false} />
          </div>
        </div>
        <div className="w-full max-w-[480px] rounded-2xl border border-border bg-card p-6 shadow-md sm:p-8">
          <div className="mb-7 flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Step {step} of 2</div>
              <h2 className="mt-2 text-xl font-extrabold tracking-[-0.04em]">{step === 1 ? 'Tell us about the business' : 'Set the operating rhythm'}</h2>
            </div>
            <div className="font-mono text-[11px] font-medium text-primary">0{step}</div>
          </div>
          <form onSubmit={submit} className="space-y-4">
            {step === 1 ? (
              <>
                <Field label="Trading name" required value={form.tradingName} onChange={(event) => setForm({ ...form, tradingName: event.target.value })} placeholder={BUSINESS_NAME} data-testid="input-onboarding-trading-name" />
                <Field label="Legal name" required value={form.legalName} onChange={(event) => setForm({ ...form, legalName: event.target.value })} placeholder={BUSINESS_NAME} data-testid="input-onboarding-legal-name" />
              </>
            ) : (
              <>
                <div className="block space-y-1.5" role="group" aria-label="Workspace currency">
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Currency</span>
                  <div className="flex h-10 items-center rounded-lg border border-border bg-muted/30 px-3">
                    <span className="font-mono text-[11px] font-bold text-primary">GHS</span>
                    <span className="ml-2 text-[13px]">Ghana cedis</span>
                  </div>
                  <p className="text-[10px] leading-4 text-muted-foreground">All workspace prices and balances use Ghana cedis.</p>
                </div>
                <label className="block space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Timezone</span>
                  <select value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-[13px] outline-none focus:border-primary" data-testid="select-onboarding-timezone">
                    <option value="America/New_York">Eastern Time</option>
                    <option value="America/Chicago">Central Time</option>
                    <option value="America/Denver">Mountain Time</option>
                    <option value="America/Los_Angeles">Pacific Time</option>
                    <option value="Europe/London">London</option>
                  </select>
                </label>
                <div className="rounded-lg border border-accent/20 bg-accent/5 p-3 text-[11px] leading-5 text-accent">GHS is used for all workspace amounts. You can refine tenant details, colors, and invoice defaults later in Settings.</div>
              </>
            )}
            <div className="flex justify-between gap-2 pt-5">
              {step === 2 ? <Button type="button" variant="ghost" onClick={() => setStep(1)} data-testid="button-onboarding-back">Back</Button> : <span />}
              <Button type="submit" disabled={step === 1 && (!form.tradingName || !form.legalName)} data-testid="button-onboarding-next">{step === 1 ? 'Continue' : 'Enter workspace'} <ChevronRight className="h-3.5 w-3.5" /></Button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}

function ProgressStep({ number, label, active, complete }: { number: string; label: string; active: boolean; complete: boolean }) {
  return <div className={`flex items-center gap-3 text-[12px] ${active ? 'font-bold text-foreground' : 'text-muted-foreground'}`}><div className={`grid h-7 w-7 place-items-center rounded-full font-mono text-[10px] ${complete ? 'bg-accent text-accent-foreground' : active ? 'bg-primary text-primary-foreground' : 'border border-border bg-card'}`}>{complete ? <Check className="h-3.5 w-3.5" /> : number}</div>{label}</div>;
}

function ShellRoute({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

function PageLoadingBoundary({ children, message }: { children: ReactNode; message: string }) {
  return <Suspense fallback={<AppLoadingScreen compact message={message} />}>{children}</Suspense>;
}

function Router() {
  return <Switch>
    <Route path="/" component={HomeRedirect} />
    <Route path="/sign-in/*?" component={LoginPage} />
    <Route path="/sign-up/*?" component={InvitationSignUpPage} />
    <Route path="/reset-password/*?" component={ResetPasswordRedirect} />
    <Route path="/login" component={() => <Redirect to="/sign-in" />} />
    <Route path="/onboarding" component={() => <ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
    <Route path="/workspace" component={() => <ProtectedShell><DashboardPage /></ProtectedShell>} />
    <Route path="/customers" component={() => <ProtectedShell><CustomersPage /></ProtectedShell>} />
    <Route path="/products" component={() => <ProtectedShell><ProductsPage /></ProtectedShell>} />
    <Route path="/warehouses" component={() => <ProtectedShell><WarehousesPage /></ProtectedShell>} />
    <Route path="/inventory" component={() => <ProtectedShell><InventoryPage /></ProtectedShell>} />
    <Route path="/invoices" component={() => <ProtectedShell><InvoicesPage /></ProtectedShell>} />
    <Route path="/credit-notes" component={() => <ProtectedShell><PageLoadingBoundary message="Loading credit notes…"><CreditNotesPage /></PageLoadingBoundary></ProtectedShell>} />
    <Route path="/payments" component={() => <ProtectedShell><PageLoadingBoundary message="Loading payments…"><PaymentsPage /></PageLoadingBoundary></ProtectedShell>} />
    <Route path="/returns" component={() => <ProtectedShell><PageLoadingBoundary message="Loading returns…"><ReturnsPage /></PageLoadingBoundary></ProtectedShell>} />
    <Route path="/writeoffs" component={() => <ProtectedShell><PageLoadingBoundary message="Loading write-offs…"><WriteoffsPage /></PageLoadingBoundary></ProtectedShell>} />
    <Route path="/promotions" component={() => <ProtectedShell><PageLoadingBoundary message="Loading marketing…"><PromotionsPage /></PageLoadingBoundary></ProtectedShell>} />
    <Route path="/reports" component={() => <ProtectedShell><PageLoadingBoundary message="Loading reports…"><ReportsPage /></PageLoadingBoundary></ProtectedShell>} />
    <Route path="/settings" component={() => <ProtectedShell><SettingsPage /></ProtectedShell>} />
    <Route component={NotFound} />
  </Switch>;
}

function ClerkRouter() {
  const [, setLocation] = useLocation();
  if (!clerkPubKey) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background px-5 text-center">
        <div className="max-w-lg rounded-xl border border-destructive/20 bg-card p-6">
          <h1 className="font-bold">Clerk sign-in configuration needs attention</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Set VITE_CLERK_PUBLISHABLE_KEY on the frontend service to the complete publishable key from your Clerk application, then rebuild. The current value is missing or does not contain a valid Clerk hostname.</p>
        </div>
      </div>
    );
  }

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      localization={{
        signIn: {
          start: {
            title: 'Sign in to MALO',
            subtitle: 'Use your MALO workspace account',
          },
        },
        signUp: {
          start: {
            title: 'Join MALO',
            subtitle: 'Create your invited workspace account',
          },
        },
      }}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to))}
    >
      <AuthProvider>
        <Router />
      </AuthProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <QueryClientProvider client={queryClient}>
        <ClerkRouter />
      </QueryClientProvider>
    </WouterRouter>
  );
}

export default App;
