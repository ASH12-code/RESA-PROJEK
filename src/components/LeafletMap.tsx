import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import React, { useEffect, useRef } from 'react';
import type {
  Alert,
  Customer,
  Depot,
  GpsLog,
  LatLng,
  RiskZone,
  ServiceArea,
  Trip,
  User,
  Vehicle,
} from '../types/resa';
import {
  ALERT_TYPE_META,
  RISK_LEVEL_META,
  TRIP_STATUS_META,
  VEHICLE_TYPE_LABELS,
  formatCoord,
  formatTimeOnly,
} from '../utils/formatters';

export interface MapLayerVisibility {
  serviceAreas: boolean;
  riskZones: boolean;
  depots: boolean;
  customers: boolean;
  corridors: boolean;
  routes: boolean;
  vehicles: boolean;
  alerts: boolean;
}

interface LeafletMapProps {
  depots?: Depot[];
  customers?: Customer[];
  serviceAreas?: ServiceArea[];
  riskZones?: RiskZone[];
  trips?: Trip[];
  vehicles?: Vehicle[];
  users?: User[];
  gpsLogs?: GpsLog[];
  alerts?: Alert[];
  layers?: Partial<MapLayerVisibility>;
  selectedTripId?: number | null;
  focusPoint?: { lat: number; lng: number; zoom?: number; key?: number } | null;
  pickCoordinateMode?: boolean;
  pickedCoordinate?: LatLng | null;
  onPickCoordinate?: (loc: LatLng) => void;
  onSelectVehicle?: (vehicleId: number) => void;
  className?: string;
}

const DEFAULT_LAYERS: MapLayerVisibility = {
  serviceAreas: true,
  riskZones: true,
  depots: true,
  customers: true,
  corridors: true,
  routes: true,
  vehicles: true,
  alerts: true,
};

