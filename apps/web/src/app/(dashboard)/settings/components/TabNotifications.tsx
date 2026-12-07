'use client';

import React, { useState } from 'react';
import { Bell } from 'lucide-react';
import * as Switch from '@radix-ui/react-switch';
import { cn } from '@/lib/utils';
import { FormSection } from '@/components/ui/form-layout';
import { StickyActionBar } from '@/components/ui/sticky-action-bar';
import { customToast as toast } from '@/components/ui/toast-with-copy';

type NotificationSetting = {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
};

const INITIAL_SETTINGS: NotificationSetting[] = [
  {
    id: 'low_stock',
    title: 'Cảnh báo tồn kho thấp',
    description: 'Thông báo khi sản phẩm sắp hết hàng cần nhập thêm.',
    enabled: true,
  },
  {
    id: 'new_order',
    title: 'Đơn hàng mới',
    description: 'Thông báo mỗi khi có đơn hoàn tất tại quầy hoặc online.',
    enabled: true,
  },
  {
    id: 'shift_report',
    title: 'Báo cáo chốt ca',
    description: 'Tổng hợp doanh thu khi nhân viên kết thúc ca làm việc.',
    enabled: true,
  },
  {
    id: 'vaccine_reminder',
    title: 'Nhắc tiêm chủng đến hạn',
    description: 'Gợi ý liên hệ khách có thú cưng đến lịch tiêm định kỳ.',
    enabled: false,
  },
  {
    id: 'debt_alert',
    title: 'Cảnh báo công nợ',
    description: 'Khách hàng có đơn chưa thanh toán quá 7 ngày.',
    enabled: true,
  },
];

export function TabNotifications() {
  const [settings, setSettings] = useState<NotificationSetting[]>(INITIAL_SETTINGS);
  const [saved, setSaved] = useState(false);

  const toggleSetting = (id: string, value: boolean) => {
    setSettings((prev) => prev.map((s) => (s.id === id ? { ...s, enabled: value } : s)));
    setSaved(false);
  };

  const handleSave = () => {
    setSaved(true);
    toast.success('Đã lưu cài đặt thông báo');
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <FormSection
        title="Tùy chỉnh thông báo hệ thống"
        description="Bật hoặc tắt các nhóm cảnh báo vận hành hiển thị trên ứng dụng."
        icon={<Bell size={15} />}
        noPadding
      >
        <div className="divide-border divide-y">
          {settings.map((setting) => (
            <div
              key={setting.id}
              className="hover:bg-background-base/70 flex items-center justify-between gap-4 px-4 py-3.5 transition-colors"
            >
              <div className="min-w-0">
                <h3 className="text-foreground-base text-[13.5px] font-semibold">
                  {setting.title}
                </h3>
                <p className="text-foreground-muted mt-0.5 text-xs">{setting.description}</p>
              </div>
              <Switch.Root
                checked={setting.enabled}
                onCheckedChange={(val) => toggleSetting(setting.id, val)}
                aria-label={setting.title}
                className={cn(
                  'focus-visible:ring-primary-500/40 relative h-6 w-11 shrink-0 cursor-pointer rounded-full outline-none transition-colors focus-visible:ring-2',
                  setting.enabled ? 'bg-primary-600' : 'bg-input-border',
                )}
              >
                <Switch.Thumb
                  className={cn(
                    'shadow-xs block h-5 w-5 rounded-full bg-white transition-transform',
                    setting.enabled ? 'translate-x-[22px]' : 'translate-x-[2px]',
                  )}
                />
              </Switch.Root>
            </div>
          ))}
        </div>
      </FormSection>

      <StickyActionBar
        statusText="Bật/tắt áp dụng ngay cho phiên làm việc hiện tại"
        isSaved={saved}
        onSave={handleSave}
        saveLabel="Lưu tùy chỉnh"
      />
    </div>
  );
}
