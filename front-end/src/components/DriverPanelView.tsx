import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileImage,
  MapPin,
  Navigation,
  Play,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Customer, Delivery, LatLng } from '../../../shared/types/resa';
import { useResa } from '../context/ResaContext';
import { mediaUrl } from '../utils/api';
import {
  DELIVERY_STATUS_META,
  TRIP_STATUS_META,
  formatCoord,
  formatDateTime,
} from '../utils/formatters';
import { haversineKm, pointInPolygon } from '../utils/geo';
import { LeafletMap } from './LeafletMap';
import { StatusTag } from './StatusTag';

function stampPodWatermark(
  source: HTMLVideoElement | HTMLImageElement,
  sourceWidth: number,
  sourceHeight: number,
  meta: { storeName: string; driverName: string; location: LatLng | null; insideGeofence: boolean }
): string {
  const maxWidth = 1080;
  const scale = sourceWidth > maxWidth ? maxWidth / sourceWidth : 1;
  const width = Math.max(320, Math.round(sourceWidth * scale));
  const height = Math.max(240, Math.round(sourceHeight * scale));
  const barHeight = Math.max(58, Math.round(height * 0.11));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar kanvas.');
  }

  ctx.drawImage(source, 0, 0, width, height);

  // Semi-transparent dark watermark bar at bottom
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fillRect(0, height - barHeight, width, barHeight);

  const nowText = formatDateTime(new Date().toISOString());
  const coordText = meta.location
    ? `${meta.location.lat.toFixed(5)}, ${meta.location.lng.toFixed(5)}`
    : 'GPS tidak tersedia';
  const geoStatus = meta.insideGeofence ? 'DALAM GEOFENCE TOKO' : 'LUAR GEOFENCE TOKO';

  const titleSize = Math.max(12, Math.round(width * 0.017));
  const subSize = Math.max(11, Math.round(width * 0.0145));

  ctx.fillStyle = '#fbbf24';
  ctx.font = `700 ${titleSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    `RESA BUKTI SERAH TANGAN · ${meta.storeName.toUpperCase()}`,
    16,
    height - barHeight + Math.round(barHeight * 0.42)
  );

  ctx.fillStyle = '#e2e8f0';
  ctx.font = `500 ${subSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    `${nowText} · ${meta.driverName} · GPS ${coordText} · ${geoStatus}`,
    16,
    height - barHeight + Math.round(barHeight * 0.78)
  );

  return canvas.toDataURL('image/jpeg', 0.82);
}

