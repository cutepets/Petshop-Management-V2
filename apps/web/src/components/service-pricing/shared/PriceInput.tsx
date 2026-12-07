import { cn } from '@/lib/utils';
import { normalizeCurrencyInput } from './pricing-helpers';

export function PriceInput({
  value,
  onChange,
  placeholder,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(normalizeCurrencyInput(event.target.value))}
      placeholder={placeholder ?? '0'}
      inputMode="numeric"
      disabled={disabled}
      className={cn(
        'bg-input text-foreground-base hover:border-foreground-muted/50 focus:border-primary-500 focus:ring-primary-500/20 disabled:bg-input-disabled disabled:text-foreground-muted h-8 w-full min-w-[76px] rounded-lg border px-2.5 text-right text-[13px] font-semibold tabular-nums outline-none transition-colors focus:ring-2 disabled:cursor-not-allowed',
        value ? 'border-input-border' : 'border-amber-500/45',
      )}
    />
  );
}
