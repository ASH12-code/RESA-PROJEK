import type { LatLng } from '../../shared/types/resa.ts';

const EARTH_RADIUS_M = 6371000;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);

  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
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

function pointToSegmentDistanceMeters(p: LatLng, a: LatLng, b: LatLng): number {
  const cosLat = Math.cos(toRadians((a.lat + b.lat) / 2));
  const meterPerDegLat = 111320;
  const meterPerDegLng = 111320 * cosLat;

  const px = (p.lng - a.lng) * meterPerDegLng;
  const py = (p.lat - a.lat) * meterPerDegLat;
  const bx = (b.lng - a.lng) * meterPerDegLng;
  const by = (b.lat - a.lat) * meterPerDegLat;

  const lenSq = bx * bx + by * by;
  if (lenSq === 0) {
    return Math.hypot(px, py);
  }

  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  const projX = t * bx;
  const projY = t * by;

  return Math.hypot(px - projX, py - projY);
}

export function distanceToPolylineMeters(point: LatLng, line: LatLng[]): number {
  if (line.length === 0) return Infinity;
  if (line.length === 1) return haversineDistanceMeters(point, line[0]);

  let minDist = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const d = pointToSegmentDistanceMeters(point, line[i], line[i + 1]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export function generateCirclePolygon(
  center: LatLng,
  radiusMeters = 250,
  sides = 16
): LatLng[] {
  const cosLat = Math.cos(toRadians(center.lat));
  const dLat = radiusMeters / 111320;
  const dLng = radiusMeters / (111320 * cosLat);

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

export function generateCorridorPolygon(
  route: LatLng[],
  bufferMeters = 750
): LatLng[] {
  if (route.length === 0) return [];
  if (route.length === 1) return generateCirclePolygon(route[0], bufferMeters, 12);

  const leftSide: LatLng[] = [];
  const rightSide: LatLng[] = [];

  for (let i = 0; i < route.length; i++) {
    const prev = route[Math.max(0, i - 1)];
    const next = route[Math.min(route.length - 1, i + 1)];
    const curr = route[i];

    const cosLat = Math.cos(toRadians(curr.lat));
    const dx = (next.lng - prev.lng) * cosLat;
    const dy = next.lat - prev.lat;
    const len = Math.hypot(dx, dy) || 1;

    // Normal perpendicular vector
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

export function interpolateLatLng(a: LatLng, b: LatLng, t: number): LatLng {
  return {
    lat: Number((a.lat + (b.lat - a.lat) * t).toFixed(6)),
    lng: Number((a.lng + (b.lng - a.lng) * t).toFixed(6)),
  };
}
