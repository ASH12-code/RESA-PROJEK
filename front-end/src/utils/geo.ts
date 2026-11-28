import type { LatLng } from '../../../shared/types/resa';

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pointInPolygon(point: LatLng, polygon: LatLng[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng;
    const yi = polygon[i].lat;
    const xj = polygon[j].lng;
    const yj = polygon[j].lat;
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInMultiPolygon(point: LatLng, rings: LatLng[][]): boolean {
  return rings.some((ring) => pointInPolygon(point, ring));
}

export function getShortDriverName(fullName: string | null | undefined): string {
  if (!fullName) return '';
  return fullName.trim().split(/\s+/)[0] || '';
}

export function totalPolylineKm(points: LatLng[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += haversineKm(points[i], points[i + 1]);
  }
  return total;
}

export function generateCorridorPolygon(
  route: LatLng[],
  bufferMeters = 750
): LatLng[] {
  if (route.length < 2) return [];
  const leftSide: LatLng[] = [];
  const rightSide: LatLng[] = [];

  for (let i = 0; i < route.length; i++) {
    const prev = route[Math.max(0, i - 1)];
    const next = route[Math.min(route.length - 1, i + 1)];
    const curr = route[i];

    const cosLat = Math.cos(toRad(curr.lat));
    const dx = (next.lng - prev.lng) * cosLat;
    const dy = next.lat - prev.lat;
    const len = Math.hypot(dx, dy) || 1;

    const nx = -dy / len;
    const ny = dx / len;

    const latOffset = (bufferMeters / 111320) * ny;
    const lngOffset = (bufferMeters / (111320 * cosLat)) * nx;

    leftSide.push({
      lat: Number((curr.lat + latOffset).toFixed(6)),
      lng: Number((curr.lng + lngOffset).toFixed(6)),
    });
    rightSide.push({
      lat: Number((curr.lat - latOffset).toFixed(6)),
      lng: Number((curr.lng - lngOffset).toFixed(6)),
    });
  }

  return [...leftSide, ...rightSide.reverse()];
}

export function generateCirclePolygon(
  center: LatLng,
  radiusMeters = 300,
  sides = 24
): LatLng[] {
  const cosLat = Math.cos(toRad(center.lat));
  const dLat = radiusMeters / 111320;
  const dLng = radiusMeters / (111320 * Math.max(0.1, cosLat));
  const points: LatLng[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (2 * Math.PI * i) / sides;
    points.push({
      lat: Number((center.lat + dLat * Math.sin(angle)).toFixed(6)),
      lng: Number((center.lng + dLng * Math.cos(angle)).toFixed(6)),
    });
  }
  return points;
}

export function estimatePolygonRadiusMeters(center: LatLng, polygon: LatLng[]): number {
  if (polygon.length === 0) return 300;
  const avgKm =
    polygon.reduce((sum, p) => sum + haversineKm(center, p), 0) / polygon.length;
  const meters = Math.round((avgKm * 1000) / 50) * 50;
  return Math.max(150, Math.min(800, meters || 300));
}
