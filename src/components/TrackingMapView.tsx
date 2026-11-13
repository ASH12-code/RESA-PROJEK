import { Crosshair, Layers, Pause, Play, Radio } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useResa } from '../context/ResaContext';
import type { SimulationMode, TripStatus } from '../types/resa';
import {
  SIMULATION_MODE_LABELS,
  TRIP_STATUS_META,
  VEHICLE_STATUS_META,
  formatCoord,
  formatTimeOnly,
} from '../utils/formatters';
import { LeafletMap, type MapLayerVisibility } from './LeafletMap';
import { StatusTag } from './StatusTag';

const ANOMALY_OPTIONS: { mode: SimulationMode; short: string; tone: string }[] = [
  { mode: 'NORMAL', short: 'Rute Normal', tone: 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50' },
  { mode: 'OFF_ROUTE', short: 'Off Route', tone: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100' },
  { mode: 'PORT_ENTRY', short: 'Pelabuhan', tone: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
  { mode: 'RISK_ZONE', short: 'Zona Rawan', tone: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100' },
  { mode: 'UNAUTHORIZED_STOP', short: 'Berhenti Liar', tone: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
  { mode: 'OUT_OF_AREA', short: 'Keluar Area', tone: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100' },
  { mode: 'SIGNAL_LOST', short: 'Hilang Sinyal', tone: 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200' },
];

export function TrackingMapView() {
  const {
    state,
    currentUser,
    toggleSimulator,
    setSimulatorSpeed,
    setVehicleSimMode,
  } = useResa();

  const [depotFilter, setDepotFilter] = useState<string>('ALL');
  const [driverFilter, setDriverFilter] = useState<string>('ALL');
  const [tripStatusFilter, setTripStatusFilter] = useState<'ALL' | TripStatus>('ALL');
  const [selectedTripId, setSelectedTripId] = useState<number | null>(null);
  const [focusPoint, setFocusPoint] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    key?: number;
  } | null>(null);

  const [layers, setLayers] = useState<MapLayerVisibility>({
    serviceAreas: true,
    riskZones: true,
    depots: true,
    customers: true,
    corridors: true,
    routes: true,
    vehicles: true,
    alerts: true,
  });

  if (!state) return null;

  const canControlSimulator = currentUser?.role === 'ADMIN' || currentUser?.role === 'OWNER';
  const drivers = state.users.filter((u) => u.role === 'DRIVER');

  const filteredTrips = useMemo(() => {
    return state.trips.filter((t) => {
      if (depotFilter !== 'ALL' && t.depot_id !== Number(depotFilter)) return false;
      if (driverFilter !== 'ALL' && t.driver_id !== Number(driverFilter)) return false;
      if (tripStatusFilter !== 'ALL' && t.status !== tripStatusFilter) return false;
      return true;
    });
  }, [state.trips, depotFilter, driverFilter, tripStatusFilter]);

  const filteredVehicleIds = useMemo(() => {
    if (depotFilter === 'ALL' && driverFilter === 'ALL' && tripStatusFilter === 'ALL') {
      return null;
    }
    return new Set(filteredTrips.map((t) => t.vehicle_id));
  }, [filteredTrips, depotFilter, driverFilter, tripStatusFilter]);

  const visibleVehicles = useMemo(() => {
    if (!filteredVehicleIds) return state.vehicles;
    return state.vehicles.filter((v) => filteredVehicleIds.has(v.vehicle_id));
  }, [state.vehicles, filteredVehicleIds]);

  const toggleLayer = (key: keyof MapLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const focusVehicle = (vehicleId: number) => {
    const latest = [...state.gps_logs]
      .reverse()
      .find((g) => g.vehicle_id === vehicleId);
    if (latest) {
      setFocusPoint({
        lat: latest.location.lat,
        lng: latest.location.lng,
        zoom: 13,
        key: Date.now(),
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & Layer Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={depotFilter}
            onChange={(e) => setDepotFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            aria-label="Filter Depot"
          >
            <option value="ALL">Semua Depot</option>
            {state.depots.map((d) => (
              <option key={d.depot_id} value={d.depot_id}>
                {d.depot_name}
              </option>
            ))}
          </select>

          <select
            value={driverFilter}
            onChange={(e) => setDriverFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            aria-label="Filter Driver"
          >
            <option value="ALL">Semua Driver</option>
            {drivers.map((d) => (
              <option key={d.user_id} value={d.user_id}>
                {d.full_name}
              </option>
            ))}
          </select>

          <select
            value={tripStatusFilter}
            onChange={(e) => setTripStatusFilter(e.target.value as 'ALL' | TripStatus)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
            aria-label="Filter Status Trip"
          >
            <option value="ALL">Semua Status Trip</option>
            <option value="ON_GOING">Sedang Berjalan</option>
            <option value="PLANNED">Direncanakan</option>
            <option value="COMPLETED">Selesai</option>
          </select>

          {selectedTripId && (
            <button
              type="button"
              onClick={() => setSelectedTripId(null)}
              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md"
            >
              Reset Fokus Trip #{selectedTripId}
            </button>
          )}
        </div>

        {/* Layer toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500 inline-flex items-center gap-1 mr-1">
            <Layers className="w-3.5 h-3.5" /> Layer:
          </span>
          {(
            [
              ['serviceAreas', 'Area Layanan'],
              ['riskZones', 'Zona Rawan/Port'],
              ['customers', 'Geofence Toko'],
              ['corridors', 'Koridor Rute'],
              ['alerts', 'Alert'],
            ] as [keyof MapLayerVisibility, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => toggleLayer(key)}
              className={`px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap ${
                layers[key]
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-blue-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Map + Right Simulator & Fleet Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-3">
          <LeafletMap
            depots={state.depots}
            customers={state.customers}
            serviceAreas={state.service_areas}
            riskZones={state.risk_zones}
            trips={filteredTrips}
            vehicles={visibleVehicles}
            users={state.users}
            gpsLogs={state.gps_logs}
            alerts={state.alerts}
            layers={layers}
            selectedTripId={selectedTripId}
            focusPoint={focusPoint}
            className="h-[580px] w-full"
          />

          {/* Compact Map Legend */}
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center gap-5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-blue-700 inline-block" /> Armada Dalam Trip
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-slate-900 inline-block" /> Depot Gudang
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block" /> Toko & Geofence Sah
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-500 inline-block" /> Zona Pelabuhan (PORT)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-red-600 inline-block" /> Zona Rawan / Alert
            </span>
          </div>
        </div>

        {/* Right Side Panel: Simulator + Active Vehicles */}
        <div className="xl:col-span-4 space-y-4">
          {/* Live Simulator Controls */}
          {canControlSimulator && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Radio className="w-4 h-4 text-blue-600" />
                    <span>Simulator GPS Live</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kontrol pergerakan real-time & uji skenario pelanggaran geospasial.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleSimulator(!state.simulator.running)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    state.simulator.running
                      ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {state.simulator.running ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> Jeda
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" /> Jalankan
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                <span className="text-slate-600">Kecepatan Simulasi</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => setSimulatorSpeed(mult)}
                      className={`px-2.5 py-1 font-mono rounded border text-xs ${
                        state.simulator.speed_multiplier === mult
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      {mult}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Fleet List & Per-Vehicle Anomaly Injection */}
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 max-h-[490px] overflow-y-auto">
            <div className="px-4 py-3 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-white">
                Armada Terpantau ({visibleVehicles.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  setFocusPoint({ lat: -2.01, lng: 105.78, zoom: 9, key: Date.now() })
                }
                className="text-xs text-blue-100 hover:text-white underline-offset-2 hover:underline whitespace-nowrap"
              >
                Reset Peta Bangka
              </button>
            </div>

            {visibleVehicles.map((v) => {
              const latestLog = [...state.gps_logs]
                .reverse()
                .find((g) => g.vehicle_id === v.vehicle_id);
              const activeTrip = state.trips.find(
                (t) => t.vehicle_id === v.vehicle_id && t.status === 'ON_GOING'
              );
              const driver = activeTrip
                ? state.users.find((u) => u.user_id === activeTrip.driver_id)
                : null;
              const simState = state.simulator.vehicles[v.vehicle_id];

              return (
                <div key={v.vehicle_id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900">
                          {v.license_plate}
                        </span>
                        <StatusTag
                          label={VEHICLE_STATUS_META[v.status].label}
                          colorClass={VEHICLE_STATUS_META[v.status].colorClass}
                        />
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {driver ? driver.full_name : 'Siaga di depot'}
                        {activeTrip ? ` · Trip #${activeTrip.trip_id}` : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (activeTrip) setSelectedTripId(activeTrip.trip_id);
                        focusVehicle(v.vehicle_id);
                      }}
                      title="Pusatkan peta ke kendaraan"
                      className="p-1.5 rounded border border-slate-200 text-slate-600 hover:text-blue-700 hover:border-blue-400"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {latestLog && (
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100">
                      <span>{latestLog.speed.toFixed(1)} km/jam</span>
                      <span>{formatCoord(latestLog.location)}</span>
                      <span>{formatTimeOnly(latestLog.recorded_at)}</span>
                    </div>
                  )}

                  {activeTrip && canControlSimulator && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">Uji Skenario GPS:</span>
                        <span className="font-medium text-slate-700">
                          {simState
                            ? SIMULATION_MODE_LABELS[simState.mode]
                            : 'Rute Normal'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {ANOMALY_OPTIONS.map((opt) => {
                          const isActive = (simState?.mode || 'NORMAL') === opt.mode;
                          return (
                            <button
                              key={opt.mode}
                              type="button"
                              onClick={() => setVehicleSimMode(v.vehicle_id, opt.mode)}
                              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                                isActive
                                  ? 'ring-2 ring-slate-900 ring-offset-1 ' + opt.tone
                                  : opt.tone
                              }`}
                            >
                              {opt.short}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeTrip && !canControlSimulator && (
                    <div className="text-xs text-slate-500">
                      Status Rute:{' '}
                      <span className="font-medium text-slate-700">
                        {TRIP_STATUS_META[activeTrip.status].label}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
