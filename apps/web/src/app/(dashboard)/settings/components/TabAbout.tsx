'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Calendar, CheckCircle2, Code2, Info, Package, Sparkles } from 'lucide-react';
import { settingsApi } from '@/lib/api/settings.api';
import { FormGrid, FormSection } from '@/components/ui/form-layout';
import {
  formatAboutDate,
  getCurrentAboutVersion,
  getRecentChangelog,
  type ChangeLogEntry,
} from './tab-about.utils';

const TECH_STACK = [
  'Next.js 15 (App Router)',
  'NestJS (API)',
  'PostgreSQL + Prisma',
  'Redis + BullMQ',
  'TanStack Query',
  'Zustand',
];

const MODULES = [
  { name: 'Khách hàng & CRM', color: 'text-sky-600 dark:text-sky-400' },
  { name: 'Hồ sơ thú cưng', color: 'text-lime-600 dark:text-lime-400' },
  { name: 'POS bán hàng', color: 'text-emerald-600 dark:text-emerald-400' },
  { name: 'Đơn hàng & đổi trả', color: 'text-orange-600 dark:text-orange-400' },
  { name: 'Kho & nhà cung cấp', color: 'text-blue-600 dark:text-blue-400' },
  { name: 'Spa / Grooming', color: 'text-pink-600 dark:text-pink-400' },
  { name: 'Pet Hotel', color: 'text-amber-600 dark:text-amber-400' },
  { name: 'Nhân sự & Chấm công', color: 'text-violet-600 dark:text-violet-400' },
  { name: 'Báo cáo & Tài chính', color: 'text-cyan-600 dark:text-cyan-400' },
  { name: 'Cài đặt & tích hợp', color: 'text-slate-600 dark:text-slate-400' },
];

const CHANGELOG: ChangeLogEntry[] = [
  {
    version: '2.5.3+6f56572',
    date: '2026-05-02',
    changes: [
      'Đóng gói bản rollout dựa trên commit 6f56572.',
      'Cập nhật metadata release để API trả về đúng version và build gắn với commit deploy.',
    ],
  },
  {
    version: '2.5.2+191488b',
    date: '2026-05-02',
    changes: [
      'Đóng gói bản rollout dựa trên commit 191488b.',
      'Cập nhật metadata release để API trả về đúng version và build gắn với commit deploy.',
    ],
  },
  {
    version: '2.5.1',
    date: '2026-05-01',
    changes: [
      'Map lại hệ thống, CODEMAPS và giới thiệu trong Settings.',
      'Cập nhật tài liệu vận hành Docker Compose production và luồng deploy VPS.',
      'Chuẩn bị đóng gói Docker production cho API/Web và deploy qua VPS script.',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-04-25',
    changes: [
      'Thêm Hotel module, backup/restore theo module và inventory đa chi nhánh.',
      'Chuẩn hóa deploy.sh, Dockerfile production và build context trên VPS.',
      'Bổ sung migration order return window và loại bỏ hotel daycare combo.',
    ],
  },
];

export function TabAbout() {
  const { data: aboutData } = useQuery({
    queryKey: ['settings', 'about'],
    queryFn: () => settingsApi.getAbout(),
    staleTime: Infinity,
  });

  const displayVersion = getCurrentAboutVersion(CHANGELOG, aboutData?.version);
  const buildDate = formatAboutDate(aboutData?.buildDate ?? CHANGELOG[0]?.date);
  const buildLabel = aboutData?.buildNumber ? `Build #${aboutData.buildNumber}` : null;
  const gitLabel = aboutData?.gitSha ? `Git ${aboutData.gitSha}` : null;
  const recentChangelog = getRecentChangelog(CHANGELOG, aboutData?.version);

  return (
    <div className="flex flex-col gap-3.5">
      <FormSection
        title="Thông tin phiên bản hệ thống"
        description="Chi tiết bản dựng, danh mục phân hệ và công nghệ nền tảng."
        icon={<Info size={15} />}
        actions={
          <span className="badge-primary">
            <Sparkles size={13} />V{displayVersion}
          </span>
        }
      >
        <FormGrid cols={4}>
          <InfoCard icon={<Package size={16} />} label="Phiên bản" value={`V${displayVersion}`} />
          <InfoCard icon={<Calendar size={16} />} label="Cập nhật" value={buildDate} />
          {buildLabel ? (
            <InfoCard icon={<Code2 size={16} />} label="Mã build" value={buildLabel} />
          ) : null}
          {gitLabel ? (
            <InfoCard icon={<Code2 size={16} />} label="Commit" value={gitLabel} />
          ) : null}
        </FormGrid>
      </FormSection>

      <FormGrid cols={2}>
        <FormSection title="Các phân hệ nghiệp vụ" icon={<Package size={15} />}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MODULES.map((mod) => (
              <div
                key={mod.name}
                className="border-border bg-background-base flex items-center gap-2 rounded-lg border px-3 py-2"
              >
                <CheckCircle2 size={14} className={mod.color} />
                <span className="text-foreground-base text-[13px] font-medium">{mod.name}</span>
              </div>
            ))}
          </div>
        </FormSection>

        <FormSection title="Kiến trúc công nghệ" icon={<Code2 size={15} />}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {TECH_STACK.map((tech) => (
              <div
                key={tech}
                className="border-border bg-background-base flex items-center gap-2 rounded-lg border px-3 py-2"
              >
                <ArrowRight size={13} className="text-primary-600 dark:text-primary-400 shrink-0" />
                <span className="text-foreground-base text-[13px] font-medium">{tech}</span>
              </div>
            ))}
          </div>
        </FormSection>
      </FormGrid>

      <FormSection title="Lịch sử cập nhật" icon={<Calendar size={15} />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {recentChangelog.map((entry, idx) => (
            <div
              key={entry.version}
              className="border-border bg-background-base rounded-xl border p-3.5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={idx === 0 ? 'badge-primary font-bold' : 'badge-gray font-semibold'}
                  >
                    V{entry.version}
                  </span>
                  {idx === 0 ? (
                    <span className="text-primary-600 dark:text-primary-400 text-xs font-semibold">
                      Mới nhất
                    </span>
                  ) : null}
                </div>
                <span className="text-foreground-muted text-xs">{formatAboutDate(entry.date)}</span>
              </div>
              <ul className="space-y-1">
                {entry.changes.map((change) => (
                  <li
                    key={change}
                    className="text-foreground-secondary flex items-start gap-2 text-[12.5px] leading-snug"
                  >
                    <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-500" />
                    <span>{change}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </FormSection>
    </div>
  );
}

function InfoCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="border-border bg-background-base flex items-center gap-3 rounded-lg border px-3.5 py-2.5">
      <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-foreground-muted text-[11px] font-medium">{label}</div>
        <div className="text-foreground-base truncate text-[13.5px] font-bold">{value}</div>
      </div>
    </div>
  );
}
