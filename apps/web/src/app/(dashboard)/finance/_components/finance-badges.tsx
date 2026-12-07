export function TransactionBadge({ type }: { type: string }) {
  const className =
    type === 'INCOME'
      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
      : 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-400';

  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-semibold ${className}`}
    >
      {type === 'INCOME' ? 'Thu' : 'Chi'}
    </span>
  );
}

export function SourceBadge({ source }: { source: string }) {
  const palette: Record<string, string> = {
    MANUAL: 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400',
    ORDER_PAYMENT: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    STOCK_RECEIPT: 'border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-400',
  };

  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-semibold ${
        palette[source] ?? 'border-border bg-background-tertiary text-foreground-muted'
      }`}
    >
      {source}
    </span>
  );
}
