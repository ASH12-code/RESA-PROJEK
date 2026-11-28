import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Crosshair,
  Layers,
  MapPin,
  Navigation,
  Store,
  Truck,
} from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import type { DeliveryStatus, LatLng, SimulationMode, TripStatus } from '../../../shared/types/resa';
import { useResa } from '../context/ResaContext';
import {
  ALERT_TYPE_META,
  DELIVERY_STATUS_META,
  SIMULATION_MODE_LABELS,
  TRIP_STATUS_META,
  VEHICLE_STATUS_META,
  VEHICLE_TYPE_LABELS,
  formatCoord,
  formatDateTime,
  formatTimeOnly,
} from '../utils/formatters';
import {
  getShortDriverName,
  haversineKm,
  pointInMultiPolygon,
  pointInPolygon,
} from '../utils/geo';
import { LeafletMap, type MapLayerVisibility } from './LeafletMap';
import { StatusTag } from './StatusTag';

interface TrackingMapViewProps {
  onNavigate?: (tab: string) => void;
}

type DetailSubTab = 'status' | 'deliveries';

const ANOMALY_OPTIONS: { mode: SimulationMode; short: string; tone: string }[] = [
  { mode: 'NORMAL', short: 'Rute Normal', tone: 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50' },
  { mode: 'OFF_ROUTE', short: 'Off Route', tone: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100' },
  { mode: 'PORT_ENTRY', short: 'Pelabuhan', tone: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
  { mode: 'RISK_ZONE', short: 'Zona Rawan', tone: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100' },
  { mode: 'UNAUTHORIZED_STOP', short: 'Berhenti Liar', tone: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
  { mode: 'OUT_OF_AREA', short: 'Keluar Area', tone: 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100' },
  { mode: 'SIGNAL_LOST', short: 'Hilang Sinyal', tone: 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200' },
];

function isSameLocalDay(iso: string | null | undefined, refDate: Date): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

function stopBadgeBg(status: DeliveryStatus): string {
  if (status === 'DELIVERED') return '#16a34a';
  if (status === 'ON_THE_WAY') return '#d97706';
  if (status === 'FAILED') return '#dc2626';
  return '#64748b';
}

export function TrackingMapView({ onNavigate }: TrackingMapViewProps) {
  const {
    state,
    currentUser,
    setVehicleSimMode,
  } = useResa();

  const [depotFilter, setDepotFilter] = useState<string>('ALL');
  const [driverFilter, setDriverFilter] = useState<string>('ALL');
  const [tripStatusFilter, setTripStatusFilter] = useState<'ALL' | TripStatus>('ALL');
  const [selectedTripId, setSelectedTripId] = useState<number | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [detailSubTab, setDetailSubTab] = useState<DetailSubTab>('status');
  const [autoFollow, setAutoFollow] = useState<boolean>(false);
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
    trail: true,
    vehicles: true,
    alerts: true,
  });

  const canControlSimulator = currentUser?.role === 'ADMIN';
  const drivers = state?.users.filter((u) => u.role === 'DRIVER') || [];

  const filteredTrips = useMemo(() => {
    if (!state) return [];
    return state.trips.filter((t) => {
      if (depotFilter !== 'ALL' && t.depot_id !== Number(depotFilter)) return false;
      if (driverFilter !== 'ALL' && t.driver_id !== Number(driverFilter)) return false;
      if (tripStatusFilter !== 'ALL' && t.status !== tripStatusFilter) return false;
      return true;
    });
  }, [state, depotFilter, driverFilter, tripStatusFilter]);

  const filteredVehicleIds = useMemo(() => {
    if (depotFilter === 'ALL' && driverFilter === 'ALL' && tripStatusFilter === 'ALL') {
      return null;
    }
    return new Set(filteredTrips.map((t) => t.vehicle_id));
  }, [filteredTrips, depotFilter, driverFilter, tripStatusFilter]);

  const visibleVehicles = useMemo(() => {
    if (!state) return [];
    if (!filteredVehicleIds) return state.vehicles;
    return state.vehicles.filter((v) => filteredVehicleIds.has(v.vehicle_id));
  }, [state, filteredVehicleIds]);

  const toggleLayer = (key: keyof MapLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const focusLocation = useCallback((loc: LatLng, zoom = 13) => {
    setAutoFollow(false);
    setFocusPoint({
      lat: loc.lat,
      lng: loc.lng,
      zoom,
      key: Date.now(),
    });
  }, []);

  const focusVehicle = useCallback(
    (vehicleId: number, zoom = 12) => {
      if (!state) return;
      const latest = [...state.gps_logs]
        .reverse()
        .find((g) => g.vehicle_id === vehicleId);
      if (latest) {
        setFocusPoint({
          lat: latest.location.lat,
          lng: latest.location.lng,
          zoom,
          key: Date.now(),
        });
      }
    },
    [state]
  );

  const selectVehicleForDetail = useCallback(
    (vehicleId: number | null) => {
      setSelectedVehicleId(vehicleId);
      if (!state) return;
      if (vehicleId === null) {
        setSelectedTripId(null);
        setAutoFollow(false);
        return;
      }
      const activeTrip = state.trips.find(
        (t) => t.vehicle_id === vehicleId && t.status === 'ON_GOING'
      );
      setSelectedTripId(activeTrip ? activeTrip.trip_id : null);
      focusVehicle(vehicleId, 11);
    },
    [state, focusVehicle]
  );

  const handleMapDragStart = useCallback(() => {
    setAutoFollow(false);
  }, []);

  // Selected vehicle telemetry, spatial compliance, next stop distance, and 1-day deliveries
  const selectedVehicleDetail = useMemo(() => {
    if (!state || selectedVehicleId === null) return null;
    const vehicle = state.vehicles.find((v) => v.vehicle_id === selectedVehicleId);
    if (!vehicle) return null;

    const now = new Date();
    const vehicleTrips = state.trips.filter((t) => t.vehicle_id === vehicle.vehicle_id);
    const activeTrip = vehicleTrips.find((t) => t.status === 'ON_GOING') || null;
    const latestTrip = activeTrip || vehicleTrips[0] || null;
    const driver = latestTrip
      ? state.users.find((u) => u.user_id === latestTrip.driver_id) || null
      : null;
    const shortName = getShortDriverName(driver?.full_name);
    const depot = latestTrip
      ? state.depots.find((d) => d.depot_id === latestTrip.depot_id) || null
      : null;
    const latestLog =
      [...state.gps_logs].reverse().find((g) => g.vehicle_id === vehicle.vehicle_id) || null;
    const simState = state.simulator.vehicles[vehicle.vehicle_id] || null;

    const openAlerts = state.alerts.filter(
      (a) =>
        a.vehicle_id === vehicle.vehicle_id &&
        (a.status === 'NEW' || a.status === 'CHECKED')
    );

    // Spatial compliance evaluation matching backend spatial rules
    const loc = latestLog?.location || null;
    const signalLost = simState?.mode === 'SIGNAL_LOST';
    const inServiceArea =
      loc && state.service_areas.length > 0
        ? state.service_areas.some((a) => pointInMultiPolygon(loc, a.boundary))
        : true;
    const matchedRiskZone = loc
      ? state.risk_zones.find((rz) => pointInPolygon(loc, rz.boundary)) || null
      : null;
    const inCorridor =
      loc && activeTrip && activeTrip.route_corridor.length >= 3
        ? pointInPolygon(loc, activeTrip.route_corridor)
        : true;

    const spatial = signalLost
      ? {
          areaLabel: 'Sinyal Hilang',
          areaOk: false,
          corridorLabel: 'Tidak Terpantau',
          corridorOk: false,
          zoneLabel: 'GPS Terputus',
          zoneOk: false,
        }
      : {
          areaLabel: inServiceArea ? 'Dalam Bangka' : 'Keluar Bangka',
          areaOk: inServiceArea,
          corridorLabel: !activeTrip
            ? 'Siaga di Depot'
            : inCorridor
              ? 'Dalam Koridor'
              : 'Keluar Koridor',
          corridorOk: !activeTrip || inCorridor,
          zoneLabel: matchedRiskZone
            ? matchedRiskZone.zone_type === 'PORT'
              ? `Pelabuhan: ${matchedRiskZone.zone_name}`
              : `Zona Rawan: ${matchedRiskZone.zone_name}`
            : 'Zona Aman',
          zoneOk: !matchedRiskZone,
        };

    // Trips & deliveries belonging to this vehicle today (1 day)
    const todayTrips = vehicleTrips.filter(
      (t) =>
        t.status === 'ON_GOING' ||
        isSameLocalDay(t.start_time, now) ||
        isSameLocalDay(t.end_time, now) ||
        isSameLocalDay(t.created_at, now)
    );
    const todayTripIds = new Set(todayTrips.map((t) => t.trip_id));

    const todayDeliveries = state.deliveries
      .filter(
        (d) =>
          todayTripIds.has(d.trip_id) ||
          (vehicleTrips.some((t) => t.trip_id === d.trip_id) &&
            isSameLocalDay(d.delivered_at, now))
      )
      .sort((a, b) => {
        if (a.trip_id !== b.trip_id) return b.trip_id - a.trip_id;
        return a.stop_order - b.stop_order;
      })
      .map((d) => {
        const customer = state.customers.find((c) => c.customer_id === d.customer_id) || null;
        return {
          delivery: d,
          trip: state.trips.find((t) => t.trip_id === d.trip_id) || null,
          customer,
          distanceKm: loc && customer ? haversineKm(loc, customer.location) : null,
        };
      });

    const deliveredToday = todayDeliveries.filter(
      (item) => item.delivery.status === 'DELIVERED'
    ).length;
    const inProgressToday = todayDeliveries.filter(
      (item) =>
        item.delivery.status === 'ON_THE_WAY' || item.delivery.status === 'PENDING'
    ).length;
    const failedToday = todayDeliveries.filter(
      (item) => item.delivery.status === 'FAILED'
    ).length;

    const nextStopItem =
      todayDeliveries.find((i) => i.delivery.status === 'ON_THE_WAY') ||
      todayDeliveries.find((i) => i.delivery.status === 'PENDING') ||
      null;

    return {
      vehicle,
      activeTrip,
      driver,
      shortName,
      depot,
      latestLog,
      simState,
      openAlerts,
      spatial,
      todayDeliveries,
      deliveredToday,
      inProgressToday,
      failedToday,
      nextStopItem,
      todayLabel: new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(now),
    };
  }, [state, selectedVehicleId]);

  if (!state) return null;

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

          {(selectedTripId || selectedVehicleId) && (
            <button
              type="button"
              onClick={() => selectVehicleForDetail(null)}
              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md"
            >
              Reset Fokus Armada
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
              ['customers', 'Toko & Geofence'],
              ['corridors', 'Koridor Rute'],
              ['trail', 'Jejak Aktual'],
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

      {/* Main Map + Right Collapsible Simulator & Fleet Inspector Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-3">
          <div className="relative">
            <LeafletMap
              depots={state.depots}
              customers={state.customers}
              serviceAreas={state.service_areas}
              riskZones={state.risk_zones}
              trips={filteredTrips}
              deliveries={state.deliveries}
              vehicles={visibleVehicles}
              users={state.users}
              gpsLogs={state.gps_logs}
              alerts={state.alerts}
              layers={layers}
              selectedTripId={selectedTripId}
              selectedVehicleId={selectedVehicleId}
              autoFollow={autoFollow}
              focusPoint={focusPoint}
              onSelectVehicle={(vid) => selectVehicleForDetail(vid)}
              onMapDragStart={handleMapDragStart}
              className="h-[580px] w-full"
            />

            {/* Floating Auto-Follow Pill when a vehicle is selected */}
            {selectedVehicleDetail && (
              <div className="absolute top-3 right-3 z-[400] bg-white/95 backdrop-blur border border-slate-300 shadow-md rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs">
                <Navigation
                  className={`w-3.5 h-3.5 ${autoFollow ? 'text-blue-700' : 'text-slate-400'}`}
                />
                <span className="font-medium text-slate-700">
                  Ikuti {selectedVehicleDetail.shortName || selectedVehicleDetail.vehicle.license_plate}:{' '}
                  {autoFollow ? 'ON' : 'OFF'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoFollow;
                    setAutoFollow(next);
                    if (next) focusVehicle(selectedVehicleDetail.vehicle.vehicle_id, 12);
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
                    autoFollow
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-blue-50 hover:text-blue-700'
                  }`}
                >
                  {autoFollow ? 'Matikan' : 'Aktifkan'}
                </button>
              </div>
            )}
          </div>

          {/* Compact Map Legend */}
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-full bg-slate-900 border-2 border-blue-500 inline-block" />{' '}
              Armada Normal
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-full bg-amber-500 border-2 border-slate-900 inline-block" />{' '}
              Armada Dipilih
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-full bg-red-600 inline-block" /> Armada Alert
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-1 rounded bg-blue-600 inline-block" /> Rute Rencana
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-1 rounded bg-orange-500 inline-block" /> Jejak Aktual (GPS)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-4 rounded bg-emerald-600 text-white inline-flex items-center justify-center">
                <Store className="w-2.5 h-2.5" />
              </span>{' '}
              Toko &amp; Stop Urutan
            </span>
          </div>
        </div>

        {/* Right Side Panel: Vehicle Selector & 2-Subtab Inspector */}
        <div className="xl:col-span-4 space-y-4">
          {/* Fleet Selector & Detailed Tracking Panel */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5 truncate">
                <Truck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {selectedVehicleDetail
                    ? `${selectedVehicleDetail.vehicle.license_plate}${
                        selectedVehicleDetail.shortName
                          ? ` · ${selectedVehicleDetail.shortName}`
                          : ''
                      }`
                    : `Armada Terpantau (${visibleVehicles.length})`}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedVehicleId(null);
                  setSelectedTripId(null);
                  setAutoFollow(false);
                  setFocusPoint({ lat: -2.01, lng: 105.78, zoom: 9, key: Date.now() });
                }}
                className="text-xs text-blue-100 hover:text-white underline-offset-2 hover:underline whitespace-nowrap shrink-0"
              >
                Reset Peta Bangka
              </button>
            </div>

            {/* Dropdown Option to Pick Any Vehicle Directly */}
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-1.5">
              <label
                htmlFor="tracking-vehicle-select"
                className="block text-[11px] font-medium text-slate-600"
              >
                Pilih Mobil (Detail Posisi, Jejak &amp; Tujuan Hari Ini):
              </label>
              <select
                id="tracking-vehicle-select"
                value={selectedVehicleId ?? 'ALL'}
                onChange={(e) => {
                  const val = e.target.value;
                  selectVehicleForDetail(val === 'ALL' ? null : Number(val));
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="ALL">— Tampilkan Semua Armada ({visibleVehicles.length}) —</option>
                {visibleVehicles.map((v) => {
                  const trip = state.trips.find(
                    (t) => t.vehicle_id === v.vehicle_id && t.status === 'ON_GOING'
                  );
                  const drv = trip
                    ? state.users.find((u) => u.user_id === trip.driver_id)
                    : null;
                  const short = getShortDriverName(drv?.full_name);
                  return (
                    <option key={v.vehicle_id} value={v.vehicle_id}>
                      {v.license_plate}
                      {short ? ` · ${short}` : ''} ({VEHICLE_TYPE_LABELS[v.vehicle_type]} ·{' '}
                      {VEHICLE_STATUS_META[v.status].label})
                    </option>
                  );
                })}
              </select>
            </div>

            {/* MODE A: SELECTED VEHICLE DETAIL (2 SUB-TABS: POSISI & STATUS | TUJUAN HARI INI) */}
            {selectedVehicleDetail ? (
              <div>
                {/* Vehicle Header + Sub-Tab Switcher */}
                <div className="p-4 border-b border-slate-200 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => selectVehicleForDetail(null)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline mb-1"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Semua armada</span>
                      </button>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-base font-bold text-slate-900">
                          {selectedVehicleDetail.vehicle.license_plate}
                        </span>
                        {selectedVehicleDetail.shortName && (
                          <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-xs font-bold">
                            {selectedVehicleDetail.shortName}
                          </span>
                        )}
                        <StatusTag
                          label={VEHICLE_STATUS_META[selectedVehicleDetail.vehicle.status].label}
                          colorClass={
                            VEHICLE_STATUS_META[selectedVehicleDetail.vehicle.status].colorClass
                          }
                        />
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {selectedVehicleDetail.driver
                          ? selectedVehicleDetail.driver.full_name
                          : 'Belum ditugaskan'}{' '}
                        · {VEHICLE_TYPE_LABELS[selectedVehicleDetail.vehicle.vehicle_type]}
                        {selectedVehicleDetail.activeTrip
                          ? ` · Trip #${selectedVehicleDetail.activeTrip.trip_id}`
                          : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !autoFollow;
                        setAutoFollow(next);
                        if (next) focusVehicle(selectedVehicleDetail.vehicle.vehicle_id, 12);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold shrink-0 transition-colors ${
                        autoFollow
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50 hover:text-blue-700'
                      }`}
                    >
                      <Navigation className="w-3 h-3" />
                      <span>{autoFollow ? 'Ikuti: ON' : 'Ikuti Mobil'}</span>
                    </button>
                  </div>

                  {/* 2 Sub-Tabs */}
                  <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-md">
                    <button
                      type="button"
                      onClick={() => setDetailSubTab('status')}
                      className={`py-1.5 px-2 rounded text-xs transition-all ${
                        detailSubTab === 'status'
                          ? 'bg-white font-semibold text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Posisi &amp; Status
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailSubTab('deliveries')}
                      className={`py-1.5 px-2 rounded text-xs transition-all ${
                        detailSubTab === 'deliveries'
                          ? 'bg-white font-semibold text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tujuan Hari Ini ({selectedVehicleDetail.deliveredToday}/
                      {selectedVehicleDetail.todayDeliveries.length})
                    </button>
                  </div>
                </div>

                {/* Sub-Tab Body */}
                <div className="max-h-[430px] overflow-y-auto divide-y divide-slate-200">
                  {detailSubTab === 'status' ? (
                    <>
                      <div className="p-4 space-y-3">
                        {/* Live Telemetry */}
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="bg-slate-50 border border-slate-200/80 rounded-md p-2.5">
                            <div className="text-[11px] text-slate-500">Kecepatan Live</div>
                            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                              {selectedVehicleDetail.latestLog
                                ? `${selectedVehicleDetail.latestLog.speed.toFixed(1)} km/jam`
                                : '0.0 km/jam'}
                            </div>
                          </div>
                          <div className="bg-slate-50 border border-slate-200/80 rounded-md p-2.5">
                            <div className="text-[11px] text-slate-500">Update GPS</div>
                            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                              {selectedVehicleDetail.latestLog
                                ? formatTimeOnly(selectedVehicleDetail.latestLog.recorded_at)
                                : '—'}
                            </div>
                          </div>
                          <div className="col-span-2 bg-slate-50 border border-slate-200/80 rounded-md p-2.5 flex items-center justify-between gap-2">
                            <div>
                              <div className="text-[11px] text-slate-500">
                                Koordinat Posisi Sekarang
                              </div>
                              <div className="font-mono text-xs font-semibold text-slate-800 tabular-nums mt-0.5">
                                {selectedVehicleDetail.latestLog
                                  ? formatCoord(selectedVehicleDetail.latestLog.location)
                                  : 'Belum ada data GPS'}
                              </div>
                            </div>
                            {selectedVehicleDetail.latestLog && (
                              <button
                                type="button"
                                onClick={() =>
                                  focusVehicle(selectedVehicleDetail.vehicle.vehicle_id, 13)
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                              >
                                <Crosshair className="w-3.5 h-3.5" />
                                <span>Pusatkan</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Spatial Compliance Badges */}
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-600">
                            Kepatuhan Spasial Real-Time
                          </div>
                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            <span
                              className={`px-2 py-0.5 rounded-full font-semibold border ${
                                selectedVehicleDetail.spatial.areaOk
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                              }`}
                            >
                              {selectedVehicleDetail.spatial.areaLabel}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-semibold border ${
                                selectedVehicleDetail.spatial.corridorOk
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                              }`}
                            >
                              {selectedVehicleDetail.spatial.corridorLabel}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-semibold border ${
                                selectedVehicleDetail.spatial.zoneOk
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {selectedVehicleDetail.spatial.zoneLabel}
                            </span>
                          </div>
                        </div>

                        {/* Next Stop Distance Estimate */}
                        {selectedVehicleDetail.nextStopItem?.customer && (
                          <div className="rounded-md bg-blue-50/70 border border-blue-200 p-2.5 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <div className="text-[11px] text-blue-700 font-semibold">
                                Stop Aktif #{selectedVehicleDetail.nextStopItem.delivery.stop_order}{' '}
                                · Estimasi Jarak
                              </div>
                              <div className="font-semibold text-slate-900 truncate mt-0.5">
                                {selectedVehicleDetail.nextStopItem.customer.store_name}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono font-bold text-blue-800 tabular-nums">
                                {selectedVehicleDetail.nextStopItem.distanceKm !== null
                                  ? `± ${selectedVehicleDetail.nextStopItem.distanceKm.toFixed(1)} km`
                                  : '—'}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  focusLocation(
                                    selectedVehicleDetail.nextStopItem!.customer!.location,
                                    13
                                  )
                                }
                                className="text-[10px] text-blue-700 hover:underline"
                              >
                                Lihat Toko
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Limited Alert Action (Focus Point + Jump to Alerts Keamanan) */}
                        {selectedVehicleDetail.openAlerts.length > 0 && (
                          <div className="rounded-md border border-red-200 bg-red-50 p-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-red-800">
                                    {
                                      ALERT_TYPE_META[
                                        selectedVehicleDetail.openAlerts[0].alert_type
                                      ].label
                                    }
                                    {selectedVehicleDetail.openAlerts.length > 1
                                      ? ` (+${selectedVehicleDetail.openAlerts.length - 1} lainnya)`
                                      : ''}
                                  </div>
                                  <div className="text-[11px] text-red-700 mt-0.5">
                                    {selectedVehicleDetail.openAlerts[0].notes ||
                                      ALERT_TYPE_META[
                                        selectedVehicleDetail.openAlerts[0].alert_type
                                      ].description}
                                  </div>
                                </div>
                              </div>
                              <span className="text-[10px] font-mono text-red-600 shrink-0">
                                {formatTimeOnly(selectedVehicleDetail.openAlerts[0].created_at)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-red-200/70">
                              <button
                                type="button"
                                onClick={() =>
                                  focusLocation(selectedVehicleDetail.openAlerts[0].location, 13)
                                }
                                className="text-[11px] font-semibold text-red-800 hover:underline"
                              >
                                Fokus Titik Alert
                              </button>
                              {onNavigate && (
                                <button
                                  type="button"
                                  onClick={() => onNavigate('alerts')}
                                  className="px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold transition-colors"
                                >
                                  Tangani di Alerts &rarr;
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Simulator Anomaly Controls for Selected Active Vehicle */}
                      {selectedVehicleDetail.activeTrip && canControlSimulator && (
                        <div className="p-4 space-y-2 bg-slate-50/70">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-700">
                              Uji Skenario GPS
                              {selectedVehicleDetail.shortName
                                ? ` (${selectedVehicleDetail.shortName})`
                                : ''}
                              :
                            </span>
                            <span className="font-semibold text-blue-700">
                              {selectedVehicleDetail.simState
                                ? SIMULATION_MODE_LABELS[selectedVehicleDetail.simState.mode]
                                : 'Rute Normal'}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {ANOMALY_OPTIONS.map((opt) => {
                              const isActive =
                                (selectedVehicleDetail.simState?.mode || 'NORMAL') === opt.mode;
                              return (
                                <button
                                  key={opt.mode}
                                  type="button"
                                  onClick={() =>
                                    setVehicleSimMode(
                                      selectedVehicleDetail.vehicle.vehicle_id,
                                      opt.mode
                                    )
                                  }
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
                    </>
                  ) : (
                    /* SUB-TAB 2: TUJUAN HARI INI (READ-ONLY 1 HARI + KLIK FOKUS TOKO) */
                    <div className="p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          Pengantaran Hari Ini ({selectedVehicleDetail.todayLabel})
                        </span>
                        <span className="text-[11px] text-slate-400">Klik toko untuk fokus</span>
                      </div>

                      {/* Summary Counters */}
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="rounded-md bg-emerald-50 border border-emerald-200/80 py-1.5 px-2">
                          <div className="font-mono font-bold text-emerald-700 tabular-nums">
                            {selectedVehicleDetail.deliveredToday}
                          </div>
                          <div className="text-[10px] text-emerald-800">Terkirim</div>
                        </div>
                        <div className="rounded-md bg-amber-50 border border-amber-200/80 py-1.5 px-2">
                          <div className="font-mono font-bold text-amber-800 tabular-nums">
                            {selectedVehicleDetail.inProgressToday}
                          </div>
                          <div className="text-[10px] text-amber-900">Berjalan / Antre</div>
                        </div>
                        <div className="rounded-md bg-red-50 border border-red-200/80 py-1.5 px-2">
                          <div className="font-mono font-bold text-red-700 tabular-nums">
                            {selectedVehicleDetail.failedToday}
                          </div>
                          <div className="text-[10px] text-red-800">Gagal</div>
                        </div>
                      </div>

                      {selectedVehicleDetail.todayDeliveries.length === 0 ? (
                        <div className="rounded-md border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                          Belum ada pengantaran tercatat untuk armada ini hari ini.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {selectedVehicleDetail.todayDeliveries.map(
                            ({ delivery, trip, customer, distanceKm }) => (
                              <div
                                key={delivery.delivery_id}
                                onClick={() => {
                                  if (customer) focusLocation(customer.location, 13);
                                }}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if ((e.key === 'Enter' || e.key === ' ') && customer) {
                                    e.preventDefault();
                                    focusLocation(customer.location, 13);
                                  }
                                }}
                                className="rounded-md border border-slate-200 hover:border-blue-500 bg-white p-2.5 space-y-1.5 cursor-pointer transition-colors"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-start gap-2 min-w-0">
                                    <span
                                      className="w-5 h-5 rounded-full text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5"
                                      style={{ backgroundColor: stopBadgeBg(delivery.status) }}
                                    >
                                      {delivery.stop_order}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-slate-900 truncate">
                                        {customer?.store_name || 'Toko tidak ditemukan'}
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate">
                                        {customer?.address ||
                                          (trip
                                            ? `Trip #${delivery.trip_id} (${TRIP_STATUS_META[trip.status].label})`
                                            : `Trip #${delivery.trip_id}`)}
                                      </div>
                                    </div>
                                  </div>
                                  <StatusTag
                                    label={DELIVERY_STATUS_META[delivery.status].label}
                                    colorClass={DELIVERY_STATUS_META[delivery.status].colorClass}
                                  />
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px] font-mono text-slate-500">
                                  <span className="truncate max-w-[165px]">
                                    {delivery.tracking_token}
                                  </span>
                                  {delivery.delivered_at ? (
                                    <span className="text-emerald-700">
                                      POD: {formatDateTime(delivery.delivered_at)}
                                    </span>
                                  ) : distanceKm !== null ? (
                                    <span className="text-blue-700 inline-flex items-center gap-0.5">
                                      <MapPin className="w-3 h-3" />± {distanceKm.toFixed(1)} km
                                    </span>
                                  ) : (
                                    <span>Belum POD</span>
                                  )}
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      )}

                      <div className="text-[11px] text-slate-400 bg-slate-50 border border-slate-200/70 rounded p-2.5 flex items-center justify-between gap-2">
                        <span>Pantauan cepat 1 hari (read-only).</span>
                        {onNavigate && (
                          <button
                            type="button"
                            onClick={() => onNavigate('deliveries')}
                            className="font-semibold text-blue-700 hover:underline shrink-0"
                          >
                            Pengiriman &amp; POD &rarr;
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* MODE B: ALL VEHICLES OVERVIEW LIST */
              <div className="divide-y divide-slate-200 max-h-[480px] overflow-y-auto">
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
                  const shortName = getShortDriverName(driver?.full_name);
                  const openAlertCount = state.alerts.filter(
                    (a) =>
                      a.vehicle_id === v.vehicle_id &&
                      (a.status === 'NEW' || a.status === 'CHECKED')
                  ).length;
                  const vehicleDeliveriesCount = activeTrip
                    ? state.deliveries.filter((d) => d.trip_id === activeTrip.trip_id).length
                    : 0;
                  const deliveredCount = activeTrip
                    ? state.deliveries.filter(
                        (d) => d.trip_id === activeTrip.trip_id && d.status === 'DELIVERED'
                      ).length
                    : 0;

                  return (
                    <div
                      key={v.vehicle_id}
                      onClick={() => selectVehicleForDetail(v.vehicle_id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectVehicleForDetail(v.vehicle_id);
                        }
                      }}
                      className={`p-4 space-y-2.5 hover:bg-blue-50/40 cursor-pointer transition-colors ${
                        openAlertCount > 0 ? 'bg-red-50/25' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-sm font-bold text-slate-900">
                              {v.license_plate}
                            </span>
                            {shortName && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                {shortName}
                              </span>
                            )}
                            <StatusTag
                              label={VEHICLE_STATUS_META[v.status].label}
                              colorClass={VEHICLE_STATUS_META[v.status].colorClass}
                            />
                            {openAlertCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200 text-[10px] font-semibold">
                                {openAlertCount} Alert
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {driver ? driver.full_name : 'Siaga di depot'}
                            {activeTrip
                              ? ` · Trip #${activeTrip.trip_id} (${deliveredCount}/${vehicleDeliveriesCount} stop)`
                              : ''}
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-700 shrink-0 mt-0.5">
                          <span>Detail</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </div>

                      {latestLog && (
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100">
                          <span>{latestLog.speed.toFixed(1)} km/jam</span>
                          <span>{formatCoord(latestLog.location)}</span>
                          <span>{formatTimeOnly(latestLog.recorded_at)}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
