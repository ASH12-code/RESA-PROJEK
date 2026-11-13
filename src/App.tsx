import {
  AlertTriangle,
  Database,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  PackageCheck,
  RotateCcw,
  Route,
  Truck,
  UserCircle2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { AlertsView } from './components/AlertsView';
import { DashboardView } from './components/DashboardView';
import { DeliveriesView } from './components/DeliveriesView';
import { DriverPanelView } from './components/DriverPanelView';
import { LoginView } from './components/LoginView';
import { MasterDataView } from './components/MasterDataView';
import { ReportsView } from './components/ReportsView';
import { TrackingMapView } from './components/TrackingMapView';
import { TripsView } from './components/TripsView';
import { ResaProvider, useResa } from './context/ResaContext';
import type { UserRole } from './types/resa';
import { ROLE_LABELS } from './utils/formatters';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dasbor Utama',
    icon: LayoutDashboard,
    roles: ['OWNER', 'ADMIN'],
  },
  {
    id: 'map',
    label: 'Peta Tracking',
    icon: Map,
    roles: ['OWNER', 'ADMIN'],
  },
  {
    id: 'trips',
    label: 'Manajemen Trip',
    icon: Route,
    roles: ['OWNER', 'ADMIN'],
  },
  {
    id: 'driver',
    label: 'Panel Driver',
    icon: Truck,
    roles: ['DRIVER', 'ADMIN'],
  },
  {
    id: 'deliveries',
    label: 'Pengiriman & POD',
    icon: PackageCheck,
    roles: ['OWNER', 'ADMIN', 'RECEIVER'],
  },
  {
    id: 'alerts',
    label: 'Alerts Keamanan',
    icon: AlertTriangle,
    roles: ['OWNER', 'ADMIN'],
  },
  {
    id: 'master',
    label: 'Data Master',
    icon: Database,
    roles: ['ADMIN', 'OWNER'],
  },
  {
    id: 'reports',
    label: 'Laporan',
    icon: FileBarChart2,
    roles: ['OWNER', 'ADMIN'],
  },
];

function getDefaultTabForRole(role: UserRole): string {
  if (role === 'DRIVER') return 'driver';
  if (role === 'RECEIVER') return 'deliveries';
  return 'dashboard';
}

function ResaShell() {
  const {
    state,
    loading,
    wsConnected,
    currentUser,
    toasts,
    dismissToast,
    loginAsRole,
    logout,
    resetToSeed,
  } = useResa();

  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const allowedNav = useMemo(() => {
    if (!currentUser) return [];
    return NAV_ITEMS.filter((item) => item.roles.includes(currentUser.role));
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    const isAllowed = allowedNav.some((item) => item.id === activeTab);
    if (!isAllowed) {
      setActiveTab(getDefaultTabForRole(currentUser.role));
    }
  }, [currentUser, allowedNav, activeTab]);

  if (loading && !state) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600">Memuat sistem distribusi RESA...</div>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginView />;
  }

  const openAlertsCount =
    state?.alerts.filter((a) => a.status === 'NEW').length || 0;
  const activeNavMeta =
    allowedNav.find((n) => n.id === activeTab) || allowedNav[0];

  const handleSwitchDemoRole = (role: UserRole) => {
    const user = loginAsRole(role);
    if (user) {
      setActiveTab(getDefaultTabForRole(role));
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Deep Blue Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-blue-950 text-blue-50 border-r border-blue-900 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-3.5 bg-blue-900/70 border-b border-blue-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-blue-600 border border-blue-500 flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-sm tracking-tight text-white truncate">
              RESA Tracking
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-blue-200 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-blue-200 hover:bg-blue-900/80 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'alerts' && openAlertsCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono bg-red-600 text-white rounded">
                    {openAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom User Profile & Quick Demo Switch */}
        <div className="p-4 border-t border-blue-900 space-y-3 bg-blue-950">
          <div className="flex items-center gap-2.5">
            <UserCircle2 className="w-8 h-8 text-blue-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {currentUser.full_name}
              </div>
              <div className="text-[11px] text-blue-300 truncate">
                {ROLE_LABELS[currentUser.role]}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-blue-300 mb-1">
              Ganti Peran Demo:
            </label>
            <select
              value={currentUser.role}
              onChange={(e) => handleSwitchDemoRole(e.target.value as UserRole)}
              className="w-full px-2.5 py-1.5 text-xs bg-blue-900 border border-blue-800 text-white rounded focus:outline-none focus:ring-1 focus:ring-blue-400"
            >
              <option value="OWNER">Owner</option>
              <option value="ADMIN">Admin Operasional</option>
              <option value="DRIVER">Driver Armada</option>
              <option value="RECEIVER">Penerima / Toko</option>
            </select>
          </div>

          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-100 hover:text-white bg-blue-900 hover:bg-blue-800 border border-blue-800 rounded transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar 3-Zone Contract (Blue Theme) */}
        <header className="bg-blue-800 text-white border-b border-blue-900 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded border border-blue-600 bg-blue-700 text-white hover:bg-blue-600"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-blue-200 hidden sm:inline">RESA Bangka</span>
              <span className="text-blue-400 hidden sm:inline">/</span>
              <h1 className="font-semibold text-white truncate">
                {activeNavMeta?.label || 'Operasional'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 text-xs text-blue-100">
              <span
                className={`w-2 h-2 rounded-full ${
                  wsConnected ? 'bg-emerald-400' : 'bg-amber-300'
                }`}
              />
              <span>{wsConnected ? 'Live Terhubung' : 'Menyambung Ulang'}</span>
            </div>

            {currentUser.role === 'ADMIN' && (
              <button
                type="button"
                onClick={resetToSeed}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 bg-white hover:bg-blue-50 border border-blue-200 rounded-md whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Data Demo</span>
              </button>
            )}
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && <DashboardView onNavigate={setActiveTab} />}
          {activeTab === 'map' && <TrackingMapView />}
          {activeTab === 'trips' && <TripsView />}
          {activeTab === 'driver' && <DriverPanelView />}
          {activeTab === 'deliveries' && <DeliveriesView />}
          {activeTab === 'alerts' && <AlertsView />}
          {activeTab === 'master' && <MasterDataView />}
          {activeTab === 'reports' && <ReportsView />}
        </main>
      </div>

      {/* Real-time Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none">
          {toasts.map((t) => {
            const borderTone =
              t.tone === 'danger'
                ? 'border-red-300 bg-red-50 text-red-900'
                : t.tone === 'warning'
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : t.tone === 'success'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-900';

            return (
              <div
                key={t.id}
                className={`pointer-events-auto border rounded-lg p-3.5 shadow-md flex items-start justify-between gap-3 ${borderTone}`}
              >
                <div className="text-xs">
                  <div className="font-semibold">{t.title}</div>
                  <div className="mt-0.5 opacity-90">{t.message}</div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  className="opacity-60 hover:opacity-100 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ResaProvider>
      <ResaShell />
    </ResaProvider>
  );
}
