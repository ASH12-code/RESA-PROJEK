import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileImage,
  Link2,
  MapPin,
  Search,
  ShieldCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { Customer, Delivery, DeliveryStatus } from '../../../shared/types/resa';
import { useResa } from '../context/ResaContext';
import { mediaUrl } from '../utils/api';
import {
  DELIVERY_STATUS_META,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { getShortDriverName, haversineKm, pointInPolygon } from '../utils/geo';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

interface PodValidation {
  hasPod: boolean;
  hasPhoto: boolean;
  isValidGeofence: boolean;
  isCompleteValid: boolean;
  distanceKm: number | null;
}

function evaluatePod(delivery: Delivery, customer: Customer | null): PodValidation {
  const hasPhoto = Boolean(delivery.pod_photo_url);
  if (!delivery.pod_location || !customer) {
    return {
      hasPod: Boolean(delivery.pod_location),
      hasPhoto,
      isValidGeofence: false,
      isCompleteValid: false,
      distanceKm: null,
    };
  }
  const inside =
    customer.geofence.length >= 3
      ? pointInPolygon(delivery.pod_location, customer.geofence)
      : false;
  const distKm = haversineKm(delivery.pod_location, customer.location);
  return {
    hasPod: true,
    hasPhoto,
    isValidGeofence: inside,
    isCompleteValid: inside && hasPhoto,
    distanceKm: distKm,
  };
}

function buildTrackingLink(token: string): string {
  if (typeof window === 'undefined') {
    return `?tab=track&token=${encodeURIComponent(token)}`;
  }
  const basePath = window.location.pathname.endsWith('/')
    ? window.location.pathname
    : `${window.location.pathname}/`;
  return `${window.location.origin}${basePath}?tab=track&token=${encodeURIComponent(token)}`;
}

export function DeliveriesView() {
  const { state, pushToast } = useResa();
  const [statusFilter, setStatusFilter] = useState<'ALL' | DeliveryStatus>('ALL');
  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [vehicleFilter, setVehicleFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<number | null>(null);
  const [zoomedPhotoUrl, setZoomedPhotoUrl] = useState<string | null>(null);

  const enrichedDeliveries = useMemo(() => {
    if (!state) return [];
    return state.deliveries.map((d) => {
      const customer = state.customers.find((c) => c.customer_id === d.customer_id) || null;
      const trip = state.trips.find((t) => t.trip_id === d.trip_id) || null;
      const depot = trip
        ? state.depots.find((dp) => dp.depot_id === trip.depot_id) || null
        : null;
      const vehicle = trip
        ? state.vehicles.find((v) => v.vehicle_id === trip.vehicle_id) || null
        : null;
      const driver = trip
        ? state.users.find((u) => u.user_id === trip.driver_id) || null
        : null;
      const podCheck = evaluatePod(d, customer);
      return {
        delivery: d,
        customer,
        trip,
        depot,
        vehicle,
        driver,
        podCheck,
      };
    });
  }, [state]);

  const summary = useMemo(() => {
    const total = enrichedDeliveries.length;
    const validPod = enrichedDeliveries.filter(
      (i) => i.delivery.status === 'DELIVERED' && i.podCheck.isCompleteValid
    ).length;
    const needReviewPod = enrichedDeliveries.filter(
      (i) => i.delivery.status === 'DELIVERED' && !i.podCheck.isCompleteValid
    ).length;
    const inProgress = enrichedDeliveries.filter(
      (i) => i.delivery.status === 'ON_THE_WAY' || i.delivery.status === 'PENDING'
    ).length;
    const failed = enrichedDeliveries.filter((i) => i.delivery.status === 'FAILED').length;
    return { total, validPod, needReviewPod, inProgress, failed };
  }, [enrichedDeliveries]);

  const visibleDeliveries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedDeliveries.filter(({ delivery, customer, vehicle, driver }) => {
      if (statusFilter !== 'ALL' && delivery.status !== statusFilter) return false;
      if (storeFilter !== 'ALL' && delivery.customer_id !== Number(storeFilter)) return false;
      if (vehicleFilter !== 'ALL' && vehicle?.vehicle_id !== Number(vehicleFilter)) return false;
      if (!q) return true;
      return (
        delivery.tracking_token.toLowerCase().includes(q) ||
        (customer?.store_name.toLowerCase().includes(q) ?? false) ||
        (vehicle?.license_plate.toLowerCase().includes(q) ?? false) ||
        (driver?.full_name.toLowerCase().includes(q) ?? false) ||
        `#${delivery.trip_id}`.includes(q)
      );
    });
  }, [enrichedDeliveries, statusFilter, storeFilter, vehicleFilter, searchQuery]);

  const selectedDetail = useMemo(() => {
    if (selectedDeliveryId === null) return null;
    return (
      enrichedDeliveries.find((item) => item.delivery.delivery_id === selectedDeliveryId) || null
    );
  }, [enrichedDeliveries, selectedDeliveryId]);

  if (!state) return null;

  const selectedPhotoUrl = selectedDetail ? mediaUrl(selectedDetail.delivery.pod_photo_url) : null;

  const copyText = async (key: string, text: string, title: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      pushToast({ title, message, tone: 'success' });
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
    } catch {
      pushToast({ title: 'Salin Manual', message: text, tone: 'info' });
    }
  };

  const renderTrackerStepper = (status: DeliveryStatus) => {
    const steps: { key: DeliveryStatus; label: string }[] = [
      { key: 'PENDING', label: 'Menunggu' },
      { key: 'ON_THE_WAY', label: 'Dalam Perjalanan' },
      { key: 'DELIVERED', label: 'Terkirim (POD)' },
    ];
    const currentIdx =
      status === 'DELIVERED' ? 2 : status === 'ON_THE_WAY' ? 1 : status === 'PENDING' ? 0 : -1;

    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {steps.map((s, idx) => {
          const active = idx <= currentIdx;
          return (
            <React.Fragment key={s.key}>
              <div
                className={`px-2.5 py-1 rounded border font-medium ${
                  active
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-400 border-slate-200'
                }`}
              >
                {s.label}
              </div>
              {idx < steps.length - 1 && (
                <div
                  className={`h-px w-5 ${idx < currentIdx ? 'bg-emerald-500' : 'bg-slate-200'}`}
                />
              )}
            </React.Fragment>
          );
        })}
        {status === 'FAILED' && (
          <StatusTag label="Gagal Kirim" colorClass={DELIVERY_STATUS_META.FAILED.colorClass} />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Stop Pengiriman</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {summary.total}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Lintas {state.trips.length} trip distribusi
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">POD Sah Lengkap (2 Lapis)</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
            {summary.validPod}
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            Sampai di geofence + bukti serah tangan
          </div>
        </div>

        <div
          className={`bg-white border rounded-lg p-4 ${
            summary.needReviewPod > 0 ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200'
          }`}
        >
          <div className="text-xs text-slate-500">POD Perlu Cek</div>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              summary.needReviewPod > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {summary.needReviewPod}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {summary.needReviewPod > 0
              ? 'Luar geofence atau belum ada foto'
              : 'Semua bukti POD lengkap & cocok'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Dalam Proses / Gagal</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {summary.inProgress}
            <span className="text-sm font-normal text-red-600 ml-2">
              / {summary.failed} gagal
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Menunggu atau sedang diantar
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Verifikasi Pengiriman, POD &amp; Link Pelacakan Toko
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bagikan link lacak 1-klik ke pemilik toko dan periksa 2 bukti validasi (koordinat
              geofence &amp; foto bukti serah tangan) melalui tombol Verifikasi.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['ALL', 'Semua'],
                ['PENDING', 'Menunggu'],
                ['ON_THE_WAY', 'Di Jalan'],
                ['DELIVERED', 'Terkirim'],
                ['FAILED', 'Gagal'],
              ] as ['ALL' | DeliveryStatus, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama toko, plat nomor, driver, token, atau #trip..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            />
          </div>

          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            aria-label="Filter Toko"
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
          >
            <option value="ALL">Semua Toko ({state.customers.length})</option>
            {state.customers.map((c) => (
              <option key={c.customer_id} value={c.customer_id}>
                {c.store_name}
              </option>
            ))}
          </select>

          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            aria-label="Filter Armada"
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
          >
            <option value="ALL">Semua Armada ({state.vehicles.length})</option>
            {state.vehicles.map((v) => (
              <option key={v.vehicle_id} value={v.vehicle_id}>
                {v.license_plate}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Deliveries Table (7 Columns - Option A) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-blue-800 text-white border-b border-blue-900">
              <tr>
                <th className="py-3 px-4 font-medium">Trip / Stop</th>
                <th className="py-3 px-4 font-medium">Toko Tujuan</th>
                <th className="py-3 px-4 font-medium">Bagikan ke Toko</th>
                <th className="py-3 px-4 font-medium">Armada &amp; Driver</th>
                <th className="py-3 px-4 font-medium">Validasi POD (2 Lapis)</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleDeliveries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Tidak ada data pengiriman yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                visibleDeliveries.map(({ delivery, customer, vehicle, driver, podCheck }) => {
                  const linkUrl = buildTrackingLink(delivery.tracking_token);
                  const shortDriver = getShortDriverName(driver?.full_name);
                  const linkKey = `link-${delivery.delivery_id}`;
                  const tokenKey = `token-${delivery.delivery_id}`;

                  return (
                    <tr key={delivery.delivery_id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">
                          Trip #{delivery.trip_id}
                        </span>
                        <div className="text-slate-500">Stop #{delivery.stop_order}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {customer?.store_name || '—'}
                        </div>
                        <div className="text-slate-500 truncate max-w-[200px]">
                          {customer?.address || '—'}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                linkKey,
                                linkUrl,
                                'Link Lacak Disalin',
                                `Kirim ke ${customer?.store_name || 'toko'} — penerima cukup klik link.`
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              copiedKey === linkKey
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                            }`}
                          >
                            {copiedKey === linkKey ? (
                              <>
                                <Check className="w-3 h-3" /> Link Disalin
                              </>
                            ) : (
                              <>
                                <Link2 className="w-3 h-3" /> Salin Link
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                tokenKey,
                                delivery.tracking_token,
                                'Token Disalin',
                                delivery.tracking_token
                              )
                            }
                            title={`Salin token: ${delivery.tracking_token}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-slate-900 text-[11px] font-mono"
                          >
                            {copiedKey === tokenKey ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>Token</span>
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-medium text-slate-900">
                            {vehicle?.license_plate || '—'}
                          </span>
                          {shortDriver && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                              {shortDriver}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500">{driver?.full_name || '—'}</div>
                      </td>

                      <td className="py-3 px-4">
                        {delivery.pod_location ? (
                          <div className="flex flex-col items-start gap-1">
                            {podCheck.isValidGeofence ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <ShieldCheck className="w-3 h-3" /> Sampai · Dalam Geofence
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300">
                                <AlertTriangle className="w-3 h-3" /> Luar Geofence
                                {podCheck.distanceKm !== null
                                  ? ` (± ${podCheck.distanceKm.toFixed(2)} km)`
                                  : ''}
                              </span>
                            )}

                            {podCheck.hasPhoto ? (
                              <button
                                type="button"
                                onClick={() => setSelectedDeliveryId(delivery.delivery_id)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                              >
                                <FileImage className="w-3 h-3" /> Bukti Serah Tangan
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">
                                <Camera className="w-3 h-3" /> Belum Foto Serah
                              </span>
                            )}

                            <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                              {formatDateTime(delivery.delivered_at)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Belum POD</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <StatusTag
                          label={DELIVERY_STATUS_META[delivery.status].label}
                          colorClass={DELIVERY_STATUS_META[delivery.status].colorClass}
                        />
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedDeliveryId(delivery.delivery_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:border-blue-500 hover:text-blue-700 rounded transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Verifikasi</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* POD Verification Modal (2 Side-by-Side Validations) */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-5xl w-full max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="px-6 py-4 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between rounded-t-lg sticky top-0 z-10">
              <div className="flex items-center gap-3 min-w-0">
                <h2 className="text-base font-semibold text-white truncate">
                  Verifikasi POD · {selectedDetail.customer?.store_name || 'Pengiriman'}
                </h2>
                <StatusTag
                  label={DELIVERY_STATUS_META[selectedDetail.delivery.status].label}
                  colorClass={DELIVERY_STATUS_META[selectedDetail.delivery.status].colorClass}
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedDeliveryId(null)}
                className="text-blue-200 hover:text-white shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Stepper + Trip Info */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  <span className="font-mono font-semibold text-slate-900">
                    Trip #{selectedDetail.delivery.trip_id} · Stop #
                    {selectedDetail.delivery.stop_order}
                  </span>{' '}
                  · Armada{' '}
                  <strong className="font-mono">
                    {selectedDetail.vehicle?.license_plate || '—'}
                  </strong>{' '}
                  ({selectedDetail.driver?.full_name || '—'})
                </div>
                {renderTrackerStepper(selectedDetail.delivery.status)}
              </div>

              {/* 2 Natural Validation Banners */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Banner 1: Bukti Pengiriman Sudah Sampai */}
                {selectedDetail.delivery.pod_location ? (
                  selectedDetail.podCheck.isValidGeofence ? (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">Bukti Pengiriman Sudah Sampai</div>
                        <div className="text-emerald-800 mt-0.5">
                          Koordinat sah di dalam geofence toko
                          {selectedDetail.podCheck.distanceKm !== null
                            ? ` (± ${Math.round(selectedDetail.podCheck.distanceKm * 1000)} m dari titik toko)`
                            : ''}
                          .
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-md border border-amber-300 bg-amber-50 p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">
                          Bukti Pengiriman Sudah Sampai (Perlu Cek)
                        </div>
                        <div className="text-amber-900 mt-0.5">
                          Koordinat tercatat di luar geofence toko (jarak{' '}
                          {selectedDetail.podCheck.distanceKm !== null
                            ? `± ${selectedDetail.podCheck.distanceKm.toFixed(2)} km`
                            : '—'}
                          ). Cocokkan dengan foto bukti serah tangan.
                        </div>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-slate-800">
                        Bukti Pengiriman Sudah Sampai
                      </div>
                      <div className="mt-0.5">
                        Belum direkam. Peta menampilkan geofence toko tujuan dan posisi armada.
                      </div>
                    </div>
                  </div>
                )}

                {/* Banner 2: Bukti Serah Tangan */}
                {selectedPhotoUrl ? (
                  <div className="rounded-md border border-blue-200 bg-blue-50 p-3.5 flex items-start gap-2.5 text-xs text-blue-950">
                    <FileImage className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">Bukti Serah Tangan</div>
                      <div className="text-blue-900 mt-0.5">
                        Foto terunggah · Tujuan{' '}
                        <strong>{selectedDetail.customer?.store_name || 'Toko'}</strong> ·{' '}
                        <span className="font-mono">
                          {formatDateTime(selectedDetail.delivery.delivered_at)}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 flex items-start gap-2 text-xs text-slate-600">
                    <Camera className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-slate-800">Bukti Serah Tangan</div>
                      <div className="mt-0.5">
                        Menunggu pengemudi memfoto surat serah terima bertanda tangan di lokasi.
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Side-by-side: Left = Geofence Map, Right = Signed Receipt Photo */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Bukti Pengiriman Sudah Sampai
                    </span>
                    <span
                      className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full ${
                        !selectedDetail.delivery.pod_location
                          ? 'bg-slate-200 text-slate-700'
                          : selectedDetail.podCheck.isValidGeofence
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {!selectedDetail.delivery.pod_location
                        ? 'Live Tracking'
                        : selectedDetail.podCheck.isValidGeofence
                          ? 'Dalam Geofence'
                          : 'Luar Geofence'}
                    </span>
                  </div>

                  <LeafletMap
                    depots={selectedDetail.depot ? [selectedDetail.depot] : []}
                    customers={selectedDetail.customer ? [selectedDetail.customer] : []}
                    trips={selectedDetail.trip ? [selectedDetail.trip] : []}
                    deliveries={[selectedDetail.delivery]}
                    vehicles={
                      !selectedDetail.delivery.pod_location && selectedDetail.vehicle
                        ? [selectedDetail.vehicle]
                        : []
                    }
                    users={state.users}
                    gpsLogs={state.gps_logs}
                    selectedTripId={selectedDetail.trip?.trip_id ?? null}
                    podMarker={
                      selectedDetail.delivery.pod_location
                        ? {
                            location: selectedDetail.delivery.pod_location,
                            valid: selectedDetail.podCheck.isValidGeofence,
                            label: selectedDetail.customer?.store_name || undefined,
                          }
                        : null
                    }
                    layers={{
                      serviceAreas: false,
                      riskZones: false,
                      alerts: false,
                      trail: false,
                    }}
                    focusPoint={
                      selectedDetail.delivery.pod_location
                        ? {
                            ...selectedDetail.delivery.pod_location,
                            zoom: 15,
                            key: selectedDetail.delivery.delivery_id,
                          }
                        : selectedDetail.customer
                          ? {
                              ...selectedDetail.customer.location,
                              zoom: 14,
                              key: selectedDetail.delivery.delivery_id,
                            }
                          : null
                    }
                    className="h-[290px] w-full rounded-none border-0"
                  />

                  <div className="px-3.5 py-2 bg-white border-t border-slate-200 text-[11px] font-mono text-slate-600">
                    {selectedDetail.delivery.pod_location
                      ? `Koordinat POD: ${formatCoord(selectedDetail.delivery.pod_location)} · ${formatDateTime(selectedDetail.delivery.delivered_at)}`
                      : 'Menunggu titik POD saat pengiriman selesai.'}
                  </div>
                </div>

                {/* Right Panel: Bukti Serah Tangan Photo */}
                <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Bukti Serah Tangan
                    </span>
                    {selectedPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setZoomedPhotoUrl(selectedPhotoUrl)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>Perbesar Foto</span>
                      </button>
                    )}
                  </div>

                  <div className="h-[290px] bg-slate-900 flex items-center justify-center p-2 overflow-hidden">
                    {selectedPhotoUrl ? (
                      <img
                        src={selectedPhotoUrl}
                        alt={`Bukti Serah Tangan ${selectedDetail.customer?.store_name || ''}`}
                        onClick={() => setZoomedPhotoUrl(selectedPhotoUrl)}
                        className="w-full h-full object-contain cursor-zoom-in rounded"
                      />
                    ) : (
                      <div className="text-center text-slate-400 text-xs space-y-2 px-6">
                        <Camera className="w-8 h-8 mx-auto text-slate-500" />
                        <div>Belum ada foto bukti serah tangan dari pengemudi.</div>
                      </div>
                    )}
                  </div>

                  <div className="px-3.5 py-2 bg-white border-t border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Tujuan:{' '}
                      <strong className="text-slate-800">
                        {selectedDetail.customer?.store_name || '—'}
                      </strong>
                    </span>
                    <span className="font-mono text-slate-500">
                      {selectedDetail.delivery.delivered_at
                        ? formatDateTime(selectedDetail.delivery.delivered_at)
                        : 'Menunggu unggah'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Easy 1-Click Shareable Tracking Link Box for Store Owner */}
              <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-blue-900 flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-blue-700" />
                    <span>Link Pelacakan Langsung untuk Pemilik Toko</span>
                  </div>
                  <span className="text-[11px] text-blue-700">
                    Cukup klik — tanpa mengetik token
                  </span>
                </div>

                <div className="bg-white border border-blue-200 rounded-md px-3 py-2 text-xs font-mono text-slate-700 break-all">
                  {buildTrackingLink(selectedDetail.delivery.tracking_token)}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        `modal-link-${selectedDetail.delivery.delivery_id}`,
                        buildTrackingLink(selectedDetail.delivery.tracking_token),
                        'Link Lacak Disalin',
                        'Siap dikirim via WhatsApp ke pemilik toko.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                  >
                    {copiedKey === `modal-link-${selectedDetail.delivery.delivery_id}` ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Link Disalin
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" /> Salin Link Lacak
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        `modal-token-${selectedDetail.delivery.delivery_id}`,
                        selectedDetail.delivery.tracking_token,
                        'Token Disalin',
                        selectedDetail.delivery.tracking_token
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-medium"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Token Saja</span>
                  </button>

                  <a
                    href={buildTrackingLink(selectedDetail.delivery.tracking_token)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-medium ml-auto"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Pratinjau Tampilan Toko</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Zoom Lightbox for Bukti Serah Tangan */}
      {zoomedPhotoUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setZoomedPhotoUrl(null)}
        >
          <div className="max-w-4xl w-full space-y-2.5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white">
              <span className="text-sm font-semibold">Pratinjau Penuh · Bukti Serah Tangan</span>
              <button
                type="button"
                onClick={() => setZoomedPhotoUrl(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-white/15 hover:bg-white/25 text-xs font-medium"
              >
                <X className="w-4 h-4" /> Tutup
              </button>
            </div>
            <img
              src={zoomedPhotoUrl}
              alt="Bukti Serah Tangan Penuh"
              className="w-full max-h-[84vh] object-contain rounded-lg bg-slate-950 border border-slate-700"
            />
          </div>
        </div>
      )}
    </div>
  );
}
