'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart as RechartsLineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export type ReportsRevenueChartPoint = {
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

function ReportsTooltip({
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
      <div className="text-foreground-muted text-xs font-semibold uppercase tracking-wide">
        {label}
      </div>
      <div className="text-foreground-base mt-0.5 text-sm font-bold tabular-nums">
        {formatCurrency(Number(payload[0]?.value ?? 0))}
      </div>
    </div>
  );
}

export function ReportsRevenueChart({
  data,
  variant = 'bar',
}: {
  data: ReportsRevenueChartPoint[];
  variant?: 'bar' | 'line';
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      {variant === 'bar' ? (
        <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--color-foreground-muted)', fontSize: 12 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--color-foreground-muted)', fontSize: 12 }}
            tickFormatter={(value) => formatCompactCurrency(Number(value))}
          />
          <Tooltip
            content={<ReportsTooltip />}
            cursor={{ fill: 'color-mix(in srgb, var(--color-primary-500) 8%, transparent)' }}
          />
          <Bar
            dataKey="revenue"
            fill="var(--color-primary-500)"
            radius={[8, 8, 2, 2]}
            maxBarSize={44}
          />
        </BarChart>
      ) : (
        <RechartsLineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--color-foreground-muted)', fontSize: 12 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--color-foreground-muted)', fontSize: 12 }}
            tickFormatter={(value) => formatCompactCurrency(Number(value))}
          />
          <Tooltip content={<ReportsTooltip />} />
          <Line
            type="monotone"
            dataKey="revenue"
            stroke="var(--color-primary-500)"
            strokeWidth={2.5}
            dot={false}
          />
        </RechartsLineChart>
      )}
    </ResponsiveContainer>
  );
}
