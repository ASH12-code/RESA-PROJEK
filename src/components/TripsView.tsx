import { Eye, Plus, Search, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useResa } from '../context/ResaContext';
import type { Trip, TripStatus } from '../types/resa';
import {
  DELIVERY_STATUS_META,
  TRIP_STATUS_META,
  formatDateTime,
} from '../utils/formatters';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

export function TripsView() {
  const { state, currentUser, createTrip, updateTripStatus, pushToast } = useResa();
  const [statusFilter, setStatusFilter] = useState<'ALL' | TripStatus>('ALL');
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [detailTrip, setDetailTrip] = useState<Trip | null>(null);

  // Create Trip Form State
  const [vehicleId, setVehicleId] = useState<string>('');
  const [driverId, setDriverId] = useState<string>('');
  const [depotId, setDepotId] = useState<string>('');
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<number[]>([]);
  const [corridorWidth, setCorridorWidth] = useState<number>(1100);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!state) return null;

  const isAdmin = currentUser?.role === 'ADMIN';
  const availableVehicles = state.vehicles.filter((v) => v.status === 'AVAILABLE');
  const drivers = state.users.filter((u) => u.role === 'DRIVER');

  const filteredTrips = useMemo(() => {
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

  const openCreateModal = () => {
    setVehicleId(availableVehicles[0]?.vehicle_id ? String(availableVehicles[0].vehicle_id) : '');
    setDriverId(drivers[0]?.user_id ? String(drivers[0].user_id) : '');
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

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!vehicleId || !driverId || !depotId || selectedCustomerIds.length === 0) {
      setFormError('Lengkapi depot, kendaraan tersedia, driver, dan minimal 1 customer tujuan.');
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
                      <td className="py-3 px-4 font-mono font-medium text-slate-900">
                        {vehicle?.license_plate || '—'}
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
          <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full max-h-[90vh] overflow-y-auto">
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
                    {drivers.map((d) => (
                      <option key={d.user_id} value={d.user_id}>
                        {d.full_name}
                      </option>
                    ))}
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
                        {v.license_plate} ({v.vehicle_type})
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

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pilih Customer Tujuan (berurutan sesuai klik)
                </label>
                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 max-h-52 overflow-y-auto">
                  {state.customers.map((c) => {
                    const orderIdx = selectedCustomerIds.indexOf(c.customer_id);
                    const checked = orderIdx !== -1;
                    return (
                      <button
                        key={c.customer_id}
                        type="button"
                        onClick={() => toggleCustomerStop(c.customer_id)}
                        className={`w-full px-3 py-2.5 text-left flex items-center justify-between text-xs transition-colors ${
                          checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <div className="font-medium text-slate-900">{c.store_name}</div>
                          <div className="text-slate-500">{c.address}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-xs ${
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
                  disabled={submitting || availableVehicles.length === 0}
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
                vehicles={state.vehicles.filter(
                  (v) => v.vehicle_id === currentDetailTrip.vehicle_id
                )}
                users={state.users}
                gpsLogs={state.gps_logs}
                alerts={state.alerts}
                selectedTripId={currentDetailTrip.trip_id}
                focusPoint={
                  currentDetailTrip.planned_route[0]
                    ? { ...currentDetailTrip.planned_route[0], zoom: 11, key: currentDetailTrip.trip_id }
                    : null
                }
                className="h-[300px] w-full"
              />

              {isAdmin && (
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
              )}

              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">
                  Daftar Pemberhentian & Token Pelacakan
                </h3>
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3 font-medium">Stop</th>
                        <th className="py-2 px-3 font-medium">Customer</th>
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
                          return (
                            <tr key={d.delivery_id}>
                              <td className="py-2.5 px-3 font-mono tabular-nums">
                                #{d.stop_order}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-900">
                                {cust?.store_name || '—'}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-600">
                                {d.tracking_token}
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
