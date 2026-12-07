'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import Cropper from 'react-easy-crop';
import { getCroppedImg } from '@/lib/utils/cropImage';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';

interface AvatarCropperModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageSrc: string;
  onCropCompleteAction: (croppedImageBase64: string) => void;
}

export const AvatarCropperModal: React.FC<AvatarCropperModalProps> = ({
  isOpen,
  onClose,
  imageSrc,
  onCropCompleteAction,
}) => {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [circleScale, setCircleScale] = useState(1);
  const [circlePos, setCirclePos] = useState({ x: 0, y: 0 });
  const [isDraggingCircle, setIsDraggingCircle] = useState(false);
  const dragStartRef = useRef({ elementX: 0, elementY: 0, mouseX: 0, mouseY: 0 });
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    setIsDraggingCircle(true);
    dragStartRef.current = {
      elementX: circlePos.x,
      elementY: circlePos.y,
      mouseX: e.clientX,
      mouseY: e.clientY,
    };
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isDraggingCircle) return;
      const dx = e.clientX - dragStartRef.current.mouseX;
      const dy = e.clientY - dragStartRef.current.mouseY;
      setCirclePos({
        x: dragStartRef.current.elementX + dx,
        y: dragStartRef.current.elementY + dy,
      });
    };

    const handlePointerUp = () => setIsDraggingCircle(false);

    if (isDraggingCircle) {
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
    }
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isDraggingCircle]);

  const onCropComplete = useCallback((_croppedArea: any, croppedAreaPixels: any) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const handleConfirm = async () => {
    try {
      setIsProcessing(true);
      const croppedImage = await getCroppedImg(imageSrc, croppedAreaPixels, 0);
      onCropCompleteAction(croppedImage as string);
      onClose();
    } catch (e) {
      console.error(e);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Căn chỉnh ảnh đại diện"
      description="Kéo vòng tròn để chọn vị trí · Kéo ảnh để căn khung"
      maxWidth="sm"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isProcessing}
            className={uiButtonPrimaryClass}
          >
            {isProcessing ? 'Đang xử lý...' : 'Xác nhận'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="border-border relative h-[340px] w-full overflow-hidden rounded-xl border bg-slate-950">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={2 / 3}
            onCropChange={setCrop}
            onCropComplete={onCropComplete}
            onZoomChange={setZoom}
            classes={{ containerClassName: 'react-easy-crop-container' }}
          />
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
            <div
              onPointerDown={handlePointerDown}
              style={{
                width: `${100 * circleScale}%`,
                paddingBottom: `${100 * circleScale}%`,
                transform: `translate(${circlePos.x}px, ${circlePos.y}px)`,
                cursor: isDraggingCircle ? 'grabbing' : 'grab',
              }}
              className="pointer-events-auto rounded-full border-2 border-dashed border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-foreground-muted w-16 shrink-0 text-xs font-medium">
              Thu phóng
            </span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="bg-background-tertiary accent-primary-500 h-1.5 w-full cursor-pointer appearance-none rounded-lg"
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="text-foreground-muted w-16 shrink-0 text-xs font-medium">
              Vòng tròn
            </span>
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={circleScale}
              onChange={(e) => setCircleScale(Number(e.target.value))}
              className="bg-background-tertiary accent-primary-500 h-1.5 w-full cursor-pointer appearance-none rounded-lg"
            />
          </div>
        </div>

        <style
          dangerouslySetInnerHTML={{
            __html: `
        .react-easy-crop-container .reactEasyCrop_CropArea {
          border: 2px solid var(--color-primary-500) !important;
          border-radius: 8px !important;
          box-shadow: 0 0 0 9999em rgba(0,0,0,0.45) !important;
        }
      `,
          }}
        />
      </div>
    </AppDialog>
  );
};
