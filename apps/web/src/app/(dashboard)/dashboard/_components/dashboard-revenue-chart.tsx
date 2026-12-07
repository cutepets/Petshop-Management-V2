'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export type DashboardRevenueChartPoint = {
  label: string;
  revenue: number;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatCompactCurrency(value: number) {
  return new Intl.NumberFormat('vi-VN', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function OverviewTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value?: number }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="border-border bg-background-secondary rounded-xl border px-3 py-2 shadow-lg">
      <p className="text-foreground-muted text-xs font-semibold">{label}</p>
      <p className="text-foreground-base mt-0.5 text-sm font-bold tabular-nums">
        {formatCurrency(Number(payload[0]?.value ?? 0))}
      </p>
    </div>
  );
}

export function DashboardRevenueChart({ data }: { data: DashboardRevenueChartPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fill: 'var(--color-foreground-muted)', fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: 'var(--color-foreground-muted)', fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(value) => formatCompactCurrency(Number(value))}
        />
        <Tooltip
          content={<OverviewTooltip />}
          cursor={{ fill: 'color-mix(in srgb, var(--color-primary-500) 8%, transparent)' }}
        />
        <Bar
          dataKey="revenue"
          fill="var(--color-primary-500)"
          radius={[8, 8, 2, 2]}
          maxBarSize={44}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
