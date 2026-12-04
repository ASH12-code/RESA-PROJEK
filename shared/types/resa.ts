export type UserRole = 'OWNER' | 'ADMIN' | 'DRIVER' | 'RECEIVER';

export type VehicleType = 'PICKUP' | 'VAN' | 'BOX_TRUCK';
export type VehicleStatus = 'AVAILABLE' | 'ON_TRIP' | 'MAINTENANCE' | 'MISSING';

export type TripStatus = 'PLANNED' | 'ON_GOING' | 'COMPLETED' | 'CANCELLED';

export type DeliveryStatus = 'PENDING' | 'ON_THE_WAY' | 'DELIVERED' | 'FAILED';

export type RiskZoneType = 'CRIME' | 'PORT';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type AlertType =
  | 'UNAUTHORIZED_STOP'
  | 'OFF_ROUTE'
  | 'OUT_OF_AREA'
  | 'PORT_ENTRY'
  | 'SIGNAL_LOST'
  | 'RISK_ZONE';

export type AlertStatus = 'NEW' | 'CHECKED' | 'FALSE_ALARM' | 'CONFIRMED';

export type SimulationMode =
  | 'NORMAL'
  | 'OFF_ROUTE'
  | 'PORT_ENTRY'
  | 'RISK_ZONE'
  | 'UNAUTHORIZED_STOP'
  | 'OUT_OF_AREA'
  | 'SIGNAL_LOST';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface User {
  user_id: number;
  full_name: string;
  phone_number: string;
  password?: string;
  role: UserRole;
  created_at: string;
}

export interface Depot {
  depot_id: number;
  depot_name: string;
  address: string;
  location: LatLng;
}

export interface Customer {
  customer_id: number;
  user_id: number | null;
  store_name: string;
  address: string;
  location: LatLng;
  geofence: LatLng[];
}

export interface ServiceArea {
  area_id: number;
  area_name: string;
  boundary: LatLng[][]; // Array of polygon rings (MultiPolygon support)
}

export interface RiskZone {
  risk_zone_id: number;
  zone_name: string;
  zone_type: RiskZoneType;
  risk_level: RiskLevel;
  boundary: LatLng[];
}

export interface Vehicle {
  vehicle_id: number;
  license_plate: string;
  vehicle_type: VehicleType;
  status: VehicleStatus;
}

export interface Trip {
  trip_id: number;
  vehicle_id: number;
  driver_id: number;
  depot_id: number;
  planned_route: LatLng[];
  route_corridor: LatLng[];
  start_time: string | null;
  end_time: string | null;
  status: TripStatus;
  created_at: string;
}

export interface Delivery {
  delivery_id: number;
  trip_id: number;
  customer_id: number;
  stop_order: number;
  tracking_token: string;
  status: DeliveryStatus;
  pod_location: LatLng | null;
  pod_photo_url?: string | null;
  delivered_at: string | null;
}

export interface GpsLog {
  log_id: number;
  trip_id: number | null;
  vehicle_id: number;
  location: LatLng;
  speed: number;
  recorded_at: string;
}

export interface Alert {
  alert_id: number;
  trip_id: number | null;
  vehicle_id: number;
  alert_type: AlertType;
  location: LatLng;
  created_at: string;
  status: AlertStatus;
  notes?: string;
}

export interface SimulatorVehicleState {
  vehicle_id: number;
  trip_id: number | null;
  mode: SimulationMode;
  waypoint_index: number;
  segment_progress: number;
  paused: boolean;
  last_ping_at: string;
  stopped_since: string | null;
}

export interface SimulatorStatus {
  running: boolean;
  tick_interval_ms: number;
  speed_multiplier: number;
  vehicles: Record<number, SimulatorVehicleState>;
}

export interface ResaDatabase {
  users: User[];
  depots: Depot[];
  customers: Customer[];
  service_areas: ServiceArea[];
  risk_zones: RiskZone[];
  vehicles: Vehicle[];
  trips: Trip[];
  deliveries: Delivery[];
  gps_logs: GpsLog[];
  alerts: Alert[];
  next_ids: {
    user_id: number;
    depot_id: number;
    customer_id: number;
    area_id: number;
    risk_zone_id: number;
    vehicle_id: number;
    trip_id: number;
    delivery_id: number;
    log_id: number;
    alert_id: number;
  };
}

export interface SystemStatePayload {
  users: User[];
  depots: Depot[];
  customers: Customer[];
  service_areas: ServiceArea[];
  risk_zones: RiskZone[];
  vehicles: Vehicle[];
  trips: Trip[];
  deliveries: Delivery[];
  gps_logs: GpsLog[];
  alerts: Alert[];
  simulator: SimulatorStatus;
}

export type WsServerMessage =
  | { type: 'init:state'; payload: SystemStatePayload }
  | { type: 'gps:update'; payload: { log: GpsLog; simulator: SimulatorStatus } }
  | { type: 'alert:created'; payload: Alert }
  | { type: 'alert:updated'; payload: Alert }
  | { type: 'trip:updated'; payload: { trip: Trip; vehicle?: Vehicle; deliveries?: Delivery[] } }
  | {
      type: 'delivery:updated';
      payload: { delivery: Delivery; trip?: Trip; vehicle?: Vehicle; deliveries?: Delivery[] };
    }
  | { type: 'master:updated'; payload: SystemStatePayload }
  | { type: 'simulator:updated'; payload: SimulatorStatus };
