import {
  AlertTriangle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Map,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type {
  Customer,
  Delivery,
  DeliveryStatus,
  Depot,
  GpsLog,
  Trip,
  Vehicle,
} from '../../../shared/types/resa';
import { useResa } from '../context/ResaContext';
import { apiUrl } from '../utils/api';
import {
  DELIVERY_STATUS_META,
  VEHICLE_TYPE_LABELS,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { haversineKm, pointInPolygon } from '../utils/geo';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

interface TrackingLookupResult {
  delivery: Delivery;
  trip: Trip | null;
  customer: Customer | null;
  depot: Depot | null;
  vehicle: Vehicle | null;
  driver: { full_name: string; phone_number: string } | null;
  latestGps?: GpsLog | null;
  checkedAt?: string;
}

type ActiveTab = 'login' | 'track';

function getInitialTab(): ActiveTab {
  if (typeof window === 'undefined') return 'login';
  const params = new URLSearchParams(window.location.search);
  return params.get('tab') === 'track' || Boolean(params.get('token')) ? 'track' : 'login';
}

function getInitialTokenFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('token') || '').trim();
}

type StepVisualState = 'done' | 'active' | 'failed' | 'todo';

const PUBLIC_DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  PENDING: 'Disiapkan di Gudang',
  ON_THE_WAY: 'Sedang Diantar',
  DELIVERED: 'Sudah Sampai',
  FAILED: 'Gagal Dikirim',
};

function getStepStates(status: DeliveryStatus): [StepVisualState, StepVisualState, StepVisualState] {
  if (status === 'DELIVERED') return ['done', 'done', 'done'];
  if (status === 'ON_THE_WAY') return ['done', 'active', 'todo'];
  if (status === 'FAILED') return ['done', 'done', 'failed'];
  return ['active', 'todo', 'todo'];
}

