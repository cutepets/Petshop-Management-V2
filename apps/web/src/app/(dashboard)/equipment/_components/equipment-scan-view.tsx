'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Camera, Keyboard, ScanLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { equipmentApi } from '@/lib/equipment';
import { useEquipmentAccess } from './use-equipment-access';
import {
  FormField,
  FormSection,
  FormWorkspace,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';

export function EquipmentScanView() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const [code, setCode] = useState('');
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraSupported, setCameraSupported] = useState(false);
  const { isLoading: isAuthLoading, canRead, canCreate, canAccessScan } = useEquipmentAccess();

  const scanMutation = useMutation({
    mutationFn: async (scanCode: string) => equipmentApi.resolveScan(scanCode.trim().toUpperCase()),
    onSuccess: (result) => {
      if (result.found && result.equipment) {
        if (!canRead) {
          toast.error('Bạn không có quyền xem chi tiết thiết bị đã tồn tại');
          return;
        }
        toast.success(`Mở thiết bị ${result.equipment.code}`);
        router.push(`/equipment/${result.equipment.code}`);
        return;
      }

      if (result.draft?.code) {
        if (!canCreate) {
          toast.error('Bạn không có quyền tạo thiết bị mới');
          return;
        }
        toast.success(`Mã ${result.draft.code} chưa có, chuyển về form tạo mới`);
        router.push(`/equipment?draft=${result.draft.code}`);
      }
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể xử lý mã thiết bị');
    },
  });

  useEffect(() => {
    setCameraSupported(
      typeof navigator !== 'undefined' &&
        'mediaDevices' in navigator &&
        'BarcodeDetector' in window,
    );
  }, []);

  useEffect(() => {
    if (isAuthLoading) return;
    if (canAccessScan) return;
    router.replace('/dashboard');
  }, [canAccessScan, isAuthLoading, router]);

  const stopCamera = () => {
    if (frameRef.current) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!cameraEnabled || !cameraSupported) return;

    let cancelled = false;

    const startCamera = async () => {
      try {
        const detector = new (window as any).BarcodeDetector({
          formats: ['qr_code'],
        });
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
          },
          audio: false,
        });
        if (cancelled) return;

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const tick = async () => {
          if (!videoRef.current || scanMutation.isPending) {
            frameRef.current = window.requestAnimationFrame(tick);
            return;
          }

          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes?.[0]?.rawValue;
            if (value) {
              setCode(value);
              stopCamera();
              scanMutation.mutate(value);
              return;
            }
          } catch {
            // Ignore a single frame failure and continue scanning.
          }

          frameRef.current = window.requestAnimationFrame(tick);
        };

        frameRef.current = window.requestAnimationFrame(tick);
      } catch (error: any) {
        setCameraEnabled(false);
        toast.error(error?.message || 'Không thể mở camera');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [cameraEnabled, cameraSupported, scanMutation]);

  if (isAuthLoading) {
    return (
      <FormWorkspace>
        <FormSection>
          <p className="text-foreground-muted text-sm">Đang kiểm tra quyền truy cập...</p>
        </FormSection>
      </FormWorkspace>
    );
  }

  if (!canAccessScan) {
    return (
      <FormWorkspace>
        <FormSection>
          <p className="text-foreground-muted text-sm">Đang chuyển hướng...</p>
        </FormSection>
      </FormWorkspace>
    );
  }

  return (
    <FormWorkspace>
      <div className="border-border bg-background-secondary shadow-xs flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-foreground-base text-lg font-bold">Quét thiết bị</h1>
          <p className="text-foreground-muted mt-0.5 text-xs">
            Ưu tiên camera trên mobile. Nếu trình duyệt không hỗ trợ, nhập tay mã thiết bị.
          </p>
        </div>
        <Link href="/equipment" className={uiButtonSecondaryClass}>
          <ArrowLeft size={15} />
          Về danh sách
        </Link>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.25fr)_400px]">
        <FormSection
          title="Camera QR"
          description="Mở camera sau của thiết bị để quét mã dạng TB0001."
          icon={<Camera size={15} />}
          actions={
            <button
              type="button"
              onClick={() => {
                if (cameraEnabled) {
                  stopCamera();
                  setCameraEnabled(false);
                } else {
                  setCameraEnabled(true);
                }
              }}
              disabled={!cameraSupported}
              className={uiButtonPrimaryClass}
            >
              <Camera size={15} />
              {cameraEnabled ? 'Tắt camera' : 'Bật camera'}
            </button>
          }
        >
          <div className="border-border overflow-hidden rounded-xl border bg-slate-950">
            <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
          </div>

          {!cameraSupported ? (
            <p className="mt-3 text-xs font-medium text-amber-700 dark:text-amber-300">
              Trình duyệt hiện tại chưa hỗ trợ BarcodeDetector. Vui lòng dùng nhập tay hoặc mở trên
              Chrome mobile mới.
            </p>
          ) : null}
        </FormSection>

        <FormSection
          title="Nhập tay / máy quét USB"
          description="Hỗ trợ scanner kiểu keyboard wedge."
          icon={<Keyboard size={15} />}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!code.trim()) {
                toast.error('Nhập mã thiết bị trước khi quét');
                return;
              }
              scanMutation.mutate(code);
            }}
            className="space-y-4"
          >
            <FormField label="Mã thiết bị">
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="TB0001"
                autoFocus
                className={`${uiInputClass} h-11 font-mono text-base font-semibold tracking-[0.18em]`}
              />
            </FormField>

            <button
              type="submit"
              disabled={scanMutation.isPending}
              className={`${uiButtonPrimaryClass} w-full`}
            >
              <ScanLine size={16} />
              {scanMutation.isPending ? 'Đang xử lý...' : 'Resolve mã thiết bị'}
            </button>
          </form>

          <div className="border-border bg-background-tertiary/60 text-foreground-secondary mt-4 rounded-lg border p-3 text-xs">
            Nếu mã đã tồn tại, hệ thống mở chi tiết thiết bị. Nếu mã chưa có, hệ thống chuyển về
            form tạo mới với mã đã điền sẵn.
          </div>
        </FormSection>
      </div>
    </FormWorkspace>
  );
}
