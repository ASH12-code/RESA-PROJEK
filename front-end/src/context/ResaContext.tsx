import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  Alert,
  AlertStatus,
  Customer,
  DeliveryStatus,
  Depot,
  LatLng,
  RiskZone,
  ServiceArea,
  SimulationMode,
  SystemStatePayload,
  TripStatus,
  User,
  Vehicle,
  WsServerMessage,
} from '../../../shared/types/resa';
import { ALERT_TYPE_META } from '../utils/formatters';
import { apiUrl, websocketUrl } from '../utils/api';

export interface ToastNotice {
  id: string;
  title: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
}

interface ResaContextValue {
  state: SystemStatePayload | null;
  stateLoadError: string | null;
  loading: boolean;
  wsConnected: boolean;
  currentUser: User | null;
  toasts: ToastNotice[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastNotice, 'id'>) => void;
  loginWithCredentials: (phone: string, password: string) => Promise<User>;
  logout: () => void;
  refreshState: () => Promise<void>;
  resetToSeed: () => Promise<void>;
  // Simulator
  toggleSimulator: (running: boolean) => Promise<void>;
  setSimulatorSpeed: (multiplier: number) => Promise<void>;
  setVehicleSimMode: (vehicleId: number, mode: SimulationMode) => Promise<void>;
  // Trips & Deliveries
  createTrip: (input: {
    vehicle_id: number;
    driver_id: number;
    depot_id: number;
    customer_ids: number[];
    corridor_width_m?: number;
  }) => Promise<void>;
  updateTripStatus: (tripId: number, status: TripStatus) => Promise<void>;
  updateDeliveryStatus: (
    deliveryId: number,
    status: DeliveryStatus,
    podLocation?: LatLng | null,
    podPhotoData?: string | null
  ) => Promise<void>;
  // Alerts
  updateAlertStatus: (alertId: number, status: AlertStatus, notes?: string) => Promise<void>;
  // Master Data CRUD
  saveUser: (data: Partial<User> & { user_id?: number }) => Promise<void>;
  deleteUser: (id: number) => Promise<void>;
  saveVehicle: (data: Partial<Vehicle> & { vehicle_id?: number }) => Promise<void>;
  deleteVehicle: (id: number) => Promise<void>;
  saveDepot: (data: Partial<Depot> & { depot_id?: number }) => Promise<void>;
  deleteDepot: (id: number) => Promise<void>;
  saveCustomer: (
    data: Partial<Customer> & { customer_id?: number; geofence_radius_m?: number }
  ) => Promise<void>;
  deleteCustomer: (id: number) => Promise<void>;
  saveRiskZone: (data: Partial<RiskZone> & { risk_zone_id?: number }) => Promise<void>;
  deleteRiskZone: (id: number) => Promise<void>;
  saveServiceArea: (data: Partial<ServiceArea> & { area_id?: number }) => Promise<void>;
  deleteServiceArea: (id: number) => Promise<void>;
}

const ResaContext = createContext<ResaContextValue | null>(null);

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Terjadi kesalahan pada server.');
  }
  return data as T;
}

