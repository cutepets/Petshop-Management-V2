'use client';

import React from 'react';
import Image from 'next/image';
import { Download } from 'lucide-react';
import { EmployeeDocument, DOCUMENT_TYPE_LABELS } from '@/lib/api/staff.api';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonSecondaryClass } from '@/components/ui/form-layout';

interface DocumentPreviewModalProps {
  document: EmployeeDocument;
  onClose: () => void;
}

export function DocumentPreviewModal({ document, onClose }: DocumentPreviewModalProps) {
  const isImage = document.mimeType.startsWith('image/');
  const isPDF = document.mimeType === 'application/pdf';

  return (
    <AppDialog
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={DOCUMENT_TYPE_LABELS[document.type]}
      description={document.fileName}
      maxWidth="3xl"
      contentClassName="max-w-5xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="text-foreground-muted flex flex-wrap gap-3 text-xs">
            <span>
              <strong className="text-foreground-base">Kích thước:</strong>{' '}
              {(document.fileSize / 1024).toFixed(1)} KB
            </span>
            <span>
              <strong className="text-foreground-base">Loại:</strong> {document.mimeType}
            </span>
            <span>
              <strong className="text-foreground-base">Tải lên:</strong>{' '}
              {new Date(document.uploadedAt).toLocaleString('vi-VN')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={document.fileUrl}
              download={document.fileName}
              className={uiButtonSecondaryClass}
            >
              <Download size={14} />
              Tải xuống
            </a>
            <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
              Đóng
            </button>
          </div>
        </div>
      }
    >
      {isImage ? (
        <div className="relative h-[65vh] w-full">
          <Image
            src={document.fileUrl}
            alt={document.fileName}
            fill
            sizes="(max-width: 1024px) 100vw, 1024px"
            className="rounded-lg object-contain"
          />
        </div>
      ) : isPDF ? (
        <iframe
          src={document.fileUrl}
          className="border-border h-[68vh] w-full rounded-lg border"
          title={document.fileName}
        />
      ) : (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <p className="text-foreground-base mb-1 text-base font-semibold">Không thể xem trước</p>
          <p className="text-foreground-muted text-[13px]">Vui lòng tải xuống để xem tài liệu</p>
        </div>
      )}
    </AppDialog>
  );
}
