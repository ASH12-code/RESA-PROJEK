import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  Map as MapIcon,
  Plus,
  Search,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { Delivery, LatLng, Trip, TripStatus } from '../../../shared/types/resa';
import { useResa } from '../context/ResaContext';
import {
  DELIVERY_STATUS_META,
  TRIP_STATUS_META,
  VEHICLE_TYPE_LABELS,
  formatDateTime,
} from '../utils/formatters';
import {
  generateCorridorPolygon,
  getShortDriverName,
  totalPolylineKm,
} from '../utils/geo';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

interface TripsViewProps {
  onNavigate?: (tab: string) => void;
}

export function TripsView({ onNavigate }: TripsViewProps) {
  const { state, currentUser, createTrip, updateTripStatus, pushToast } = useResa();
  const [statusFilter, setStatusFilter] = useState<'ALL' | TripStatus>('ALL');
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [detailTrip, setDetailTrip] = useState<Trip | null>(null);
  const [copiedTokenId, setCopiedTokenId] = useState<number | null>(null);

  // Create form state
  const [vehicleId, setVehicleId] = useState<string>('');
  const [driverId, setDriverId] = useState<string>('');
  const [depotId, setDepotId] = useState<string>('');
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<number[]>([]);
  const [corridorWidth, setCorridorWidth] = useState<number>(1100);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = currentUser?.role === 'ADMIN';

  const busyVehicleIds = useMemo(() => {
    if (!state) return new Set<number>();
    return new Set(
      state.trips
        .filter((t) => t.status === 'ON_GOING' || t.status === 'PLANNED')
        .map((t) => t.vehicle_id)
    );
  }, [state]);

  const busyDriverTripById = useMemo(() => {
    const map = new Map<number, number>();
    if (!state) return map;
    for (const t of state.trips) {
      if (t.status === 'ON_GOING' || t.status === 'PLANNED') {
        if (!map.has(t.driver_id)) map.set(t.driver_id, t.trip_id);
      }
    }
    return map;
  }, [state]);

  const availableVehicles = useMemo(() => {
    if (!state) return [];
    return state.vehicles.filter(
      (v) => v.status === 'AVAILABLE' && !busyVehicleIds.has(v.vehicle_id)
    );
  }, [state, busyVehicleIds]);

  const drivers = useMemo(
    () => state?.users.filter((u) => u.role === 'DRIVER') || [],
    [state]
  );

  const availableDrivers = useMemo(
    () => drivers.filter((d) => !busyDriverTripById.has(d.user_id)),
    [drivers, busyDriverTripById]
  );

  const filteredTrips = useMemo(() => {
    if (!state) return [];
    const q = search.trim().toLowerCase();
    return state.trips.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      const v = state.vehicles.find((veh) => veh.vehicle_id === t.vehicle_id);
      const d = state.users.find((u) => u.user_id === t.driver_id);
      const dep = state.depots.find((dp) => dp.depot_id === t.depot_id);
      return (
        `#${t.trip_id}`.includes(q) ||
        (v?.license_plate.toLowerCase().includes(q) ?? false) ||
        (d?.full_name.toLowerCase().includes(q) ?? false) ||
        (dep?.depot_name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [state, statusFilter, search]);

  // Live preview route + corridor + numbered stops for the Create Trip modal
  const createPreview = useMemo(() => {
    if (!state || !depotId) return null;
    const depot = state.depots.find((d) => d.depot_id === Number(depotId));
    if (!depot) return null;

    const selectedCustomers = selectedCustomerIds
      .map((cid) => state.customers.find((c) => c.customer_id === cid))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    const plannedRoute: LatLng[] = [depot.location];
    for (const c of selectedCustomers) {
      const prev = plannedRoute[plannedRoute.length - 1];
      plannedRoute.push({
        lat: Number(((prev.lat + c.location.lat) / 2).toFixed(6)),
        lng: Number(((prev.lng + c.location.lng) / 2).toFixed(6)),
      });
      plannedRoute.push(c.location);
    }

    const previewTrip: Trip | null =
      selectedCustomers.length > 0
        ? {
            trip_id: -1,
            vehicle_id: Number(vehicleId) || 0,
            driver_id: Number(driverId) || 0,
            depot_id: depot.depot_id,
            planned_route: plannedRoute,
            route_corridor: generateCorridorPolygon(plannedRoute, corridorWidth || 1100),
            start_time: null,
            end_time: null,
            status: 'PLANNED',
            created_at: new Date().toISOString(),
          }
        : null;

    const previewDeliveries: Delivery[] = selectedCustomers.map((c, idx) => ({
      delivery_id: -(idx + 1),
      trip_id: -1,
      customer_id: c.customer_id,
      stop_order: idx + 1,
      tracking_token: 'PREVIEW',
      status: 'PENDING',
      pod_location: null,
      delivered_at: null,
    }));

    return {
      depot,
      selectedCustomers,
      previewTrip,
      previewDeliveries,
      distanceKm: totalPolylineKm(plannedRoute),
    };
  }, [state, depotId, selectedCustomerIds, corridorWidth, vehicleId, driverId]);

  if (!state) return null;

  const openCreateModal = () => {
    setVehicleId(availableVehicles[0]?.vehicle_id ? String(availableVehicles[0].vehicle_id) : '');
    setDriverId(availableDrivers[0]?.user_id ? String(availableDrivers[0].user_id) : '');
    setDepotId(state.depots[0]?.depot_id ? String(state.depots[0].depot_id) : '');
    setSelectedCustomerIds([]);
    setFormError('');
    setShowCreateModal(true);
  };

  const toggleCustomerStop = (cid: number) => {
    setSelectedCustomerIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const moveCustomerStop = (index: number, direction: -1 | 1) => {
    setSelectedCustomerIds((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleCopyToken = async (deliveryId: number, token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedTokenId(deliveryId);
      pushToast({
        title: 'Token Disalin',
        message: `Tracking token ${token} siap dikirim ke toko penerima.`,
        tone: 'success',
      });
      window.setTimeout(() => {
        setCopiedTokenId((curr) => (curr === deliveryId ? null : curr));
      }, 2200);
    } catch {
      pushToast({
        title: 'Gagal Menyalin',
        message: 'Salin manual token dari kolom tabel.',
        tone: 'warning',
      });
    }
  };

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!vehicleId || !driverId || !depotId || selectedCustomerIds.length === 0) {
      setFormError('Lengkapi depot, kendaraan tersedia, driver tersedia, dan minimal 1 toko tujuan.');
      return;
    }
    setSubmitting(true);
    try {
      await createTrip({
        vehicle_id: Number(vehicleId),
        driver_id: Number(driverId),
        depot_id: Number(depotId),
        customer_ids: selectedCustomerIds,
        corridor_width_m: corridorWidth,
      });
      setShowCreateModal(false);
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (tripId: number, nextStatus: TripStatus) => {
    try {
      await updateTripStatus(tripId, nextStatus);
      if (detailTrip && detailTrip.trip_id === tripId) {
        setDetailTrip((prev) => (prev ? { ...prev, status: nextStatus } : null));
      }
    } catch (err) {
      pushToast({
        title: 'Gagal Mengubah Status',
        message: (err as Error).message,
        tone: 'danger',
      });
    }
  };

  const currentDetailTrip = detailTrip
    ? state.trips.find((t) => t.trip_id === detailTrip.trip_id) || detailTrip
    : null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['ALL', 'Semua'],
                ['PLANNED', 'Direncanakan'],
                ['ON_GOING', 'Berjalan'],
                ['COMPLETED', 'Selesai'],
                ['CANCELLED', 'Batal'],
              ] as ['ALL' | TripStatus, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari plat nomor, driver, depot..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-60"
            />
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Trip Baru</span>
          </button>
        )}
      </div>

      {/* Trips Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-blue-800 text-white border-b border-blue-900">
              <tr>
                <th className="py-3 px-4 font-medium">ID Trip</th>
                <th className="py-3 px-4 font-medium">Kendaraan</th>
                <th className="py-3 px-4 font-medium">Driver</th>
                <th className="py-3 px-4 font-medium">Depot Asal</th>
                <th className="py-3 px-4 font-medium">Mulai / Selesai</th>
                <th className="py-3 px-4 font-medium">Stop Pengiriman</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredTrips.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Tidak ada trip yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredTrips.map((trip) => {
                  const vehicle = state.vehicles.find((v) => v.vehicle_id === trip.vehicle_id);
                  const driver = state.users.find((u) => u.user_id === trip.driver_id);
                  const shortName = getShortDriverName(driver?.full_name);
                  const depot = state.depots.find((d) => d.depot_id === trip.depot_id);
                  const tripDeliveries = state.deliveries.filter(
                    (d) => d.trip_id === trip.trip_id
                  );
                  const delivered = tripDeliveries.filter(
                    (d) => d.status === 'DELIVERED'
                  ).length;

                  return (
                    <tr key={trip.trip_id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900">
                        #{trip.trip_id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-medium text-slate-900">
                            {vehicle?.license_plate || '—'}
                          </span>
                          {shortName && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                              {shortName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {driver?.full_name || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {depot?.depot_name || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">
                        <div>Mulai: {formatDateTime(trip.start_time)}</div>
                        <div>Selesai: {formatDateTime(trip.end_time)}</div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {delivered}/{tripDeliveries.length} selesai
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag
                          label={TRIP_STATUS_META[trip.status].label}
                          colorClass={TRIP_STATUS_META[trip.status].colorClass}
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailTrip(trip)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Detail</span>
                          </button>
                          {isAdmin && trip.status === 'PLANNED' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(trip.trip_id, 'ON_GOING')}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
                            >
                              Mulai
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Trip Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between rounded-t-lg">
              <h2 className="text-base font-semibold text-white">
                Buat Trip Distribusi Baru
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-blue-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTrip} className="p-6 space-y-4">
              {/* Clear guidance when all vehicles or drivers are currently busy */}
              {(availableVehicles.length === 0 || availableDrivers.length === 0) && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      {availableVehicles.length === 0
                        ? `Semua ${state.vehicles.length} armada sedang dalam trip aktif atau terjadwal.`
                        : 'Semua driver saat ini sedang memiliki trip aktif atau terjadwal.'}
                    </div>
                    <p className="text-amber-800 mt-0.5">
                      Selesaikan atau batalkan salah satu trip berjalan (lewat tombol{' '}
                      <strong>Detail</strong> pada tabel trip) agar armada &amp; driver tersedia
                      kembali.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Depot Asal
                  </label>
                  <select
                    value={depotId}
                    onChange={(e) => setDepotId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    required
                  >
                    {state.depots.map((d) => (
                      <option key={d.depot_id} value={d.depot_id}>
                        {d.depot_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Driver Bertugas
                  </label>
                  <select
                    value={driverId}
                    onChange={(e) => setDriverId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    required
                  >
                    {availableDrivers.length === 0 && (
                      <option value="">Tidak ada driver tersedia</option>
                    )}
                    {drivers.map((d) => {
                      const busyTripId = busyDriverTripById.get(d.user_id);
                      return (
                        <option
                          key={d.user_id}
                          value={d.user_id}
                          disabled={Boolean(busyTripId)}
                        >
                          {d.full_name}
                          {busyTripId ? ` (Sedang bertugas · Trip #${busyTripId})` : ' (Tersedia)'}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kendaraan Tersedia
                  </label>
                  <select
                    value={vehicleId}
                    onChange={(e) => setVehicleId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    required
                  >
                    {availableVehicles.length === 0 && (
                      <option value="">Tidak ada kendaraan AVAILABLE</option>
                    )}
                    {availableVehicles.map((v) => (
                      <option key={v.vehicle_id} value={v.vehicle_id}>
                        {v.license_plate} ({VEHICLE_TYPE_LABELS[v.vehicle_type]})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lebar Koridor Rute (meter)
                  </label>
                  <input
                    type="number"
                    min={300}
                    max={5000}
                    step={100}
                    value={corridorWidth}
                    onChange={(e) => setCorridorWidth(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              {/* Store Picker */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pilih Toko Tujuan (berurutan sesuai klik)
                </label>
                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 max-h-44 overflow-y-auto">
                  {state.customers.map((c) => {
                    const orderIdx = selectedCustomerIds.indexOf(c.customer_id);
                    const checked = orderIdx !== -1;
                    return (
                      <button
                        key={c.customer_id}
                        type="button"
                        onClick={() => toggleCustomerStop(c.customer_id)}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs transition-colors ${
                          checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <div className="font-medium text-slate-900">{c.store_name}</div>
                          <div className="text-slate-500 text-[11px]">{c.address}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-xs shrink-0 ${
                            checked
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {checked ? `Stop #${orderIdx + 1}` : 'Pilih'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Stop Reorder Controls */}
              {selectedCustomerIds.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      Urutan Pemberhentian ({selectedCustomerIds.length} Stop)
                    </span>
                    {createPreview && (
                      <span className="font-mono text-[11px] text-blue-700 tabular-nums">
                        Estimasi Jarak Rute: ± {createPreview.distanceKm.toFixed(1)} km
                      </span>
                    )}
                  </div>
                  <div className="border border-slate-200 rounded-md divide-y divide-slate-100 bg-slate-50/60">
                    {selectedCustomerIds.map((cid, idx) => {
                      const cust = state.customers.find((c) => c.customer_id === cid);
                      return (
                        <div
                          key={cid}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-full bg-blue-700 text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="font-medium text-slate-900 truncate">
                              {cust?.store_name || '—'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveCustomerStop(idx, -1)}
                              title="Geser ke atas"
                              className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-blue-700 disabled:opacity-40"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === selectedCustomerIds.length - 1}
                              onClick={() => moveCustomerStop(idx, 1)}
                              title="Geser ke bawah"
                              className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:text-blue-700 disabled:opacity-40"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleCustomerStop(cid)}
                              title="Hapus dari daftar"
                              className="p-1 rounded border border-red-200 bg-white text-red-600 hover:bg-red-50"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Live Corridor & Route Map Preview */}
              {createPreview && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      Pratinjau Rute &amp; Koridor ({corridorWidth} m)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {createPreview.previewTrip
                        ? `${createPreview.selectedCustomers.length} toko terhubung`
                        : 'Pilih minimal 1 toko untuk melihat koridor'}
                    </span>
                  </div>
                  <LeafletMap
                    depots={[createPreview.depot]}
                    customers={state.customers}
                    serviceAreas={state.service_areas}
                    riskZones={state.risk_zones}
                    trips={createPreview.previewTrip ? [createPreview.previewTrip] : []}
                    deliveries={createPreview.previewDeliveries}
                    selectedTripId={createPreview.previewTrip ? -1 : null}
                    layers={{
                      vehicles: false,
                      alerts: false,
                      trail: false,
                    }}
                    focusPoint={{
                      lat: createPreview.depot.location.lat,
                      lng: createPreview.depot.location.lng,
                      zoom: 10,
                      key: createPreview.depot.depot_id,
                    }}
                    className="h-[220px] w-full"
                  />
                </div>
              )}

              {formError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    availableVehicles.length === 0 ||
                    availableDrivers.length === 0
                  }
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan & Buat Rute Koridor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Trip Modal */}
      {currentDetailTrip && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between rounded-t-lg">
              <div className="flex items-center gap-3">
                <h2 className="text-base font-semibold text-white">
                  Detail Trip #{currentDetailTrip.trip_id}
                </h2>
                <StatusTag
                  label={TRIP_STATUS_META[currentDetailTrip.status].label}
                  colorClass={TRIP_STATUS_META[currentDetailTrip.status].colorClass}
                />
              </div>
              <button
                type="button"
                onClick={() => setDetailTrip(null)}
                className="text-blue-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <LeafletMap
                depots={state.depots}
                customers={state.customers}
                serviceAreas={state.service_areas}
                riskZones={state.risk_zones}
                trips={[currentDetailTrip]}
                deliveries={state.deliveries}
                vehicles={state.vehicles.filter(
                  (v) => v.vehicle_id === currentDetailTrip.vehicle_id
                )}
                users={state.users}
                gpsLogs={state.gps_logs}
                alerts={state.alerts}
                selectedTripId={currentDetailTrip.trip_id}
                selectedVehicleId={currentDetailTrip.vehicle_id}
                focusPoint={
                  currentDetailTrip.planned_route[0]
                    ? {
                        ...currentDetailTrip.planned_route[0],
                        zoom: 10,
                        key: currentDetailTrip.trip_id,
                      }
                    : null
                }
                className="h-[310px] w-full"
              />

              {isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {currentDetailTrip.status === 'PLANNED' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(currentDetailTrip.trip_id, 'ON_GOING')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
                      >
                        Mulai Trip (ON_GOING)
                      </button>
                    )}
                    {currentDetailTrip.status === 'ON_GOING' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(currentDetailTrip.trip_id, 'COMPLETED')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded"
                      >
                        Tandai Selesai (COMPLETED)
                      </button>
                    )}
                    {(currentDetailTrip.status === 'PLANNED' ||
                      currentDetailTrip.status === 'ON_GOING') && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(currentDetailTrip.trip_id, 'CANCELLED')}
                        className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded"
                      >
                        Batalkan Trip
                      </button>
                    )}
                  </div>

                  {currentDetailTrip.status === 'ON_GOING' && onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailTrip(null);
                        onNavigate('map');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded"
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      <span>Pantau di Peta Live</span>
                    </button>
                  )}
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">
                  Daftar Pemberhentian &amp; Token Pelacakan
                </h3>
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3 font-medium">Stop</th>
                        <th className="py-2 px-3 font-medium">Toko Tujuan</th>
                        <th className="py-2 px-3 font-medium">Tracking Token</th>
                        <th className="py-2 px-3 font-medium">Waktu POD</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {state.deliveries
                        .filter((d) => d.trip_id === currentDetailTrip.trip_id)
                        .sort((a, b) => a.stop_order - b.stop_order)
                        .map((d) => {
                          const cust = state.customers.find(
                            (c) => c.customer_id === d.customer_id
                          );
                          const isCopied = copiedTokenId === d.delivery_id;
                          return (
                            <tr key={d.delivery_id}>
                              <td className="py-2.5 px-3 font-mono tabular-nums font-semibold">
                                #{d.stop_order}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-900">
                                {cust?.store_name || '—'}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="inline-flex items-center gap-1.5">
                                  <span className="font-mono text-slate-600">
                                    {d.tracking_token}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyToken(d.delivery_id, d.tracking_token)
                                    }
                                    title="Salin tracking token"
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium transition-colors ${
                                      isCopied
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400 hover:text-blue-700'
                                    }`}
                                  >
                                    {isCopied ? (
                                      <>
                                        <Check className="w-3 h-3" /> Disalin
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" /> Salin
                                      </>
                                    )}
                                  </button>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-600">
                                {formatDateTime(d.delivered_at)}
                              </td>
                              <td className="py-2.5 px-3">
                                <StatusTag
                                  label={DELIVERY_STATUS_META[d.status].label}
                                  colorClass={DELIVERY_STATUS_META[d.status].colorClass}
                                />
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
