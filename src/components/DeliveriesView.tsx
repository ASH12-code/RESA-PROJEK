import { Check, Copy, MapPin, PackageCheck, Search } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useResa } from '../context/ResaContext';
import type { DeliveryStatus } from '../types/resa';
import {
  DELIVERY_STATUS_META,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { StatusTag } from './StatusTag';

export function DeliveriesView() {
  const { state, currentUser, pushToast } = useResa();
  const [statusFilter, setStatusFilter] = useState<'ALL' | DeliveryStatus>('ALL');
  const [tokenQuery, setTokenQuery] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  if (!state) return null;

  const isReceiver = currentUser?.role === 'RECEIVER';

  const visibleDeliveries = useMemo(() => {
    const q = tokenQuery.trim().toLowerCase();
    return state.deliveries.filter((d) => {
      if (isReceiver && currentUser) {
        const cust = state.customers.find((c) => c.customer_id === d.customer_id);
        if (cust && cust.user_id !== currentUser.user_id && !q) {
          return false;
        }
      }
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (!q) return true;
      const cust = state.customers.find((c) => c.customer_id === d.customer_id);
      return (
        d.tracking_token.toLowerCase().includes(q) ||
        (cust?.store_name.toLowerCase().includes(q) ?? false) ||
        `#${d.trip_id}`.includes(q)
      );
    });
  }, [state, isReceiver, currentUser, statusFilter, tokenQuery]);

  const exactTokenMatch = useMemo(() => {
    const clean = tokenQuery.trim().toUpperCase();
    if (clean.length < 8) return null;
    return state.deliveries.find((d) => d.tracking_token.toUpperCase() === clean) || null;
  }, [state.deliveries, tokenQuery]);

  const copyToken = async (deliveryId: number, token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedId(deliveryId);
      pushToast({
        title: 'Token Disalin',
        message: token,
        tone: 'info',
      });
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      pushToast({
        title: 'Salin Manual',
        message: token,
        tone: 'info',
      });
    }
  };

  const renderTrackerStepper = (status: DeliveryStatus) => {
    const steps: { key: DeliveryStatus; label: string }[] = [
      { key: 'PENDING', label: 'Menunggu' },
      { key: 'ON_THE_WAY', label: 'Dalam Perjalanan' },
      { key: 'DELIVERED', label: 'Terkirim (POD)' },
    ];
    const currentIdx =
      status === 'DELIVERED' ? 2 : status === 'ON_THE_WAY' ? 1 : status === 'PENDING' ? 0 : -1;

    return (
      <div className="flex items-center gap-2 text-xs">
        {steps.map((s, idx) => {
          const active = idx <= currentIdx;
          return (
            <React.Fragment key={s.key}>
              <div
                className={`px-2.5 py-1 rounded border font-medium ${
                  active
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-400 border-slate-200'
                }`}
              >
                {s.label}
              </div>
              {idx < steps.length - 1 && (
                <div className={`h-px w-6 ${idx < currentIdx ? 'bg-emerald-500' : 'bg-slate-200'}`} />
              )}
            </React.Fragment>
          );
        })}
        {status === 'FAILED' && (
          <StatusTag label="Gagal Kirim" colorClass={DELIVERY_STATUS_META.FAILED.colorClass} />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Token Lookup Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Pelacakan Pengiriman & Token POD
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cari menggunakan tracking token 32 karakter, nama toko, atau ID trip.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tokenQuery}
                onChange={(e) => setTokenQuery(e.target.value)}
                placeholder="Cari token RESA2026... atau toko"
                className="pl-8 pr-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md w-72"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  ['ALL', 'Semua'],
                  ['PENDING', 'Menunggu'],
                  ['ON_THE_WAY', 'Di Jalan'],
                  ['DELIVERED', 'Terkirim'],
                  ['FAILED', 'Gagal'],
                ] as ['ALL' | DeliveryStatus, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    statusFilter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {exactTokenMatch && (
          <div className="p-4 rounded-md border border-blue-200 bg-blue-50/40 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-blue-700 font-medium">
                <PackageCheck className="w-4 h-4" />
                <span>Hasil Pelacakan Token</span>
              </div>
              <div className="text-sm font-semibold text-slate-900">
                {state.customers.find((c) => c.customer_id === exactTokenMatch.customer_id)
                  ?.store_name || '—'}
              </div>
              <div className="text-xs font-mono text-slate-600">
                Trip #{exactTokenMatch.trip_id} · Stop #{exactTokenMatch.stop_order} ·{' '}
                {exactTokenMatch.tracking_token}
              </div>
            </div>
            {renderTrackerStepper(exactTokenMatch.status)}
          </div>
        )}
      </div>

      {/* Deliveries Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-blue-800 text-white border-b border-blue-900">
              <tr>
                <th className="py-3 px-4 font-medium">Trip / Stop</th>
                <th className="py-3 px-4 font-medium">Customer Tujuan</th>
                <th className="py-3 px-4 font-medium">Tracking Token</th>
                <th className="py-3 px-4 font-medium">Armada & Driver</th>
                <th className="py-3 px-4 font-medium">Lokasi & Waktu POD</th>
                <th className="py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleDeliveries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Tidak ada data pengiriman yang cocok.
                  </td>
                </tr>
              ) : (
                visibleDeliveries.map((d) => {
                  const cust = state.customers.find((c) => c.customer_id === d.customer_id);
                  const trip = state.trips.find((t) => t.trip_id === d.trip_id);
                  const vehicle = trip
                    ? state.vehicles.find((v) => v.vehicle_id === trip.vehicle_id)
                    : null;
                  const driver = trip
                    ? state.users.find((u) => u.user_id === trip.driver_id)
                    : null;

                  return (
                    <tr key={d.delivery_id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">Trip #{d.trip_id}</span>
                        <div className="text-slate-500">Stop #{d.stop_order}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {cust?.store_name || '—'}
                        </div>
                        <div className="text-slate-500 truncate max-w-[220px]">
                          {cust?.address || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setTokenQuery(d.tracking_token)}
                            className="font-mono text-slate-700 hover:text-blue-700 underline-offset-2 hover:underline"
                          >
                            {d.tracking_token}
                          </button>
                          <button
                            type="button"
                            onClick={() => copyToken(d.delivery_id, d.tracking_token)}
                            title="Salin token"
                            className="p-1 rounded border border-slate-200 text-slate-500 hover:text-slate-900"
                          >
                            {copiedId === d.delivery_id ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-slate-900">
                          {vehicle?.license_plate || '—'}
                        </div>
                        <div className="text-slate-500">{driver?.full_name || '—'}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">
                        {d.pod_location ? (
                          <div>
                            <div className="inline-flex items-center gap-1 text-emerald-700">
                              <MapPin className="w-3 h-3" />
                              <span>{formatCoord(d.pod_location)}</span>
                            </div>
                            <div className="text-slate-500">
                              {formatDateTime(d.delivered_at)}
                            </div>
                          </div>
                        ) : (
                          <span>—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag
                          label={DELIVERY_STATUS_META[d.status].label}
                          colorClass={DELIVERY_STATUS_META[d.status].colorClass}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
