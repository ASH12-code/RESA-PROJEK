import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import React, { useEffect, useRef } from 'react';
import type {
  Alert,
  Customer,
  Delivery,
  DeliveryStatus,
  Depot,
  GpsLog,
  LatLng,
  RiskZone,
  ServiceArea,
  Trip,
  User,
  Vehicle,
} from '../../../shared/types/resa';
import {
  ALERT_TYPE_META,
  DELIVERY_STATUS_META,
  RISK_LEVEL_META,
  TRIP_STATUS_META,
  VEHICLE_TYPE_LABELS,
  formatCoord,
  formatTimeOnly,
} from '../utils/formatters';
import { getShortDriverName } from '../utils/geo';

export interface MapLayerVisibility {
  serviceAreas: boolean;
  riskZones: boolean;
  depots: boolean;
  customers: boolean;
  corridors: boolean;
  routes: boolean;
  trail: boolean;
  vehicles: boolean;
  alerts: boolean;
}

interface LeafletMapProps {
  depots?: Depot[];
  customers?: Customer[];
  serviceAreas?: ServiceArea[];
  riskZones?: RiskZone[];
  trips?: Trip[];
  deliveries?: Delivery[];
  vehicles?: Vehicle[];
  users?: User[];
  gpsLogs?: GpsLog[];
  alerts?: Alert[];
  layers?: Partial<MapLayerVisibility>;
  selectedTripId?: number | null;
  selectedVehicleId?: number | null;
  autoFollow?: boolean;
  focusPoint?: { lat: number; lng: number; zoom?: number; key?: number } | null;
  pickCoordinateMode?: boolean;
  pickedCoordinate?: LatLng | null;
  previewPolygon?: { points: LatLng[]; color?: string; label?: string } | null;
  podMarker?: { location: LatLng; valid: boolean; label?: string } | null;
  showAllAlerts?: boolean;
  onPickCoordinate?: (loc: LatLng) => void;
  onSelectVehicle?: (vehicleId: number) => void;
  onMapDragStart?: () => void;
  className?: string;
}

const DEFAULT_LAYERS: MapLayerVisibility = {
  serviceAreas: true,
  riskZones: true,
  depots: true,
  customers: true,
  corridors: true,
  routes: true,
  trail: true,
  vehicles: true,
  alerts: true,
};

function stopPinColor(status: DeliveryStatus): string {
  if (status === 'DELIVERED') return '#16a34a';
  if (status === 'ON_THE_WAY') return '#d97706';
  if (status === 'FAILED') return '#dc2626';
  return '#64748b';
}

