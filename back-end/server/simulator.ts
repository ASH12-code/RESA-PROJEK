import type {
  Alert,
  GpsLog,
  LatLng,
  SimulationMode,
  SimulatorStatus,
  SimulatorVehicleState,
  WsServerMessage,
} from '../../shared/types/resa.ts';
import { interpolateLatLng } from './geo.ts';
import type { ResaStore } from './store.ts';

export class GpsSimulator {
  private store: ResaStore;
  private broadcast: (msg: WsServerMessage) => void;
  private timer: NodeJS.Timeout | null = null;
  private running = true;
  private tickIntervalMs = 2500;
  private speedMultiplier = 1;
  private vehicleStates: Record<number, SimulatorVehicleState> = {};
  private ticking = false;

  constructor(store: ResaStore, broadcast: (msg: WsServerMessage) => void) {
    this.store = store;
    this.broadcast = broadcast;
    this.syncVehiclesFromStore();
  }

  public syncVehiclesFromStore(): void {
    const snap = this.store.getSnapshot();
    const activeTrips = snap.trips.filter((t) => t.status === 'ON_GOING');

    for (const trip of activeTrips) {
      if (!this.vehicleStates[trip.vehicle_id]) {
        this.vehicleStates[trip.vehicle_id] = {
          vehicle_id: trip.vehicle_id,
          trip_id: trip.trip_id,
          mode: 'NORMAL',
          waypoint_index: Math.min(2, Math.max(0, trip.planned_route.length - 2)),
          segment_progress: 0.25,
          paused: false,
          last_ping_at: new Date().toISOString(),
          stopped_since: null,
        };
      } else {
        this.vehicleStates[trip.vehicle_id].trip_id = trip.trip_id;
      }
    }

    // Remove finished trips from active simulation loop unless anomalously moving
    for (const vidStr of Object.keys(this.vehicleStates)) {
      const vid = Number(vidStr);
      const activeTrip = activeTrips.find((t) => t.vehicle_id === vid);
      if (!activeTrip) {
        delete this.vehicleStates[vid];
      }
    }
  }

  public getStatus(): SimulatorStatus {
    return {
      running: this.running,
      tick_interval_ms: this.tickIntervalMs,
      speed_multiplier: this.speedMultiplier,
      vehicles: this.vehicleStates,
    };
  }

  public start(): void {
    if (this.timer) clearInterval(this.timer);
    this.running = true;
    this.timer = setInterval(() => {
      this.tick().catch((error: unknown) => {
        console.error('GPS simulator failed to save a tick:', error);
      });
    }, this.tickIntervalMs);
    this.broadcast({ type: 'simulator:updated', payload: this.getStatus() });
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.broadcast({ type: 'simulator:updated', payload: this.getStatus() });
  }

  public setSpeedMultiplier(mult: number): void {
    this.speedMultiplier = Math.max(0.5, Math.min(4, mult));
    this.broadcast({ type: 'simulator:updated', payload: this.getStatus() });
  }

  public async setVehicleMode(vehicleId: number, mode: SimulationMode): Promise<void> {
    this.syncVehiclesFromStore();
    const snap = this.store.getSnapshot();
    const activeTrip = snap.trips.find(
      (t) => t.vehicle_id === vehicleId && t.status === 'ON_GOING'
    );

    if (!this.vehicleStates[vehicleId]) {
      this.vehicleStates[vehicleId] = {
        vehicle_id: vehicleId,
        trip_id: activeTrip?.trip_id ?? null,
        mode,
        waypoint_index: 0,
        segment_progress: 0,
        paused: false,
        last_ping_at: new Date().toISOString(),
        stopped_since: mode === 'UNAUTHORIZED_STOP' ? new Date().toISOString() : null,
      };
    } else {
      this.vehicleStates[vehicleId].mode = mode;
      this.vehicleStates[vehicleId].stopped_since =
        mode === 'UNAUTHORIZED_STOP' ? new Date().toISOString() : null;
    }

    // Immediate evaluation tick for responsive feedback when operator injects anomaly
    await this.processVehicleStep(this.vehicleStates[vehicleId], true);
    this.broadcast({ type: 'simulator:updated', payload: this.getStatus() });
  }