export function LeafletMap({
  depots = [],
  customers = [],
  serviceAreas = [],
  riskZones = [],
  trips = [],
  vehicles = [],
  users = [],
  gpsLogs = [],
  alerts = [],
  layers: layerProp,
  selectedTripId = null,
  focusPoint = null,
  pickCoordinateMode = false,
  pickedCoordinate = null,
  onPickCoordinate,
  onSelectVehicle,
  className = 'h-[520px] w-full',
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pickMarkerRef = useRef<L.Marker | null>(null);
  const onPickRef = useRef(onPickCoordinate);
  onPickRef.current = onPickCoordinate;

  const layers = { ...DEFAULT_LAYERS, ...layerProp };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [-2.01, 105.78],
      zoom: 9,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Handle click-to-pick coordinate mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      if (!pickCoordinateMode || !onPickRef.current) return;
      onPickRef.current({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      });
    };

    map.on('click', handleClick);
    if (containerRef.current) {
      containerRef.current.style.cursor = pickCoordinateMode ? 'crosshair' : '';
    }

    return () => {
      map.off('click', handleClick);
    };
  }, [pickCoordinateMode]);

  // Render picked coordinate marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickMarkerRef.current) {
      pickMarkerRef.current.remove();
      pickMarkerRef.current = null;
    }

    if (pickedCoordinate) {
      const icon = L.divIcon({
        className: 'resa-pick-marker',
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#1d4ed8;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      pickMarkerRef.current = L.marker([pickedCoordinate.lat, pickedCoordinate.lng], {
        icon,
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>Titik Dipilih</strong><br/><span style="font-family:monospace;">${formatCoord(pickedCoordinate)}</span></div>`
        )
        .addTo(map);
    }
  }, [pickedCoordinate]);

  // Focus pan/zoom when requested
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoint) return;
    map.flyTo([focusPoint.lat, focusPoint.lng], focusPoint.zoom ?? 13, {
      duration: 0.6,
    });
  }, [focusPoint?.lat, focusPoint?.lng, focusPoint?.zoom, focusPoint?.key]);

  // Render all operational layers
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // 1. Service Areas
    if (layers.serviceAreas) {
      for (const area of serviceAreas) {
        for (const ring of area.boundary) {
          L.polygon(
            ring.map((p) => [p.lat, p.lng] as [number, number]),
            {
              color: '#0f172a',
              weight: 1.5,
              dashArray: '6 5',
              fillColor: '#1d4ed8',
              fillOpacity: 0.03,
            }
          )
            .bindPopup(
              `<div style="font-size:12px;"><strong>${area.area_name}</strong><br/>Area Layanan Operasional</div>`
            )
            .addTo(group);
        }
      }
    }

    // 2. Risk Zones (PORT & CRIME)
    if (layers.riskZones) {
      for (const rz of riskZones) {
        const isPort = rz.zone_type === 'PORT';
        const stroke = isPort ? '#b45309' : '#dc2626';
        const fill = isPort ? '#f59e0b' : '#ef4444';
        L.polygon(
          rz.boundary.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: stroke,
            weight: 1.5,
            fillColor: fill,
            fillOpacity: rz.risk_level === 'HIGH' ? 0.2 : 0.12,
          }
        )
          .bindPopup(
            `<div style="font-size:12px;">
              <strong>${rz.zone_name}</strong><br/>
              Tipe: ${isPort ? 'Pelabuhan (PORT)' : 'Zona Rawan (CRIME)'}<br/>
              Risiko: ${RISK_LEVEL_META[rz.risk_level].label}
            </div>`
          )
          .addTo(group);
      }
    }

    // 3. Trip Corridors & Planned Routes
    const visibleTrips = selectedTripId
      ? trips.filter((t) => t.trip_id === selectedTripId)
      : trips.filter((t) => t.status === 'ON_GOING' || t.status === 'PLANNED');

    for (const trip of visibleTrips) {
      const isOngoing = trip.status === 'ON_GOING';
      if (layers.corridors && trip.route_corridor.length >= 3) {
        L.polygon(
          trip.route_corridor.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: isOngoing ? '#2563eb' : '#64748b',
            weight: 1,
            fillColor: isOngoing ? '#3b82f6' : '#94a3b8',
            fillOpacity: isOngoing ? 0.14 : 0.08,
          }
        )
          .bindPopup(
            `<div style="font-size:12px;"><strong>Koridor Trip #${trip.trip_id}</strong><br/>Status: ${TRIP_STATUS_META[trip.status].label}</div>`
          )
          .addTo(group);
      }

      if (layers.routes && trip.planned_route.length >= 2) {
        L.polyline(
          trip.planned_route.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: isOngoing ? '#1d4ed8' : '#64748b',
            weight: isOngoing ? 3.5 : 2,
            dashArray: isOngoing ? undefined : '6 6',
          }
        ).addTo(group);
      }
    }

    // 4. Customer Geofences & Store Pins
    if (layers.customers) {
      for (const c of customers) {
        if (c.geofence.length >= 3) {
          L.polygon(
            c.geofence.map((p) => [p.lat, p.lng] as [number, number]),
            {
              color: '#16a34a',
              weight: 1.5,
              fillColor: '#22c55e',
              fillOpacity: 0.15,
            }
          ).addTo(group);
        }

        const storeIcon = L.divIcon({
          className: 'resa-store-marker',
          html: `<div style="width:12px;height:12px;border-radius:9999px;background:#16a34a;border:2px solid #ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.3);"></div>`,
          iconSize: [12, 12],
          iconAnchor: [6, 6],
        });

        L.marker([c.location.lat, c.location.lng], { icon: storeIcon })
          .bindPopup(
            `<div style="font-size:12px;">
              <strong>${c.store_name}</strong><br/>
              ${c.address}<br/>
              <span style="font-family:monospace;color:#475569;">${formatCoord(c.location)}</span>
            </div>`
          )
          .addTo(group);
      }
    }

    // 5. Depots
    if (layers.depots) {
      for (const d of depots) {
        const depotIcon = L.divIcon({
          className: 'resa-depot-marker',
          html: `<div style="padding:2px 6px;border-radius:4px;background:#0f172a;color:#ffffff;font-size:10px;font-weight:600;border:1.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);white-space:nowrap;">DEPOT</div>`,
          iconSize: [46, 20],
          iconAnchor: [23, 10],
        });
        L.marker([d.location.lat, d.location.lng], { icon: depotIcon })
          .bindPopup(
            `<div style="font-size:12px;">
              <strong>${d.depot_name}</strong><br/>
              ${d.address}<br/>
              <span style="font-family:monospace;color:#475569;">${formatCoord(d.location)}</span>
            </div>`
          )
          .addTo(group);
      }
    }

    // 6. Active Alerts
    if (layers.alerts) {
      const openAlerts = alerts.filter((a) => a.status === 'NEW' || a.status === 'CHECKED');
      for (const al of openAlerts.slice(0, 25)) {
        const meta = ALERT_TYPE_META[al.alert_type];
        const alertIcon = L.divIcon({
          className: 'resa-alert-marker',
          html: `<div style="width:20px;height:20px;border-radius:4px;background:#dc2626;color:#ffffff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(220,38,38,0.45);">!</div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });

        L.marker([al.location.lat, al.location.lng], { icon: alertIcon })
          .bindPopup(
            `<div style="font-size:12px;">
              <strong style="color:#dc2626;">${meta.label}</strong><br/>
              ${al.notes || meta.description}<br/>
              <span style="font-family:monospace;color:#475569;">${formatTimeOnly(al.created_at)} · ${formatCoord(al.location)}</span>
            </div>`
          )
          .addTo(group);
      }
    }

    // 7. Vehicles (latest GPS log per vehicle)
    if (layers.vehicles) {
      for (const v of vehicles) {
        const latestLog = [...gpsLogs]
          .reverse()
          .find((g) => g.vehicle_id === v.vehicle_id);
        if (!latestLog) continue;

        const activeTrip = trips.find(
          (t) => t.vehicle_id === v.vehicle_id && t.status === 'ON_GOING'
        );
        const driver = activeTrip
          ? users.find((u) => u.user_id === activeTrip.driver_id)
          : null;

        const bg =
          v.status === 'ON_TRIP'
            ? '#1d4ed8'
            : v.status === 'MISSING'
              ? '#dc2626'
              : '#475569';

        const vehicleIcon = L.divIcon({
          className: 'resa-vehicle-marker',
          html: `<div style="display:flex;align-items:center;gap:4px;padding:3px 7px;border-radius:6px;background:${bg};color:#ffffff;font-size:11px;font-weight:600;border:2px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.35);white-space:nowrap;">
            <span>${v.license_plate}</span>
          </div>`,
          iconSize: [86, 24],
          iconAnchor: [43, 12],
        });

        const marker = L.marker([latestLog.location.lat, latestLog.location.lng], {
          icon: vehicleIcon,
          zIndexOffset: 500,
        })
          .bindPopup(
            `<div style="font-size:12px;min-width:190px;">
              <strong>${v.license_plate}</strong> (${VEHICLE_TYPE_LABELS[v.vehicle_type]})<br/>
              Driver: ${driver ? driver.full_name : 'Tidak dalam trip'}<br/>
              Kecepatan: <strong style="font-family:monospace;">${latestLog.speed.toFixed(1)} km/jam</strong><br/>
              Update: <span style="font-family:monospace;">${formatTimeOnly(latestLog.recorded_at)}</span><br/>
              Koordinat: <span style="font-family:monospace;">${formatCoord(latestLog.location)}</span>
            </div>`
          )
          .addTo(group);

        if (onSelectVehicle) {
          marker.on('click', () => onSelectVehicle(v.vehicle_id));
        }
      }
    }
  }, [
    depots,
    customers,
    serviceAreas,
    riskZones,
    trips,
    vehicles,
    users,
    gpsLogs,
    alerts,
    layers.serviceAreas,
    layers.riskZones,
    layers.depots,
    layers.customers,
    layers.corridors,
    layers.routes,
    layers.vehicles,
    layers.alerts,
    selectedTripId,
    onSelectVehicle,
  ]);

  return (
    <div
      ref={containerRef}
      className={`rounded-lg border border-slate-200 overflow-hidden bg-slate-100 ${className}`}
    />
  );
}