export function ResaProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SystemStatePayload | null>(null);
  const [stateLoadError, setStateLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = sessionStorage.getItem('resa_current_user');
      if (!saved) return null;
      const parsed = JSON.parse(saved) as User;
      if (parsed.role !== 'ADMIN' && parsed.role !== 'DRIVER') {
        sessionStorage.removeItem('resa_current_user');
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastNotice, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const data = await apiJson<SystemStatePayload>('/api/state');
      setState(data);
      setStateLoadError(null);
    } catch (error) {
      setStateLoadError(
        error instanceof Error ? error.message : 'Tidak diketahui.'
      );
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshState().catch((err) => {
      console.error(err);
      setLoading(false);
    });
  }, [refreshState]);

  useEffect(() => {
    let disposed = false;

    const connectWs = () => {
      if (disposed) return;
      const ws = new WebSocket(websocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (!disposed) setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as WsServerMessage;
          if (msg.type === 'init:state' || msg.type === 'master:updated') {
            setState(msg.payload);
            setLoading(false);
          } else if (msg.type === 'gps:update') {
            setState((prev) => {
              if (!prev) return prev;
              const exists = prev.gps_logs.some(
                (g) => g.log_id === msg.payload.log.log_id
              );
              return {
                ...prev,
                gps_logs: exists
                  ? prev.gps_logs
                  : [...prev.gps_logs.slice(-499), msg.payload.log],
                simulator: msg.payload.simulator,
              };
            });
          } else if (msg.type === 'simulator:updated') {
            setState((prev) => (prev ? { ...prev, simulator: msg.payload } : prev));
          } else if (msg.type === 'alert:created') {
            const newAlert: Alert = msg.payload;
            setState((prev) => {
              if (!prev) return prev;
              if (prev.alerts.some((a) => a.alert_id === newAlert.alert_id)) return prev;
              return {
                ...prev,
                alerts: [newAlert, ...prev.alerts].slice(0, 200),
              };
            });
            const meta = ALERT_TYPE_META[newAlert.alert_type];
            pushToast({
              title: `Alert Baru: ${meta.label}`,
              message: newAlert.notes || meta.description,
              tone: meta.severity === 'HIGH' ? 'danger' : 'warning',
            });
          } else if (msg.type === 'alert:updated') {
            setState((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                alerts: prev.alerts.map((a) =>
                  a.alert_id === msg.payload.alert_id ? msg.payload : a
                ),
              };
            });
          } else if (msg.type === 'trip:updated') {
            setState((prev) => {
              if (!prev) return prev;
              const { trip, vehicle, deliveries } = msg.payload;
              return {
                ...prev,
                trips: prev.trips.map((t) => (t.trip_id === trip.trip_id ? trip : t)),
                vehicles: vehicle
                  ? prev.vehicles.map((v) =>
                    v.vehicle_id === vehicle.vehicle_id ? vehicle : v
                  )
                  : prev.vehicles,
                deliveries: deliveries
                  ? prev.deliveries.map((d) => {
                    const updated = deliveries.find(
                      (ud) => ud.delivery_id === d.delivery_id
                    );
                    return updated || d;
                  })
                  : prev.deliveries,
              };
            });
          } else if (msg.type === 'delivery:updated') {
            setState((prev) => {
              if (!prev) return prev;
              const { delivery, trip, vehicle, deliveries } = msg.payload;
              return {
                ...prev,
                deliveries: prev.deliveries.map((d) => {
                  if (deliveries) {
                    const matched = deliveries.find((ud) => ud.delivery_id === d.delivery_id);
                    if (matched) return matched;
                  }
                  return d.delivery_id === delivery.delivery_id ? delivery : d;
                }),
                trips: trip
                  ? prev.trips.map((t) => (t.trip_id === trip.trip_id ? trip : t))
                  : prev.trips,
                vehicles: vehicle
                  ? prev.vehicles.map((v) =>
                    v.vehicle_id === vehicle.vehicle_id ? vehicle : v
                  )
                  : prev.vehicles,
              };
            });
          }
        } catch (err) {
          console.error('WS parse error:', err);
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          setWsConnected(false);
          reconnectTimerRef.current = window.setTimeout(connectWs, 3000);
        }
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [pushToast]);

  const setAuthenticatedUser = useCallback((user: User | null) => {
    setCurrentUser(user);
    if (user) {
      sessionStorage.setItem('resa_current_user', JSON.stringify(user));
    } else {
      sessionStorage.removeItem('resa_current_user');
    }
  }, []);

  // Keep currentUser synced if user profile is edited in Master Data
  useEffect(() => {
    if (!state || !currentUser) return;
    const latest = state.users.find((u) => u.user_id === currentUser.user_id);
    if (
      latest &&
      (latest.full_name !== currentUser.full_name ||
        latest.phone_number !== currentUser.phone_number ||
        latest.role !== currentUser.role)
    ) {
      setAuthenticatedUser(latest);
    }
  }, [state, currentUser, setAuthenticatedUser]);

  const loginWithCredentials = useCallback(
    async (phone_number: string, password: string) => {
      const { user } = await apiJson<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone_number, password }),
      });
      setAuthenticatedUser(user);
      return user;
    },
    [setAuthenticatedUser]
  );

  const logout = useCallback(() => {
    setAuthenticatedUser(null);
  }, [setAuthenticatedUser]);

  const resetToSeed = useCallback(async () => {
    await apiJson('/api/reset-seed', { method: 'POST' });
    pushToast({
      title: 'Data Direset',
      message: 'Database operasional Bangka dikembalikan ke kondisi awal.',
      tone: 'info',
    });
  }, [pushToast]);

  const toggleSimulator = useCallback(async (running: boolean) => {
    await apiJson('/api/simulator/toggle', {
      method: 'POST',
      body: JSON.stringify({ running }),
    });
  }, []);

  const setSimulatorSpeed = useCallback(async (speed_multiplier: number) => {
    await apiJson('/api/simulator/speed', {
      method: 'POST',
      body: JSON.stringify({ speed_multiplier }),
    });
  }, []);

  const setVehicleSimMode = useCallback(async (vehicle_id: number, mode: SimulationMode) => {
    await apiJson('/api/simulator/vehicle-mode', {
      method: 'POST',
      body: JSON.stringify({ vehicle_id, mode }),
    });
  }, []);

  const createTrip = useCallback(
    async (input: {
      vehicle_id: number;
      driver_id: number;
      depot_id: number;
      customer_ids: number[];
      corridor_width_m?: number;
    }) => {
      await apiJson('/api/trips', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      pushToast({
        title: 'Trip Dibuat',
        message: 'Rute koridor dan token pelacakan berhasil dibuat.',
        tone: 'success',
      });
    },
    [pushToast]
  );

  const updateTripStatus = useCallback(
    async (tripId: number, status: TripStatus) => {
      await apiJson(`/api/trips/${tripId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      pushToast({
        title: 'Status Trip Diperbarui',
        message: `Trip #${tripId} kini berstatus ${status}.`,
        tone: 'success',
      });
    },
    [pushToast]
  );

  const updateDeliveryStatus = useCallback(
    async (
      deliveryId: number,
      status: DeliveryStatus,
      podLocation?: LatLng | null,
      podPhotoData?: string | null
    ) => {
      await apiJson(`/api/deliveries/${deliveryId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          pod_location: podLocation,
          ...(podPhotoData ? { pod_photo_data: podPhotoData } : {}),
        }),
      });
      pushToast({
        title: 'Status Pengiriman Diperbarui',
        message:
          status === 'DELIVERED'
            ? 'Bukti Pengiriman & Bukti Serah Tangan berhasil direkam.'
            : `Stop pengiriman diperbarui menjadi ${status}.`,
        tone: 'success',
      });
    },
    [pushToast]
  );

  const updateAlertStatus = useCallback(
    async (alertId: number, status: AlertStatus, notes?: string) => {
      await apiJson(`/api/alerts/${alertId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, notes }),
      });
      pushToast({
        title: 'Alert Ditindaklanjuti',
        message: `Alert #${alertId} ditandai ${status}.`,
        tone: 'info',
      });
    },
    [pushToast]
  );

  const saveUser = useCallback(async (data: Partial<User> & { user_id?: number }) => {
    if (data.user_id) {
      await apiJson(`/api/users/${data.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
    } else {
      await apiJson('/api/users', { method: 'POST', body: JSON.stringify(data) });
    }
  }, []);

  const deleteUser = useCallback(async (id: number) => {
    await apiJson(`/api/users/${id}`, { method: 'DELETE' });
  }, []);

  const saveVehicle = useCallback(
    async (data: Partial<Vehicle> & { vehicle_id?: number }) => {
      if (data.vehicle_id) {
        await apiJson(`/api/vehicles/${data.vehicle_id}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
      } else {
        await apiJson('/api/vehicles', { method: 'POST', body: JSON.stringify(data) });
      }
    },
    []
  );

  const deleteVehicle = useCallback(async (id: number) => {
    await apiJson(`/api/vehicles/${id}`, { method: 'DELETE' });
  }, []);

  const saveDepot = useCallback(async (data: Partial<Depot> & { depot_id?: number }) => {
    if (data.depot_id) {
      await apiJson(`/api/depots/${data.depot_id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
    } else {
      await apiJson('/api/depots', { method: 'POST', body: JSON.stringify(data) });
    }
  }, []);

  const deleteDepot = useCallback(async (id: number) => {
    await apiJson(`/api/depots/${id}`, { method: 'DELETE' });
  }, []);

  const saveCustomer = useCallback(
    async (
      data: Partial<Customer> & { customer_id?: number; geofence_radius_m?: number }
    ) => {
      if (data.customer_id) {
        await apiJson(`/api/customers/${data.customer_id}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
      } else {
        await apiJson('/api/customers', { method: 'POST', body: JSON.stringify(data) });
      }
    },
    []
  );

  const deleteCustomer = useCallback(async (id: number) => {
    await apiJson(`/api/customers/${id}`, { method: 'DELETE' });
  }, []);

  const saveRiskZone = useCallback(
    async (data: Partial<RiskZone> & { risk_zone_id?: number }) => {
      if (data.risk_zone_id) {
        await apiJson(`/api/risk-zones/${data.risk_zone_id}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
      } else {
        await apiJson('/api/risk-zones', { method: 'POST', body: JSON.stringify(data) });
      }
    },
    []
  );

  const deleteRiskZone = useCallback(async (id: number) => {
    await apiJson(`/api/risk-zones/${id}`, { method: 'DELETE' });
  }, []);

  const saveServiceArea = useCallback(
    async (data: Partial<ServiceArea> & { area_id?: number }) => {
      if (data.area_id) {
        await apiJson(`/api/service-areas/${data.area_id}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
      } else {
        await apiJson('/api/service-areas', { method: 'POST', body: JSON.stringify(data) });
      }
    },
    []
  );

  const deleteServiceArea = useCallback(async (id: number) => {
    await apiJson(`/api/service-areas/${id}`, { method: 'DELETE' });
  }, []);

  const value = useMemo<ResaContextValue>(
    () => ({
      state,
      stateLoadError,
      loading,
      wsConnected,
      currentUser,
      toasts,
      dismissToast,
      pushToast,
      loginWithCredentials,
      logout,
      refreshState,
      resetToSeed,
      toggleSimulator,
      setSimulatorSpeed,
      setVehicleSimMode,
      createTrip,
      updateTripStatus,
      updateDeliveryStatus,
      updateAlertStatus,
      saveUser,
      deleteUser,
      saveVehicle,
      deleteVehicle,
      saveDepot,
      deleteDepot,
      saveCustomer,
      deleteCustomer,
      saveRiskZone,
      deleteRiskZone,
      saveServiceArea,
      deleteServiceArea,
    }),
    [
      state,
      stateLoadError,
      loading,
      wsConnected,
      currentUser,
      toasts,
      dismissToast,
      pushToast,
      loginWithCredentials,
      logout,
      refreshState,
      resetToSeed,
      toggleSimulator,
      setSimulatorSpeed,
      setVehicleSimMode,
      createTrip,
      updateTripStatus,
      updateDeliveryStatus,
      updateAlertStatus,
      saveUser,
      deleteUser,
      saveVehicle,
      deleteVehicle,
      saveDepot,
      deleteDepot,
      saveCustomer,
      deleteCustomer,
      saveRiskZone,
      deleteRiskZone,
      saveServiceArea,
      deleteServiceArea,
    ]
  );

  return <ResaContext.Provider value={value}>{children}</ResaContext.Provider>;
}

export function useResa() {
  const ctx = useContext(ResaContext);
  if (!ctx) throw new Error('useResa must be used within ResaProvider');
  return ctx;
}