export function DriverPanelView() {
  const {
    state,
    currentUser,
    updateTripStatus,
    updateDeliveryStatus,
    pushToast,
  } = useResa();

  const drivers = state?.users.filter((u) => u.role === 'DRIVER') || [];
  const [selectedDriverId, setSelectedDriverId] = useState<number>(() => {
    if (currentUser?.role === 'DRIVER') return currentUser.user_id;
    return drivers[0]?.user_id || 2;
  });
  const [busyId, setBusyId] = useState<number | null>(null);

  // POD Handover Camera Modal state (0 manual text inputs for driver!)
  const [podModalDeliveryId, setPodModalDeliveryId] = useState<number | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Kamera langsung tidak didukung pada browser/koneksi ini. Gunakan tombol Ambil / Pilih Foto di bawah.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        'Kamera tidak ditemukan atau izin kamera ditolak. Anda dapat memakai tombol Ambil / Pilih Foto dari perangkat.'
      );
    }
  }, [stopCamera]);

  useEffect(() => {
    if (podModalDeliveryId !== null && !capturedPhoto) {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [podModalDeliveryId, capturedPhoto, startCamera, stopCamera]);

  if (!state) return null;

  const activeDriverId =
    currentUser?.role === 'DRIVER' ? currentUser.user_id : selectedDriverId;
  const activeDriver = state.users.find((u) => u.user_id === activeDriverId);

  const driverTrips = useMemo(() => {
    return state.trips.filter((t) => t.driver_id === activeDriverId);
  }, [state.trips, activeDriverId]);

  const primaryTrip =
    driverTrips.find((t) => t.status === 'ON_GOING') ||
    driverTrips.find((t) => t.status === 'PLANNED') ||
    driverTrips[0] ||
    null;

  const tripVehicle = primaryTrip
    ? state.vehicles.find((v) => v.vehicle_id === primaryTrip.vehicle_id)
    : null;
  const tripDepot = primaryTrip
    ? state.depots.find((d) => d.depot_id === primaryTrip.depot_id)
    : null;

  const latestVehicleLog = tripVehicle
    ? [...state.gps_logs].reverse().find((g) => g.vehicle_id === tripVehicle.vehicle_id)
    : null;

  const primaryDeliveries = primaryTrip
    ? state.deliveries
        .filter((d) => d.trip_id === primaryTrip.trip_id)
        .sort((a, b) => a.stop_order - b.stop_order)
    : [];

  const podModalDelivery =
    podModalDeliveryId !== null
      ? primaryDeliveries.find((d) => d.delivery_id === podModalDeliveryId) || null
      : null;

  const podModalCustomer: Customer | null = podModalDelivery
    ? state.customers.find((c) => c.customer_id === podModalDelivery.customer_id) || null
    : null;

  const currentPodLocation: LatLng | null =
    latestVehicleLog?.location || podModalCustomer?.location || null;

  const currentPodInsideGeofence =
    Boolean(currentPodLocation && podModalCustomer && podModalCustomer.geofence.length >= 3) &&
    pointInPolygon(currentPodLocation!, podModalCustomer!.geofence);

  const currentPodDistanceM =
    currentPodLocation && podModalCustomer
      ? Math.round(haversineKm(currentPodLocation, podModalCustomer.location) * 1000)
      : null;

  const openPodModal = (delivery: Delivery) => {
    setCapturedPhoto(null);
    setCameraError(null);
    setPodModalDeliveryId(delivery.delivery_id);
  };

  const closePodModal = () => {
    stopCamera();
    setCapturedPhoto(null);
    setCameraError(null);
    setPodModalDeliveryId(null);
  };

  const handleCaptureFromCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight || !podModalCustomer) {
      pushToast({
        title: 'Kamera Belum Siap',
        message: 'Tunggu tampilan kamera muncul atau gunakan unggah foto dari perangkat.',
        tone: 'warning',
      });
      return;
    }
    try {
      const dataUrl = stampPodWatermark(video, video.videoWidth, video.videoHeight, {
        storeName: podModalCustomer.store_name,
        driverName: activeDriver?.full_name || 'Pengemudi',
        location: currentPodLocation,
        insideGeofence: currentPodInsideGeofence,
      });
      setCapturedPhoto(dataUrl);
      stopCamera();
    } catch (err) {
      pushToast({
        title: 'Gagal Memotret',
        message: (err as Error).message,
        tone: 'danger',
      });
    }
  };

  const handleSelectFallbackFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !podModalCustomer) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const dataUrl = stampPodWatermark(img, img.naturalWidth, img.naturalHeight, {
            storeName: podModalCustomer.store_name,
            driverName: activeDriver?.full_name || 'Pengemudi',
            location: currentPodLocation,
            insideGeofence: currentPodInsideGeofence,
          });
          setCapturedPhoto(dataUrl);
          stopCamera();
        } catch (err) {
          pushToast({
            title: 'Gagal Memproses Foto',
            message: (err as Error).message,
            tone: 'danger',
          });
        }
      };
      img.onerror = () => {
        pushToast({
          title: 'File Tidak Valid',
          message: 'Pilih file gambar surat serah tangan (JPG, PNG, atau WebP).',
          tone: 'danger',
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitPod = async () => {
    if (!podModalDelivery || !capturedPhoto) return;
    setBusyId(podModalDelivery.delivery_id);
    try {
      await updateDeliveryStatus(
        podModalDelivery.delivery_id,
        'DELIVERED',
        currentPodLocation,
        capturedPhoto
      );
      closePodModal();
    } catch (err) {
      pushToast({ title: 'Gagal Menyimpan POD', message: (err as Error).message, tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const handleStartTrip = async (tripId: number) => {
    setBusyId(tripId);
    try {
      await updateTripStatus(tripId, 'ON_GOING');
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteTrip = async (tripId: number) => {
    setBusyId(tripId);
    try {
      await updateTripStatus(tripId, 'COMPLETED');
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateStop = async (
    delivery: Delivery,
    nextStatus: 'ON_THE_WAY' | 'FAILED'
  ) => {
    setBusyId(delivery.delivery_id);
    try {
      await updateDeliveryStatus(delivery.delivery_id, nextStatus, null);
    } catch (err) {
      pushToast({ title: 'Gagal', message: (err as Error).message, tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Driver Header Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Panel Tugas Pengemudi — {activeDriver?.full_name || '—'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Lihat rute trip aktif, perbarui status perjalanan, dan ambil foto Bukti Serah Tangan
            (koordinat &amp; waktu tercatat otomatis).
          </p>
        </div>

        {currentUser?.role !== 'DRIVER' && (
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-600">Pratinjau Driver:</label>
            <select
              value={activeDriverId}
              onChange={(e) => setSelectedDriverId(Number(e.target.value))}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            >
              {drivers.map((d) => (
                <option key={d.user_id} value={d.user_id}>
                  {d.full_name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!primaryTrip ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
          Belum ada trip yang ditugaskan untuk driver ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Route Map */}
          <div className="xl:col-span-7 space-y-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-slate-900">
                    Trip #{primaryTrip.trip_id}
                  </span>
                  <StatusTag
                    label={TRIP_STATUS_META[primaryTrip.status].label}
                    colorClass={TRIP_STATUS_META[primaryTrip.status].colorClass}
                  />
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  Armada: <strong className="font-mono">{tripVehicle?.license_plate}</strong> ·
                  Asal: {tripDepot?.depot_name}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {primaryTrip.status === 'PLANNED' && (
                  <button
                    type="button"
                    disabled={busyId === primaryTrip.trip_id}
                    onClick={() => handleStartTrip(primaryTrip.trip_id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Mulai Trip</span>
                  </button>
                )}
                {primaryTrip.status === 'ON_GOING' && (
                  <button
                    type="button"
                    disabled={busyId === primaryTrip.trip_id}
                    onClick={() => handleCompleteTrip(primaryTrip.trip_id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Selesaikan Trip</span>
                  </button>
                )}
              </div>
            </div>

            <LeafletMap
              depots={state.depots}
              customers={state.customers}
              serviceAreas={state.service_areas}
              riskZones={state.risk_zones}
              trips={[primaryTrip]}
              vehicles={tripVehicle ? [tripVehicle] : []}
              users={state.users}
              gpsLogs={state.gps_logs}
              alerts={state.alerts}
              selectedTripId={primaryTrip.trip_id}
              focusPoint={
                latestVehicleLog
                  ? { ...latestVehicleLog.location, zoom: 11, key: primaryTrip.trip_id }
                  : tripDepot
                    ? { ...tripDepot.location, zoom: 11, key: primaryTrip.trip_id }
                    : null
              }
              className="h-[460px] w-full"
            />
          </div>

          {/* Right: Stop Checklist & POD Update */}
          <div className="xl:col-span-5 space-y-3">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">
                  Daftar Tujuan Pengiriman ({primaryDeliveries.length} Stop)
                </h3>
                {latestVehicleLog && (
                  <span className="text-[11px] font-mono text-blue-100">
                    GPS: {formatCoord(latestVehicleLog.location)}
                  </span>
                )}
              </div>

              <div className="divide-y divide-slate-200">
                {primaryDeliveries.map((deliv) => {
                  const cust = state.customers.find(
                    (c) => c.customer_id === deliv.customer_id
                  );
                  const canUpdate = primaryTrip.status === 'ON_GOING';
                  const photoSrc = mediaUrl(deliv.pod_photo_url);

                  return (
                    <div key={deliv.delivery_id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-mono text-slate-500">
                            Stop #{deliv.stop_order} · {deliv.tracking_token}
                          </div>
                          <div className="text-sm font-semibold text-slate-900 mt-0.5">
                            {cust?.store_name || '—'}
                          </div>
                          <div className="text-xs text-slate-600">{cust?.address || '—'}</div>
                        </div>
                        <StatusTag
                          label={DELIVERY_STATUS_META[deliv.status].label}
                          colorClass={DELIVERY_STATUS_META[deliv.status].colorClass}
                        />
                      </div>

                      {deliv.pod_location && (
                        <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-2 space-y-1">
                          <div className="font-mono flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              Sampai: {formatCoord(deliv.pod_location)}
                            </span>
                            <span>{formatDateTime(deliv.delivered_at)}</span>
                          </div>
                          {photoSrc && (
                            <div className="flex items-center justify-between pt-1 border-t border-emerald-200/70">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-800">
                                <FileImage className="w-3.5 h-3.5" />
                                Bukti Serah Tangan terunggah
                              </span>
                              <button
                                type="button"
                                onClick={() => setPreviewPhotoUrl(photoSrc)}
                                className="text-[11px] font-semibold text-blue-700 hover:underline"
                              >
                                Lihat Foto
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {canUpdate &&
                        (deliv.status === 'PENDING' || deliv.status === 'ON_THE_WAY') && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {deliv.status === 'PENDING' && (
                              <button
                                type="button"
                                disabled={busyId === deliv.delivery_id}
                                onClick={() => handleUpdateStop(deliv, 'ON_THE_WAY')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded"
                              >
                                <Navigation className="w-3.5 h-3.5" />
                                <span>Sedang Menuju</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === deliv.delivery_id}
                              onClick={() => openPodModal(deliv)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded"
                            >
                              <Camera className="w-3.5 h-3.5" />
                              <span>Foto Serah Tangan &amp; Selesai</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === deliv.delivery_id}
                              onClick={() => handleUpdateStop(deliv, 'FAILED')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Gagal</span>
                            </button>
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POD Capture Modal (Zero typing: auto store name, server time, and GPS) */}
      {podModalDelivery && podModalCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="px-5 py-4 bg-blue-800 text-white border-b border-blue-900 flex items-center justify-between rounded-t-lg">
              <div>
                <h3 className="text-sm font-semibold">
                  Bukti Serah Tangan · Stop #{podModalDelivery.stop_order}
                </h3>
                <p className="text-xs text-blue-200 mt-0.5">
                  {podModalCustomer.store_name} · Tanpa ketik (waktu &amp; koordinat otomatis)
                </p>
              </div>
              <button
                type="button"
                onClick={closePodModal}
                className="text-blue-200 hover:text-white"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Auto-Recorded Layer 1: Bukti Pengiriman Sudah Sampai */}
              <div
                className={`rounded-md border p-3 text-xs flex items-start gap-2.5 ${
                  currentPodInsideGeofence
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                {currentPodInsideGeofence ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    Bukti Pengiriman Sudah Sampai:{' '}
                    {currentPodInsideGeofence
                      ? 'Koordinat berada di dalam geofence toko'
                      : 'Koordinat saat ini di luar geofence toko'}
                  </div>
                  <div className="font-mono text-[11px] opacity-90">
                    GPS: {formatCoord(currentPodLocation)}
                    {currentPodDistanceM !== null ? ` (± ${currentPodDistanceM} m dari toko)` : ''} ·
                    Tanggal &amp; jam dicatat otomatis oleh server
                  </div>
                </div>
              </div>

              {/* Layer 2: Live Camera Capture for Bukti Serah Tangan */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    Bukti Serah Tangan (Foto Surat Bertanda Tangan) *
                  </span>
                  <span className="font-mono text-[11px] text-blue-700">
                    Watermark otomatis terpasang
                  </span>
                </div>

                <div className="relative rounded-lg overflow-hidden border border-slate-300 bg-slate-950 min-h-[280px] flex items-center justify-center">
                  {!capturedPhoto ? (
                    <>
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`w-full max-h-[360px] object-cover ${cameraActive ? 'block' : 'hidden'}`}
                      />
                      {cameraActive && (
                        <div className="pointer-events-none absolute inset-4 border-2 border-dashed border-emerald-400/80 rounded-md flex flex-col justify-between p-2.5">
                          <span className="self-center px-2.5 py-0.5 rounded bg-slate-900/75 text-[11px] font-medium text-emerald-200">
                            Arahkan ke surat serah terima yang sudah ditandatangani &amp; bertanggal
                          </span>
                          <span className="self-center px-2 py-0.5 rounded bg-slate-900/80 font-mono text-[10px] text-amber-300">
                            {podModalCustomer.store_name} · GPS {formatCoord(currentPodLocation)}
                          </span>
                        </div>
                      )}

                      {!cameraActive && (
                        <div className="p-6 text-center space-y-3 max-w-md">
                          <Camera className="w-10 h-10 text-slate-400 mx-auto" />
                          <div className="text-xs text-slate-200">
                            {cameraError || 'Mengaktifkan kamera perangkat...'}
                          </div>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => void startCamera()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Coba Kamera Lagi</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>Ambil / Pilih Foto Surat</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <img
                      src={capturedPhoto}
                      alt="Pratinjau Bukti Serah Tangan"
                      className="w-full max-h-[380px] object-contain"
                    />
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleSelectFallbackFile}
                  className="hidden"
                />

                {/* Capture Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {!capturedPhoto ? (
                    <>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Unggah Foto Perangkat</span>
                      </button>

                      {cameraActive && (
                        <button
                          type="button"
                          onClick={handleCaptureFromCamera}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                        >
                          <Camera className="w-4 h-4" />
                          <span>Jepret Foto Surat</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setCapturedPhoto(null)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Foto Ulang</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === podModalDelivery.delivery_id}
                        onClick={() => void handleSubmitPod()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {busyId === podModalDelivery.delivery_id
                            ? 'Menyimpan Bukti...'
                            : 'Simpan POD & Tandai Terkirim'}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Photo Preview Lightbox for Driver */}
      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhotoUrl(null)}
        >
          <div className="max-w-3xl w-full space-y-2.5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-white">
              <span className="text-sm font-semibold">Bukti Serah Tangan</span>
              <button
                type="button"
                onClick={() => setPreviewPhotoUrl(null)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded bg-white/15 hover:bg-white/25 text-xs"
              >
                <X className="w-4 h-4" /> Tutup
              </button>
            </div>
            <img
              src={previewPhotoUrl}
              alt="Bukti Serah Tangan"
              className="w-full max-h-[82vh] object-contain rounded-lg bg-slate-900 border border-slate-700"
            />
          </div>
        </div>
      )}
    </div>
  );
}