  private async tick(): Promise<void> {
    if (!this.running || this.ticking) return;
    this.ticking = true;
    try {
      this.syncVehiclesFromStore();
      for (const vState of Object.values(this.vehicleStates)) {
        if (!vState.paused) {
          await this.processVehicleStep(vState, false);
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  private async processVehicleStep(
    vState: SimulatorVehicleState,
    immediate: boolean
  ): Promise<void> {
    const snap = this.store.getSnapshot();
    const trip = snap.trips.find((t) => t.trip_id === vState.trip_id);
    if (!trip || trip.planned_route.length < 2) return;

    // SIGNAL_LOST: no GPS log sent, triggers SIGNAL_LOST alert immediately
    if (vState.mode === 'SIGNAL_LOST') {
      const latest = [...snap.gps_logs]
        .reverse()
        .find((g) => g.vehicle_id === vState.vehicle_id);
      const lastLoc = latest?.location || trip.planned_route[0];
      const alert = await this.store.createAlertIfNotCooledDown(
        vState.vehicle_id,
        vState.trip_id,
        'SIGNAL_LOST',
        lastLoc,
        'Perangkat GPS kendaraan tidak mengirimkan sinyal lebih dari ambang batas.'
      );
      if (alert) {
        this.broadcast({ type: 'alert:created', payload: alert });
      }
      return;
    }

    // Advance along route
    if (vState.mode !== 'UNAUTHORIZED_STOP') {
      const step = (immediate ? 0.08 : 0.14) * this.speedMultiplier;
      vState.segment_progress += step;
      if (vState.segment_progress >= 1) {
        vState.segment_progress = 0;
        vState.waypoint_index += 1;
        if (vState.waypoint_index >= trip.planned_route.length - 1) {
          vState.waypoint_index = 0; // Loop demo patrol smoothly
        }
      }
    }

    const pA = trip.planned_route[vState.waypoint_index];
    const pB = trip.planned_route[vState.waypoint_index + 1] || pA;
    let nextLoc: LatLng = interpolateLatLng(pA, pB, vState.segment_progress);
    let speed = 44 + Math.random() * 18;

    // Apply anomaly trajectory overrides for realistic geospatial testing
    if (vState.mode === 'OFF_ROUTE') {
      nextLoc = {
        lat: Number((nextLoc.lat + 0.024).toFixed(6)),
        lng: Number((nextLoc.lng + 0.028).toFixed(6)),
      };
      speed = 54;
    } else if (vState.mode === 'PORT_ENTRY') {
      // Pelabuhan Pangkalbalam or Tanjung Kalian depending on vehicle
      nextLoc =
        vState.vehicle_id === 2
          ? { lat: -2.0845, lng: 105.1265 }
          : { lat: -2.1045, lng: 106.1465 };
      speed = 26;
    } else if (vState.mode === 'RISK_ZONE') {
      // Jalur Sepi Hutan Kayu Besi or Air Anyir
      nextLoc =
        vState.vehicle_id === 2
          ? { lat: -2.0540, lng: 105.8720 }
          : { lat: -2.0285, lng: 106.1420 };
      speed = 38;
    } else if (vState.mode === 'OUT_OF_AREA') {
      // Keluar dari Pulau Bangka ke perairan utara
      nextLoc = { lat: -1.4650, lng: 106.1200 };
      speed = 48;
    } else if (vState.mode === 'UNAUTHORIZED_STOP') {
      // Berhenti di titik non-geofence
      nextLoc = {
        lat: Number((nextLoc.lat + 0.0065).toFixed(6)),
        lng: Number((nextLoc.lng + 0.0065).toFixed(6)),
      };
      speed = 0;
    }

    vState.last_ping_at = new Date().toISOString();

    const { log, newAlerts }: { log: GpsLog; newAlerts: Alert[] } =
      await this.store.recordGpsLog({
        vehicle_id: vState.vehicle_id,
        trip_id: vState.trip_id,
        location: nextLoc,
        speed,
        isStoppedOutside: vState.mode === 'UNAUTHORIZED_STOP',
      });

    this.broadcast({
      type: 'gps:update',
      payload: {
        log,
        simulator: this.getStatus(),
      },
    });

    for (const alert of newAlerts) {
      this.broadcast({ type: 'alert:created', payload: alert });
    }
  }
}