export function LoginView() {
  const {
    state,
    stateLoadError,
    wsConnected,
    refreshState,
    loginWithCredentials,
  } = useResa();

  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTab);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retryingState, setRetryingState] = useState(false);

  // Public tracking token lookup
  const [tokenInput, setTokenInput] = useState<string>(getInitialTokenFromUrl);
  const [trackingResult, setTrackingResult] = useState<TrackingLookupResult | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<'car' | 'store'>('car');
  const [mapFocusSeq, setMapFocusSeq] = useState(1);
  const [trackingError, setTrackingError] = useState('');
  const [searchingToken, setSearchingToken] = useState(false);
  const autoSearchedRef = useRef(false);

  const isBackendOffline = Boolean(stateLoadError && !state);

  const handleRetryState = async () => {
    setRetryingState(true);
    try {
      await refreshState();
    } catch (err) {
      console.error('Gagal memuat data aplikasi:', err);
    } finally {
      setRetryingState(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await loginWithCredentials(identifier, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackToken = async (tokenToSearch?: string) => {
    const token = (tokenToSearch ?? tokenInput).trim();
    if (!token) return;
    setTokenInput(token);
    setTrackingError('');
    setSearchingToken(true);
    try {
      const res = await fetch(apiUrl(`/api/tracking/${encodeURIComponent(token)}`));
      const data = await res.json();
      if (!res.ok) {
        setTrackingResult(null);
        setLastCheckedAt(null);
        setTrackingError(data.error || 'Kode lacak tidak ditemukan.');
      } else {
        const result = data as TrackingLookupResult;
        setTrackingResult(result);
        setLastCheckedAt(new Date().toISOString());
        setMapFocusTarget(result.delivery.pod_location ? 'store' : 'car');
        setMapFocusSeq((prev) => prev + 1);
      }
    } catch {
      setTrackingError('Gagal terhubung ke server pelacakan.');
    } finally {
      setSearchingToken(false);
    }
  };

  useEffect(() => {
    if (autoSearchedRef.current) return;
    const urlToken = getInitialTokenFromUrl();
    if (urlToken) {
      autoSearchedRef.current = true;
      void handleTrackToken(urlToken);
    }
  }, []);

  const stepStates = trackingResult ? getStepStates(trackingResult.delivery.status) : null;
  const effectiveCarGps: GpsLog | null = (() => {
    if (!trackingResult || !trackingResult.vehicle) return null;
    if (trackingResult.latestGps) return trackingResult.latestGps;
    const fallbackLoc =
      trackingResult.depot?.location ||
      trackingResult.trip?.planned_route?.[0] ||
      trackingResult.customer?.location ||
      null;
    if (!fallbackLoc) return null;
    return {
      log_id: 0,
      trip_id: trackingResult.trip?.trip_id ?? null,
      vehicle_id: trackingResult.vehicle.vehicle_id,
      location: fallbackLoc,
      speed: 0,
      recorded_at:
        trackingResult.trip?.start_time ||
        trackingResult.trip?.created_at ||
        lastCheckedAt ||
        new Date().toISOString(),
    };
  })();

  const carToStoreKm =
    effectiveCarGps && trackingResult?.customer
      ? haversineKm(effectiveCarGps.location, trackingResult.customer.location)
      : null;

  const trackingPodValid = Boolean(
    trackingResult?.delivery.pod_location &&
      trackingResult.customer &&
      trackingResult.customer.geofence.length >= 3 &&
      pointInPolygon(trackingResult.delivery.pod_location, trackingResult.customer.geofence)
  );
  const trackingPodDistanceKm =
    trackingResult?.delivery.pod_location && trackingResult.customer
      ? haversineKm(trackingResult.delivery.pod_location, trackingResult.customer.location)
      : null;

  return (
    <div className="min-h-screen bg-white text-slate-900 grid grid-cols-1 lg:grid-cols-12">
      {/* LEFT PANEL: Brand Identity & Operational Context */}
      <aside className="lg:col-span-5 relative bg-[#0c1e42] text-blue-50 p-6 sm:p-10 flex flex-col justify-between overflow-hidden">
        <svg
          className="absolute inset-0 w-full h-full opacity-[0.14] pointer-events-none"
          viewBox="0 0 480 720"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <pattern id="resa-geo-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" stroke="#60a5fa" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect width="480" height="720" fill="url(#resa-geo-grid)" />
          <path
            d="M70 590 C115 495, 190 450, 225 355 C260 260, 320 225, 395 130"
            stroke="#38bdf8"
            strokeWidth="26"
            strokeLinecap="round"
            opacity="0.22"
          />
          <path
            d="M70 590 C115 495, 190 450, 225 355 C260 260, 320 225, 395 130"
            stroke="#60a5fa"
            strokeWidth="2.5"
            strokeDasharray="6 6"
          />
          <path
            d="M225 355 C290 380, 345 425, 420 470"
            stroke="#93c5fd"
            strokeWidth="1.5"
            strokeDasharray="4 5"
            opacity="0.65"
          />
          <polygon
            points="310,515 390,505 410,570 330,590"
            fill="#f87171"
            fillOpacity="0.25"
            stroke="#f87171"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          <circle cx="70" cy="590" r="6" fill="#3b82f6" stroke="#eff6ff" strokeWidth="2" />
          <circle cx="225" cy="355" r="5" fill="#38bdf8" stroke="#eff6ff" strokeWidth="2" />
          <circle cx="395" cy="130" r="6" fill="#10b981" stroke="#eff6ff" strokeWidth="2" />
        </svg>

        {/* Top Brand & Pillars */}
        <div className="relative z-10 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-600 border border-blue-400/50 flex items-center justify-center shadow-sm">
                <Truck className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="font-bold text-base tracking-tight text-white leading-tight">
                  RESA Tracking
                </div>
                <div className="text-xs text-blue-200/80">Distribution Control System</div>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-900/90 border border-blue-700/80 text-blue-200">
              Internal
            </span>
          </div>

          <div className="pt-3">
            <h1 className="text-2xl sm:text-[26px] font-bold text-white tracking-tight leading-snug">
              Pengawasan Armada &amp; Keamanan Distribusi Real-Time
            </h1>
            <p className="text-xs sm:text-sm text-blue-200/85 mt-3 leading-relaxed">
              Sistem kontrol operasional Pulau Bangka untuk memantau kepatuhan rute, mendeteksi
              anomali spasial, dan memverifikasi serah terima barang.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex items-start gap-3 p-3.5 rounded-lg bg-white/[0.06] border border-white/10">
              <div className="w-7 h-7 rounded-md bg-blue-500/20 text-blue-300 flex items-center justify-center shrink-0 mt-0.5">
                <Map className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">
                  Koridor Rute &amp; Geofence Toko
                </div>
                <div className="text-xs text-blue-200/75 mt-0.5">
                  Deteksi kendaraan keluar rute atau berhenti di luar area pelanggan resmi.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-lg bg-white/[0.06] border border-white/10">
              <div className="w-7 h-7 rounded-md bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">
                  Peringatan Zona Risiko &amp; Pelabuhan
                </div>
                <div className="text-xs text-blue-200/75 mt-0.5">
                  Alert otomatis saat armada mendekati area rawan, pelabuhan, atau batas pulau.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3.5 rounded-lg bg-white/[0.06] border border-white/10">
              <div className="w-7 h-7 rounded-md bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">Transparansi Token &amp; POD</div>
                <div className="text-xs text-blue-200/75 mt-0.5">
                  Toko mitra dapat melacak kiriman tanpa mengakses data operasional internal.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom System Health Strip */}
        <div className="relative z-10 mt-8 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`relative w-2.5 h-2.5 rounded-full shrink-0 ${
                isBackendOffline
                  ? 'bg-red-400'
                  : wsConnected || state
                    ? 'bg-emerald-400 text-emerald-400 pulse-dot'
                    : 'bg-amber-400'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-medium text-white truncate">
                {isBackendOffline
                  ? 'Koneksi Server Terputus'
                  : state
                    ? 'Layanan Operasional Aktif'
                    : 'Menghubungkan ke Server...'}
              </div>
              <div className="text-xs text-blue-200/70 truncate">
                {isBackendOffline
                  ? 'Port 3000 / MySQL tidak merespons'
                  : 'Pangkalpinang · Sungailiat · Muntok'}
              </div>
            </div>
          </div>

          {isBackendOffline && (
            <button
              type="button"
              onClick={handleRetryState}
              disabled={retryingState}
              className="px-2.5 py-1 rounded bg-red-500/20 border border-red-400/40 text-xs font-medium text-red-100 hover:bg-red-500/30 disabled:opacity-50 shrink-0"
            >
              {retryingState ? 'Memuat...' : 'Muat Ulang'}
            </button>
          )}
        </div>
      </aside>

      {/* RIGHT PANEL: Focused Action Workspace */}
      <section className="lg:col-span-7 bg-slate-50 p-6 sm:p-10 flex flex-col justify-between">
        <div className="w-full max-w-lg mx-auto my-auto space-y-6 py-2">
          {/* Segmented Mode Switcher */}
          <div className="bg-slate-200/80 p-1 rounded-lg grid grid-cols-2 gap-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'login'}
              onClick={() => setActiveTab('login')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs sm:text-sm transition-all ${
                activeTab === 'login'
                  ? 'font-semibold bg-white text-slate-900 shadow-xs'
                  : 'font-medium text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock
                className={`w-4 h-4 ${activeTab === 'login' ? 'text-blue-700' : 'text-slate-500'}`}
              />
              <span>Masuk Internal</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'track'}
              onClick={() => setActiveTab('track')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs sm:text-sm transition-all ${
                activeTab === 'track'
                  ? 'font-semibold bg-white text-slate-900 shadow-xs'
                  : 'font-medium text-slate-600 hover:text-slate-900'
              }`}
            >
              <Search
                className={`w-4 h-4 ${activeTab === 'track' ? 'text-blue-700' : 'text-slate-500'}`}
              />
              <span>Lacak Kiriman</span>
            </button>
          </div>

          {/* Offline Alert Banner */}
          {stateLoadError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 space-y-1.5"
            >
              <div className="font-semibold">Server backend tidak dapat dijangkau</div>
              <p className="text-red-700">
                Pastikan backend Express (port 3000) dan MySQL Laragon aktif, lalu muat ulang.
                Detail: {stateLoadError}
              </p>
              <button
                type="button"
                onClick={handleRetryState}
                disabled={retryingState}
                className="font-semibold underline underline-offset-2 disabled:opacity-50"
              >
                {retryingState ? 'Memuat data...' : 'Coba muat ulang'}
              </button>
            </div>
          )}

          {/* TAB 1: INTERNAL LOGIN */}
          {activeTab === 'login' && (
            <div className="bg-white border border-slate-200/90 rounded-xl p-6 sm:p-7 shadow-xs">
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                  Masuk ke Konsol Operasional
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Gunakan akun terdaftar (Admin Operasional atau Driver Armada).
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="resa-identifier-input"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Nama atau Nomor Telepon
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="resa-identifier-input"
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="Masukkan nama akun atau nomor telepon"
                      autoComplete="username"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="resa-password-input"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="resa-password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      autoComplete="current-password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || isBackendOffline}
                  className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>{submitting ? 'Memverifikasi...' : 'Masuk Sistem'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Pemilik toko ingin cek kiriman?</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('track')}
                  className="font-semibold text-blue-700 hover:text-blue-800 hover:underline"
                >
                  Lacak Kiriman &rarr;
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: TRACKING PORTAL */}
          {activeTab === 'track' && (
            <div className="bg-white border border-slate-200/90 rounded-xl p-6 sm:p-7 shadow-xs space-y-5">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 mb-1">
                  <MapPin className="w-4 h-4" />
                  <span>Untuk Pemilik Toko / Penerima</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                  Lacak Status Pengiriman
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Masukkan kode lacak dari surat jalan atau buka tautan dari admin untuk melihat
                  posisi mobil dan status barang Anda.
                </p>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleTrackToken();
                    }}
                    placeholder="Masukkan kode lacak, contoh: RESA2026PKP..."
                    className="w-full pl-10 pr-3 py-2.5 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleTrackToken()}
                  disabled={searchingToken}
                  className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {searchingToken ? 'Mencari...' : 'Lacak'}
                </button>
              </div>

              {trackingError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {trackingError}
                </div>
              )}

              {!trackingResult && !trackingError && (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/80 p-5 text-center space-y-1.5">
                  <div className="text-xs font-medium text-slate-600">Belum ada pencarian</div>
                  <p className="text-xs text-slate-400">
                    Masukkan kode lacak di atas untuk melihat posisi mobil pengantar dan status
                    kiriman barang Anda saat ini.
                  </p>
                </div>
              )}

              {trackingResult && stepStates && (
                <div className="border-t border-slate-200 pt-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500">Tujuan Pengiriman</div>
                      <h3 className="text-base font-bold text-slate-900 mt-0.5">
                        {trackingResult.customer?.store_name || '—'}
                      </h3>
                      {trackingResult.customer?.address && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {trackingResult.customer.address}
                        </p>
                      )}
                    </div>
                    <StatusTag
                      label={PUBLIC_DELIVERY_STATUS_LABEL[trackingResult.delivery.status]}
                      colorClass={DELIVERY_STATUS_META[trackingResult.delivery.status].colorClass}
                    />
                  </div>

                  {/* 3-Step Progress Stepper */}
                  <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3.5">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {(
                        [
                          { idx: 1, label: 'Siap di Gudang', state: stepStates[0] },
                          { idx: 2, label: 'Sedang Diantar', state: stepStates[1] },
                          {
                            idx: 3,
                            label:
                              trackingResult.delivery.status === 'FAILED'
                                ? 'Gagal Dikirim'
                                : 'Sudah Sampai',
                            state: stepStates[2],
                          },
                        ] as const
                      ).map((step) => (
                        <div key={step.idx} className="space-y-1">
                          <div
                            className={`mx-auto w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                              step.state === 'done'
                                ? 'bg-emerald-600 text-white'
                                : step.state === 'active'
                                  ? 'bg-blue-700 text-white ring-4 ring-blue-100'
                                  : step.state === 'failed'
                                    ? 'bg-red-600 text-white ring-4 ring-red-100'
                                    : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            {step.state === 'done' ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : step.state === 'failed' ? (
                              <X className="w-3.5 h-3.5" />
                            ) : (
                              step.idx
                            )}
                          </div>
                          <div className="text-xs font-medium text-slate-700">{step.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* OpenStreetMap Route & Last-Checked Vehicle Street Map */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        {trackingResult.delivery.pod_location
                          ? 'Peta Lokasi Pengiriman'
                          : 'Peta Lokasi Mobil Terakhir'}
                      </span>
                      {trackingResult.delivery.pod_location ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            trackingPodValid
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-300'
                          }`}
                        >
                          {trackingPodValid
                            ? 'Tiba di Lokasi Toko'
                            : `Tiba di Sekitar Toko${trackingPodDistanceKm !== null ? ` (± ${trackingPodDistanceKm.toFixed(1)} km)` : ''}`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold tabular-nums">
                          <Truck className="w-3 h-3" />
                          <span>
                            {carToStoreKm !== null
                              ? `± ${carToStoreKm.toFixed(1)} km dari toko`
                              : 'Dalam pengantaran'}
                          </span>
                        </span>
                      )}
                    </div>

                    {/* Last-Checked Timestamp & Quick Focus / Re-check Controls */}
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600">
                        Terakhir lokasi dicek:{' '}
                        <strong className="font-mono text-slate-900">
                          {lastCheckedAt ? formatDateTime(lastCheckedAt) : 'Baru saja'}
                        </strong>
                      </span>

                      <div className="flex items-center gap-1.5">
                        {!trackingResult.delivery.pod_location && effectiveCarGps && (
                          <button
                            type="button"
                            onClick={() => {
                              setMapFocusTarget('car');
                              setMapFocusSeq((prev) => prev + 1);
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-medium transition-colors ${
                              mapFocusTarget === 'car'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            <Truck className="w-3 h-3" />
                            <span>Lihat Mobil</span>
                          </button>
                        )}
                        {!trackingResult.delivery.pod_location && trackingResult.customer && (
                          <button
                            type="button"
                            onClick={() => {
                              setMapFocusTarget('store');
                              setMapFocusSeq((prev) => prev + 1);
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-medium transition-colors ${
                              mapFocusTarget === 'store'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Lihat Toko</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={searchingToken}
                          onClick={() => void handleTrackToken()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold transition-colors disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${searchingToken ? 'animate-spin' : ''}`}
                          />
                          <span>Cek Ulang</span>
                        </button>
                      </div>
                    </div>

                    <LeafletMap
                      depots={trackingResult.depot ? [trackingResult.depot] : []}
                      customers={trackingResult.customer ? [trackingResult.customer] : []}
                      trips={
                        trackingResult.trip
                          ? [
                              {
                                ...trackingResult.trip,
                                status:
                                  trackingResult.trip.status === 'PLANNED'
                                    ? 'ON_GOING'
                                    : trackingResult.trip.status,
                              },
                            ]
                          : []
                      }
                      deliveries={[trackingResult.delivery]}
                      vehicles={
                        !trackingResult.delivery.pod_location && trackingResult.vehicle
                          ? [{ ...trackingResult.vehicle, status: 'ON_TRIP' }]
                          : []
                      }
                      users={
                        trackingResult.trip && trackingResult.driver
                          ? [
                              {
                                user_id: trackingResult.trip.driver_id,
                                full_name: trackingResult.driver.full_name,
                                phone_number: trackingResult.driver.phone_number,
                                role: 'DRIVER',
                                created_at: '',
                              },
                            ]
                          : []
                      }
                      gpsLogs={effectiveCarGps ? [effectiveCarGps] : []}
                      selectedTripId={trackingResult.trip?.trip_id ?? null}
                      podMarker={
                        trackingResult.delivery.pod_location
                          ? {
                              location: trackingResult.delivery.pod_location,
                              valid: trackingPodValid,
                              label: trackingResult.customer?.store_name || 'Lokasi Toko',
                            }
                          : null
                      }
                      layers={{
                        serviceAreas: false,
                        riskZones: false,
                        alerts: false,
                        corridors: false,
                        trail: false,
                        depots: true,
                        customers: true,
                        routes: true,
                        vehicles: !trackingResult.delivery.pod_location,
                      }}
                      focusPoint={
                        trackingResult.delivery.pod_location
                          ? {
                              ...trackingResult.delivery.pod_location,
                              zoom: 15,
                              key: mapFocusSeq,
                            }
                          : mapFocusTarget === 'car' && effectiveCarGps
                            ? {
                                ...effectiveCarGps.location,
                                zoom: 12,
                                key: mapFocusSeq,
                              }
                            : trackingResult.customer
                              ? {
                                  ...trackingResult.customer.location,
                                  zoom: 13,
                                  key: mapFocusSeq,
                                }
                              : null
                      }
                      className="h-[260px] w-full rounded-none border-0"
                    />

                    <div className="px-3.5 py-2 bg-white border-t border-slate-200 text-xs text-slate-500 tabular-nums flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {trackingResult.delivery.pod_location
                          ? `Lokasi tiba: ${trackingResult.customer?.store_name || formatCoord(trackingResult.delivery.pod_location)}`
                          : effectiveCarGps
                            ? `Logo mobil pada posisi terakhir (${formatCoord(effectiveCarGps.location)})`
                            : 'Lokasi belum tersedia'}
                      </span>
                      <span className="font-mono">
                        {trackingResult.delivery.delivered_at
                          ? `Tiba: ${formatDateTime(trackingResult.delivery.delivered_at)}`
                          : effectiveCarGps && effectiveCarGps.speed > 1
                            ? `Kecepatan ± ${Math.round(effectiveCarGps.speed)} km/jam`
                            : 'Siap / berhenti sementara'}
                      </span>
                    </div>
                  </div>

                  {/* Structured Details (Plain language for store owners) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 rounded-lg p-3.5 border border-slate-200/70">
                    <div>
                      <div className="text-slate-500">Dikirim dari Gudang</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {trackingResult.depot?.depot_name || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Mobil &amp; Sopir</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {trackingResult.vehicle
                          ? `${VEHICLE_TYPE_LABELS[trackingResult.vehicle.vehicle_type]} (${trackingResult.vehicle.license_plate})`
                          : '—'}{' '}
                        · {trackingResult.driver?.full_name || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Urutan Pengantaran</div>
                      <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                        Ke-{trackingResult.delivery.stop_order} ·{' '}
                        {trackingResult.customer?.store_name || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Waktu Sampai</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {trackingResult.delivery.delivered_at
                          ? `Sudah diterima · ${formatDateTime(trackingResult.delivery.delivered_at)}`
                          : trackingResult.delivery.status === 'FAILED'
                            ? 'Pengiriman gagal'
                            : 'Belum sampai di toko'}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Scope Notice */}
        <div className="w-full max-w-lg mx-auto mt-6 pt-4 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-400">
          <span>RESA Distribution Tracking</span>
          <span>Akses Internal &amp; Mitra Resmi</span>
        </div>
      </section>
    </div>
  );
}