export function LeafletMap({
  depots = [],
  customers = [],
  serviceAreas = [],
  riskZones = [],
  trips = [],
  deliveries = [],
  vehicles = [],
  users = [],
  gpsLogs = [],
  alerts = [],
  layers: layerProp,
  selectedTripId = null,
  selectedVehicleId = null,
  autoFollow = false,
  focusPoint = null,
  pickCoordinateMode = false,
  pickedCoordinate = null,
  previewPolygon = null,
  podMarker = null,
  showAllAlerts = false,
  onPickCoordinate,
  onSelectVehicle,
  onMapDragStart,
  className = 'h-[520px] w-full',
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pickMarkerRef = useRef<L.Marker | null>(null);
  const onPickRef = useRef(onPickCoordinate);
  onPickRef.current = onPickCoordinate;
  const onDragStartRef = useRef(onMapDragStart);
  onDragStartRef.current = onMapDragStart;

  const hasInitializedFocusRef = useRef(false);

  const layers = { ...DEFAULT_LAYERS, ...layerProp };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialCenter: [number, number] = focusPoint
      ? [focusPoint.lat, focusPoint.lng]
      : [-2.01, 105.78];
    const initialZoom = focusPoint ? (focusPoint.zoom ?? 13) : 9;
    if (focusPoint) {
      hasInitializedFocusRef.current = true;
    }

    const map = L.map(el, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    map.on('dragstart', () => {
      if (onDragStartRef.current) {
        onDragStartRef.current();
      }
    });

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      hasInitializedFocusRef.current = false;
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
        html: `<div style="width:22px;height:22px;border-radius:9999px;background:#1d4ed8;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.45);cursor:${pickCoordinateMode ? 'grab' : 'pointer'};"></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const marker = L.marker([pickedCoordinate.lat, pickedCoordinate.lng], {
        icon,
        draggable: pickCoordinateMode,
        zIndexOffset: 1000,
      }).addTo(map);

      if (pickCoordinateMode) {
        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          if (onPickRef.current) {
            onPickRef.current({
              lat: Number(pos.lat.toFixed(6)),
              lng: Number(pos.lng.toFixed(6)),
            });
          }
        });
      } else {
        marker.bindPopup(
          `<div style="font-size:12px;"><strong>Titik Dipilih</strong><br/><span style="font-family:monospace;">${formatCoord(pickedCoordinate)}</span></div>`
        );
      }
      pickMarkerRef.current = marker;
    }
  }, [pickedCoordinate, pickCoordinateMode]);

  // Focus pan/zoom when requested
  const prevFocusSigRef = useRef<string | null>(
    focusPoint
      ? `${focusPoint.lat}:${focusPoint.lng}:${focusPoint.zoom ?? 13}:${focusPoint.key ?? ''}`
      : null
  );
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoint) return;
    const sig = `${focusPoint.lat}:${focusPoint.lng}:${focusPoint.zoom ?? 13}:${focusPoint.key ?? ''}`;
    if (hasInitializedFocusRef.current && prevFocusSigRef.current === sig) {
      return;
    }
    prevFocusSigRef.current = sig;
    hasInitializedFocusRef.current = true;
    map.flyTo([focusPoint.lat, focusPoint.lng], focusPoint.zoom ?? 13, {
      duration: 0.55,
    });
  }, [focusPoint?.lat, focusPoint?.lng, focusPoint?.zoom, focusPoint?.key]);

  // Auto-follow selected vehicle smoothly when enabled
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !autoFollow || selectedVehicleId === null) return;
    const latest = [...gpsLogs]
      .reverse()
      .find((g) => g.vehicle_id === selectedVehicleId);
    if (latest) {
      map.panTo([latest.location.lat, latest.location.lng], {
        animate: true,
        duration: 0.55,
      });
    }
  }, [autoFollow, selectedVehicleId, gpsLogs]);

  // Render all operational layers
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const openAlertsByVehicle = new Set(
      alerts
        .filter((a) => a.status === 'NEW' || a.status === 'CHECKED')
        .map((a) => a.vehicle_id)
    );

    // 1. Service Areas
    if (layers.serviceAreas) {
      for (const area of serviceAreas) {
        for (const ring of area.boundary) {
          const poly = L.polygon(
            ring.map((p) => [p.lat, p.lng] as [number, number]),
            {
              color: '#0f172a',
              weight: 1.5,
              dashArray: '6 5',
              fillColor: '#1d4ed8',
              fillOpacity: 0.03,
              interactive: !pickCoordinateMode,
            }
          ).addTo(group);
          if (!pickCoordinateMode) {
            poly.bindPopup(
              `<div style="font-size:12px;"><strong>${area.area_name}</strong><br/>Area Layanan Operasional</div>`
            );
          }
        }
      }
    }

    // 2. Risk Zones (PORT & CRIME)
    if (layers.riskZones) {
      for (const rz of riskZones) {
        const isPort = rz.zone_type === 'PORT';
        const stroke = isPort ? '#b45309' : '#dc2626';
        const fill = isPort ? '#f59e0b' : '#ef4444';
        const poly = L.polygon(
          rz.boundary.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: stroke,
            weight: 1.5,
            fillColor: fill,
            fillOpacity: rz.risk_level === 'HIGH' ? 0.2 : 0.12,
            interactive: !pickCoordinateMode,
          }
        ).addTo(group);
        if (!pickCoordinateMode) {
          poly.bindPopup(
            `<div style="font-size:12px;">
              <strong>${rz.zone_name}</strong><br/>
              Tipe: ${isPort ? 'Pelabuhan (PORT)' : 'Zona Rawan (CRIME)'}<br/>
              Risiko: ${RISK_LEVEL_META[rz.risk_level].label}
            </div>`
          );
        }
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

    // 3b. Actual GPS Breadcrumb Trail (Jejak Rute Aktual)
    if (layers.trail) {
      const trailVehicles =
        selectedVehicleId !== null
          ? vehicles.filter((v) => v.vehicle_id === selectedVehicleId)
          : vehicles;

      for (const v of trailVehicles) {
        const activeTrip = trips.find(
          (t) => t.vehicle_id === v.vehicle_id && t.status === 'ON_GOING'
        );
        const logs = gpsLogs
          .filter(
            (g) =>
              g.vehicle_id === v.vehicle_id &&
              (!activeTrip || g.trip_id === null || g.trip_id === activeTrip.trip_id)
          )
          .slice(-40);

        if (logs.length >= 2) {
          const hasOpenAlert = openAlertsByVehicle.has(v.vehicle_id);
          L.polyline(
            logs.map((g) => [g.location.lat, g.location.lng] as [number, number]),
            {
              color: hasOpenAlert ? '#dc2626' : '#f97316',
              weight: selectedVehicleId === v.vehicle_id ? 4 : 2.5,
              dashArray: '7 5',
              opacity: 0.9,
            }
          )
            .bindPopup(
              `<div style="font-size:12px;"><strong>Jejak Aktual ${v.license_plate}</strong><br/>${logs.length} titik GPS terakhir</div>`
            )
            .addTo(group);
        }
      }
    }

    // 4. Customer Geofences & Storefront Icons (+ Numbered Stop Badges when 1 Trip/Vehicle is Selected)
    if (layers.customers) {
      const stopByCustomerId = new Map<number, Delivery>();
      if (selectedTripId !== null && deliveries.length > 0) {
        deliveries
          .filter((d) => d.trip_id === selectedTripId)
          .sort((a, b) => a.stop_order - b.stop_order)
          .forEach((d) => {
            if (!stopByCustomerId.has(d.customer_id)) {
              stopByCustomerId.set(d.customer_id, d);
            }
          });
      }

      const storeSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>`;

      for (const c of customers) {
        const stopInfo = stopByCustomerId.get(c.customer_id);
        const isFilteringStops = selectedTripId !== null && stopByCustomerId.size > 0;
        const isMuted = isFilteringStops && !stopInfo;
        const pinBg = stopInfo ? stopPinColor(stopInfo.status) : '#059669';

        if (c.geofence.length >= 3) {
          L.polygon(
            c.geofence.map((p) => [p.lat, p.lng] as [number, number]),
            {
              color: pinBg,
              weight: stopInfo ? 2 : 1.3,
              fillColor: pinBg,
              fillOpacity: stopInfo ? 0.22 : isMuted ? 0.06 : 0.14,
              opacity: isMuted ? 0.45 : 0.9,
              interactive: !pickCoordinateMode,
            }
          ).addTo(group);
        }

        const size = stopInfo ? 28 : isMuted ? 22 : 26;
        const storeIcon = L.divIcon({
          className: 'resa-store-marker',
          html: `<div style="position:relative;width:${size}px;height:${size}px;border-radius:7px;background:${pinBg};border:2px solid #ffffff;box-shadow:0 3px 8px rgba(15,23,42,0.32);display:flex;align-items:center;justify-content:center;opacity:${isMuted ? '0.52' : '1'};">
            ${storeSvg}
            ${stopInfo
              ? `<span style="position:absolute;top:-7px;right:-7px;min-width:17px;height:17px;padding:0 3px;border-radius:9999px;background:#0f172a;color:#ffffff;font-family:JetBrains Mono,monospace;font-size:10px;font-weight:800;border:1.5px solid #ffffff;box-shadow:0 1px 4px rgba(15,23,42,0.4);display:flex;align-items:center;justify-content:center;line-height:1;">${stopInfo.stop_order}</span>`
              : ''
            }
          </div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const storeMarker = L.marker([c.location.lat, c.location.lng], {
          icon: storeIcon,
          zIndexOffset: stopInfo ? 420 : isMuted ? 80 : 180,
          interactive: !pickCoordinateMode,
        }).addTo(group);

        if (!pickCoordinateMode) {
          storeMarker
            .bindTooltip(
              stopInfo ? `Stop #${stopInfo.stop_order} · ${c.store_name}` : c.store_name,
              { direction: 'top', offset: [0, -(size / 2 + 2)] }
            )
            .bindPopup(
              `<div style="font-size:12px;">
                <strong>${stopInfo ? `Stop #${stopInfo.stop_order} · ` : ''}${c.store_name}</strong><br/>
                ${c.address}<br/>
                ${stopInfo
                ? `Status: <strong>${DELIVERY_STATUS_META[stopInfo.status].label}</strong><br/>`
                : ''
              }
                <span style="font-family:monospace;color:#475569;">${formatCoord(c.location)}</span>
              </div>`
            );
        }
      }
    }

    // 5. Depots
    if (layers.depots) {
      for (const d of depots) {
        const depotIcon = L.divIcon({
          className: 'resa-depot-marker',
          html: `<div style="padding:2px 6px;border-radius:4px;background:#0f172a;color:#ffffff;font-size:10px;font-weight:600;border:1.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);white-space:nowrap;">GUDANG</div>`,
          iconSize: [46, 20],
          iconAnchor: [23, 10],
        });
        const depotMarker = L.marker([d.location.lat, d.location.lng], {
          icon: depotIcon,
          interactive: !pickCoordinateMode,
        }).addTo(group);
        if (!pickCoordinateMode) {
          depotMarker.bindPopup(
            `<div style="font-size:12px;">
              <strong>${d.depot_name}</strong><br/>
              ${d.address}<br/>
              <span style="font-family:monospace;color:#475569;">${formatCoord(d.location)}</span>
            </div>`
          );
        }
      }
    }

    // 6. Active Alerts (or all passed alerts when showAllAlerts is enabled in AlertsView)
    if (layers.alerts) {
      const visibleAlerts = showAllAlerts
        ? alerts
        : alerts.filter((a) => a.status === 'NEW' || a.status === 'CHECKED');
      for (const al of visibleAlerts.slice(0, 25)) {
        const meta = ALERT_TYPE_META[al.alert_type];
        const pinColor = al.status === 'FALSE_ALARM' ? '#475569' : '#dc2626';
        const alertIcon = L.divIcon({
          className: 'resa-alert-marker',
          html: `<div style="width:22px;height:22px;border-radius:4px;background:${pinColor};color:#ffffff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);">!</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });

        L.marker([al.location.lat, al.location.lng], { icon: alertIcon, zIndexOffset: 650 })
          .bindPopup(
            `<div style="font-size:12px;">
              <strong style="color:${pinColor};">${meta.label}</strong><br/>
              ${al.notes || meta.description}<br/>
              <span style="font-family:monospace;color:#475569;">${formatTimeOnly(al.created_at)} · ${formatCoord(al.location)}</span>
            </div>`
          )
          .addTo(group);
      }
    }

    // 7. Vehicles (latest GPS log per vehicle with distinct icon + short driver name)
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
        const shortName = getShortDriverName(driver?.full_name);

        const isSelected = selectedVehicleId === v.vehicle_id;
        const hasOpenAlert = openAlertsByVehicle.has(v.vehicle_id);
        const isDanger = v.status === 'MISSING' || hasOpenAlert;
        const isOnTrip = v.status === 'ON_TRIP';

        const circleBg = isDanger
          ? '#dc2626'
          : isSelected
            ? '#f59e0b'
            : isOnTrip
              ? '#0f172a'
              : '#475569';
        const pulseColor = isDanger
          ? 'rgba(220,38,38,0.55)'
          : isSelected
            ? 'rgba(245,158,11,0.55)'
            : 'rgba(37,99,235,0.45)';
        const plateBg = isDanger ? '#b91c1c' : '#0f172a';
        const plateBorder = isSelected ? '#f59e0b' : '#ffffff';
        const showPulse = isOnTrip || isDanger || isSelected;
        const labelText = shortName ? `${v.license_plate} · ${shortName}` : v.license_plate;

        const truckSvg =
          v.vehicle_type === 'PICKUP'
            ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-2.96-3.7A1 1 0 0 0 18.04 9H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`
            : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17h4V5H2v12h3"/><path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>`;

        const vehicleIcon = L.divIcon({
          className: 'resa-vehicle-marker',
          html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:${isSelected ? 'scale(1.1)' : 'scale(1)'};transition:transform 0.15s ease;">
            <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
              ${showPulse
              ? `<span class="resa-vehicle-pulse" style="position:absolute;inset:0;border-radius:9999px;background:${pulseColor};"></span>`
              : ''
            }
              <div style="position:relative;z-index:2;width:32px;height:32px;border-radius:9999px;background:${circleBg};border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;">
                ${truckSvg}
              </div>
              ${isDanger
              ? `<span style="position:absolute;top:-2px;right:-2px;z-index:3;width:14px;height:14px;border-radius:9999px;background:#fef2f2;color:#dc2626;border:1.5px solid #dc2626;font-size:9px;font-weight:800;display:flex;align-items:center;justify-content:center;">!</span>`
              : ''
            }
            </div>
            <div style="margin-top:2px;padding:1.5px 7px;border-radius:4px;background:${plateBg};color:#ffffff;font-family:JetBrains Mono,monospace;font-size:10px;font-weight:700;border:1.5px solid ${plateBorder};box-shadow:0 2px 6px rgba(15,23,42,0.35);white-space:nowrap;line-height:1.25;">
              ${labelText}
            </div>
          </div>`,
          iconSize: [132, 56],
          iconAnchor: [66, 18],
        });

        const marker = L.marker([latestLog.location.lat, latestLog.location.lng], {
          icon: vehicleIcon,
          zIndexOffset: isSelected ? 900 : isDanger ? 750 : 500,
        })
          .bindPopup(
            `<div style="font-size:12px;min-width:190px;">
              <strong>${labelText}</strong> (${VEHICLE_TYPE_LABELS[v.vehicle_type]})<br/>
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

    // 8. POD Verification Pin (used in DeliveriesView modal)
    if (podMarker) {
      const bg = podMarker.valid ? '#059669' : '#dc2626';
      const symbol = podMarker.valid ? '✓' : '!';
      const pinLabel =
        podMarker.label || (podMarker.valid ? 'Lokasi Toko (Sah)' : 'Di Luar Area Toko');
      const podIcon = L.divIcon({
        className: 'resa-store-marker',
        html: `<div style="display:flex;flex-direction:column;align-items:center;">
          <div style="width:28px;height:28px;border-radius:9999px;background:${bg};color:#ffffff;font-size:13px;font-weight:800;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;">${symbol}</div>
          <div style="margin-top:2px;padding:1.5px 7px;border-radius:4px;background:${bg};color:#ffffff;font-family:Inter,system-ui,sans-serif;font-size:10px;font-weight:700;border:1.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);white-space:nowrap;">
            ${pinLabel}
          </div>
        </div>`,
        iconSize: [180, 48],
        iconAnchor: [90, 14],
      });
      L.marker([podMarker.location.lat, podMarker.location.lng], {
        icon: podIcon,
        zIndexOffset: 950,
      })
        .bindPopup(
          `<div style="font-size:12px;">
            <strong style="color:${bg};">${pinLabel}</strong><br/>
            <span>${podMarker.valid ? 'Tiba di lokasi toko' : 'Di luar area toko'}</span><br/>
            <span style="font-family:monospace;color:#475569;">${formatCoord(podMarker.location)}</span>
          </div>`
        )
        .addTo(group);
    }

    // 9. Live Preview Polygon (used in MasterDataView for Geofence / Risk Zone / Service Area)
    if (previewPolygon && previewPolygon.points.length >= 3) {
      const strokeColor = previewPolygon.color || '#1d4ed8';
      const previewLayer = L.polygon(
        previewPolygon.points.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: strokeColor,
          weight: 2.5,
          dashArray: '6 4',
          fillColor: strokeColor,
          fillOpacity: 0.22,
          interactive: !pickCoordinateMode,
        }
      ).addTo(group);
      if (!pickCoordinateMode) {
        previewLayer.bindPopup(
          `<div style="font-size:12px;"><strong>${previewPolygon.label || 'Pratinjau Area Baru'}</strong></div>`
        );
      }
    }
  }, [
    depots,
    customers,
    serviceAreas,
    riskZones,
    trips,
    deliveries,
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
    layers.trail,
    layers.vehicles,
    layers.alerts,
    selectedTripId,
    selectedVehicleId,
    pickCoordinateMode,
    previewPolygon,
    podMarker,
    showAllAlerts,
    onSelectVehicle,
  ]);

  return (
    <div
      ref={containerRef}
      className={`rounded-lg border border-slate-200 overflow-hidden bg-slate-100 ${className}`}
    />
  );
}
