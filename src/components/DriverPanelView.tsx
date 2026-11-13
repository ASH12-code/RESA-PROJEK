import { CheckCircle2, MapPin, Navigation, Play, XCircle } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useResa } from '../context/ResaContext';
import type { Delivery } from '../types/resa';
import {
  DELIVERY_STATUS_META,
  TRIP_STATUS_META,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

export function DriverPanelView() {
  const {
    state,
    currentUser,
    updateTripStatus,
    updateDeliveryStatus,
    pushToast,
  } = useResa();

  const drivers = state?.users.filter((u) => u.role === 'DRIVER') || [];
  const [selectedDriverId, setSelectedDriverId] = useState<number>(() => {
    if (currentUser?.role === 'DRIVER') return currentUser.user_id;
    return drivers[0]?.user_id || 3;
  });
  const [busyId, setBusyId] = useState<number | null>(null);

  if (!state) return null;

  const activeDriverId =
    currentUser?.role === 'DRIVER' ? currentUser.user_id : selectedDriverId;
  const activeDriver = state.users.find((u) => u.user_id === activeDriverId);

  const driverTrips = useMemo(() => {
    return state.trips.filter((t) => t.driver_id === activeDriverId);
  }, [state.trips, activeDriverId]);

  const primaryTrip =
    driverTrips.find((t) => t.status === 'ON_GOING') ||
    driverTrips.find((t) => t.status === 'PLANNED') ||
    driverTrips[0] ||
    null;

  const tripVehicle = primaryTrip
    ? state.vehicles.find((v) => v.vehicle_id === primaryTrip.vehicle_id)
    : null;
  const tripDepot = primaryTrip
    ? state.depots.find((d) => d.depot_id === primaryTrip.depot_id)
    : null;

  const latestVehicleLog = tripVehicle
    ? [...state.gps_logs].reverse().find((g) => g.vehicle_id === tripVehicle.vehicle_id)
    : null;

  const primaryDeliveries = primaryTrip
    ? state.deliveries
        .filter((d) => d.trip_id === primaryTrip.trip_id)
        .sort((a, b) => a.stop_order - b.stop_order)
    : [];

  const handleStartTrip = async (tripId: number) => {
    setBusyId(tripId);
    try {
      await updateTripStatus(tripId, 'ON_GOING');
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteTrip = async (tripId: number) => {
    setBusyId(tripId);
    try {
      await updateTripStatus(tripId, 'COMPLETED');
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateStop = async (
    delivery: Delivery,
    nextStatus: 'ON_THE_WAY' | 'DELIVERED' | 'FAILED'
  ) => {
    setBusyId(delivery.delivery_id);
    try {
      const customer = state.customers.find((c) => c.customer_id === delivery.customer_id);
      const podLoc =
        nextStatus === 'DELIVERED'
          ? latestVehicleLog?.location || customer?.location || null
          : null;
      await updateDeliveryStatus(delivery.delivery_id, nextStatus, podLoc);
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Driver Header Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Panel Tugas Pengemudi — {activeDriver?.full_name || '—'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Lihat rute trip aktif, perbarui status perjalanan, dan catat Proof of Delivery (POD).
          </p>
        </div>

        {currentUser?.role !== 'DRIVER' && (
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-600">Pratinjau Driver:</label>
            <select
              value={activeDriverId}
              onChange={(e) => setSelectedDriverId(Number(e.target.value))}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            >
              {drivers.map((d) => (
                <option key={d.user_id} value={d.user_id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!primaryTrip ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
          Belum ada trip yang ditugaskan untuk driver ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Route Map */}
          <div className="xl:col-span-7 space-y-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-slate-900">
                    Trip #{primaryTrip.trip_id}
                  </span>
                  <StatusTag
                    label={TRIP_STATUS_META[primaryTrip.status].label}
                    colorClass={TRIP_STATUS_META[primaryTrip.status].colorClass}
                  />
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  Armada: <strong className="font-mono">{tripVehicle?.license_plate}</strong> ·
                  Asal: {tripDepot?.depot_name}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {primaryTrip.status === 'PLANNED' && (
                  <button
                    type="button"
                    disabled={busyId === primaryTrip.trip_id}
                    onClick={() => handleStartTrip(primaryTrip.trip_id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Mulai Trip</span>
                  </button>
                )}
                {primaryTrip.status === 'ON_GOING' && (
                  <button
                    type="button"
                    disabled={busyId === primaryTrip.trip_id}
                    onClick={() => handleCompleteTrip(primaryTrip.trip_id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Selesaikan Trip</span>
                  </button>
                )}
              </div>
            </div>

            <LeafletMap
              depots={state.depots}
              customers={state.customers}
              serviceAreas={state.service_areas}
              riskZones={state.risk_zones}
              trips={[primaryTrip]}
              vehicles={tripVehicle ? [tripVehicle] : []}
              users={state.users}
              gpsLogs={state.gps_logs}
              alerts={state.alerts}
              selectedTripId={primaryTrip.trip_id}
              focusPoint={
                latestVehicleLog
                  ? { ...latestVehicleLog.location, zoom: 11, key: primaryTrip.trip_id }
                  : tripDepot
                    ? { ...tripDepot.location, zoom: 11, key: primaryTrip.trip_id }
                    : null
              }
              className="h-[460px] w-full"
            />
          </div>

          {/* Right: Stop Checklist & POD Update */}
          <div className="xl:col-span-5 space-y-3">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">
                  Daftar Tujuan Pengiriman ({primaryDeliveries.length} Stop)
                </h3>
                {latestVehicleLog && (
                  <span className="text-[11px] font-mono text-blue-100">
                    GPS: {formatCoord(latestVehicleLog.location)}
                  </span>
                )}
              </div>

              <div className="divide-y divide-slate-200">
                {primaryDeliveries.map((deliv) => {
                  const cust = state.customers.find(
                    (c) => c.customer_id === deliv.customer_id
                  );
                  const canUpdate = primaryTrip.status === 'ON_GOING';

                  return (
                    <div key={deliv.delivery_id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-mono text-slate-500">
                            Stop #{deliv.stop_order} · {deliv.tracking_token}
                          </div>
                          <div className="text-sm font-semibold text-slate-900 mt-0.5">
                            {cust?.store_name || '—'}
                          </div>
                          <div className="text-xs text-slate-600">{cust?.address || '—'}</div>
                        </div>
                        <StatusTag
                          label={DELIVERY_STATUS_META[deliv.status].label}
                          colorClass={DELIVERY_STATUS_META[deliv.status].colorClass}
                        />
                      </div>

                      {deliv.pod_location && (
                        <div className="text-xs font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            POD: {formatCoord(deliv.pod_location)}
                          </span>
                          <span>{formatDateTime(deliv.delivered_at)}</span>
                        </div>
                      )}

                      {canUpdate &&
                        (deliv.status === 'PENDING' || deliv.status === 'ON_THE_WAY') && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {deliv.status === 'PENDING' && (
                              <button
                                type="button"
                                disabled={busyId === deliv.delivery_id}
                                onClick={() => handleUpdateStop(deliv, 'ON_THE_WAY')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded"
                              >
                                <Navigation className="w-3.5 h-3.5" />
                                <span>Sedang Menuju</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === deliv.delivery_id}
                              onClick={() => handleUpdateStop(deliv, 'DELIVERED')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Tandai Terkirim (POD)</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === deliv.delivery_id}
                              onClick={() => handleUpdateStop(deliv, 'FAILED')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Gagal</span>
                            </button>
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
