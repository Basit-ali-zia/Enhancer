import React, { useId, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, LoaderCircle, LockKeyhole } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../lib/cn';

export function Panel({
  children,
  className,
  as: Tag = 'section',
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'aside';
}) {
  return <Tag className={cn('surface', className)}>{children}</Tag>;
}

export function PanelHeader({
  step,
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  step?: string;
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {step ? <span className="step-chip">{step}</span> : null}
          {eyebrow ? (
            <span className="text-[10px] font-semibold uppercase tracking-[0.19em] text-white/35">
              {eyebrow}
            </span>
          ) : null}
        </div>
        <h2 className="mt-2 font-display text-[15px] font-semibold tracking-[-0.01em] text-white/90">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 text-[11.5px] leading-relaxed text-white/38">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
    </div>
  );
}

const badgeVariants = {
  neutral: 'border-white/10 bg-white/[0.05] text-white/55',
  violet: 'border-accent/25 bg-accent/10 text-accent-soft',
  mint: 'border-accent-mint/25 bg-accent-mint/10 text-accent-mint',
  amber: 'border-accent-amber/25 bg-accent-amber/10 text-accent-amber',
  rose: 'border-accent-rose/25 bg-accent-rose/10 text-accent-rose',
  outline: 'border-white/10 bg-transparent text-white/45',
} as const;

export function Badge({
  children,
  variant = 'neutral',
  className,
  dot,
}: {
  children: React.ReactNode;
  variant?: keyof typeof badgeVariants;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-[21px] items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[10px] font-medium tracking-wide',
        badgeVariants[variant],
        className,
      )}
    >
      {dot ? <span className="h-1 w-1 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: LucideIcon;
  trailingIcon?: LucideIcon;
  loading?: boolean;
  fullWidth?: boolean;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'border-transparent bg-[linear-gradient(135deg,#9B8DFF_0%,#7C6CFF_52%,#5EEAD4_160%)] text-[#0A0714] shadow-[0_10px_30px_-12px_rgba(124,108,255,0.75)] hover:brightness-110',
  secondary:
    'border-white/12 bg-white/[0.055] text-white/85 hover:border-white/20 hover:bg-white/[0.085]',
  ghost: 'border-transparent bg-transparent text-white/55 hover:bg-white/[0.06] hover:text-white/85',
  danger:
    'border-accent-rose/25 bg-accent-rose/10 text-accent-rose hover:border-accent-rose/40 hover:bg-accent-rose/15',
  soft: 'border-accent/20 bg-accent/[0.09] text-accent-soft hover:border-accent/35 hover:bg-accent/[0.14]',
};

const buttonSizes = {
  sm: 'h-8 gap-1.5 rounded-lg px-2.5 text-[11.5px]',
  md: 'h-9 gap-2 rounded-[10px] px-3.5 text-[12px]',
  lg: 'h-11 gap-2 rounded-xl px-5 text-[13px]',
};

export function Button({
  children,
  className,
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  trailingIcon: TrailingIcon,
  loading,
  fullWidth,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex select-none items-center justify-center border font-medium outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-40',
        buttonVariants[variant],
        buttonSizes[size],
        fullWidth && 'w-full',
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
      ) : Icon ? (
        <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
      ) : null}
      <span className="truncate">{children}</span>
      {TrailingIcon ? <TrailingIcon className="h-3.5 w-3.5" strokeWidth={1.9} /> : null}
    </button>
  );
}

export function IconButton({
  icon: Icon,
  label,
  className,
  active,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: LucideIcon;
  label: string;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-white/40 transition-colors hover:border-white/10 hover:bg-white/[0.06] hover:text-white/80 focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-30',
        active && 'border-white/10 bg-white/[0.07] text-white/90',
        className,
      )}
      {...props}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
    </button>
  );
}

export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  disabled,
  hint,
  unit = '',
  valueFormatter,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  hint?: string;
  unit?: string;
  valueFormatter?: (value: number) => string;
}) {
  const id = useId();
  const percentage = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn('group', disabled && 'opacity-40')}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[11.5px] font-medium text-white/62">
          {label}
        </label>
        <span className="mono rounded-md border border-white/8 bg-black/20 px-1.5 py-0.5 text-[10px] tabular-nums text-white/50">
          {valueFormatter ? valueFormatter(value) : `${Math.round(value)}${unit}`}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="range-input"
        style={{ '--range-progress': `${percentage}%` } as React.CSSProperties}
      />
      {hint ? <p className="mt-2 text-[10px] leading-relaxed text-white/28">{hint}</p> : null}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
  locked,
  badge,
  icon: Icon,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  locked?: boolean;
  badge?: React.ReactNode;
  icon?: LucideIcon;
}) {
  const isDisabled = Boolean(disabled || locked);
  return (
    <div className={cn('flex items-start justify-between gap-3', isDisabled && 'opacity-55')}>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {Icon ? <Icon className="h-3.5 w-3.5 text-white/35" strokeWidth={1.8} /> : null}
          <span className="text-[11.5px] font-medium text-white/72">{label}</span>
          {badge}
          {locked ? <LockKeyhole className="h-3 w-3 text-white/25" strokeWidth={1.8} /> : null}
        </div>
        {description ? (
          <p className="mt-1 max-w-[260px] text-[10px] leading-relaxed text-white/30">{description}</p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={isDisabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 h-[21px] w-[38px] shrink-0 rounded-full border transition-all duration-200 focus-visible:ring-2 focus-visible:ring-accent/50',
          checked
            ? 'border-accent/40 bg-accent/80 shadow-[0_0_16px_-5px_rgba(139,124,255,0.8)]'
            : 'border-white/10 bg-white/[0.06]',
          isDisabled && 'cursor-not-allowed',
        )}
      >
        <span
          className={cn(
            'absolute top-[2px] h-[15px] w-[15px] rounded-full bg-white transition-all duration-200',
            checked ? 'left-[20px] shadow-sm' : 'left-[2px] bg-white/55',
          )}
        />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
  label,
  columns,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  label?: string;
  columns?: number;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('segmented', disabled && 'pointer-events-none opacity-40')}
      style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'segmented-item',
            value === option.value && 'segmented-item-active',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Select({
  label,
  value,
  options,
  onChange,
  disabled,
  description,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  description?: string;
}) {
  const id = useId();
  return (
    <div className={cn(disabled && 'opacity-45')}>
      <label htmlFor={id} className="mb-1.5 block text-[10.5px] font-medium text-white/45">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="select-input"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      {description ? (
        <p className="mt-1.5 text-[9.5px] leading-relaxed text-white/26">{description}</p>
      ) : null}
    </div>
  );
}

export function ProgressBar({
  value,
  active,
  className,
  tone = 'violet',
}: {
  value: number;
  active?: boolean;
  className?: string;
  tone?: 'violet' | 'mint' | 'rose';
}) {
  const fill =
    tone === 'mint'
      ? 'from-accent-mint/70 via-accent-mint to-accent-mint'
      : tone === 'rose'
        ? 'from-accent-rose/70 to-accent-rose'
        : 'from-accent-soft/70 via-accent to-accent-mint';
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-white/[0.065]', className)}>
      <div
        className={cn(
          'relative h-full rounded-full bg-gradient-to-r transition-[width] duration-300 ease-out',
          fill,
        )}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      >
        {active ? (
          <span className="absolute inset-y-0 left-0 w-1/2 animate-shimmer bg-gradient-to-r from-transparent via-white/45 to-transparent" />
        ) : null}
      </div>
    </div>
  );
}

export function Accordion({
  title,
  icon: Icon,
  badge,
  children,
  defaultOpen = false,
  accessory,
}: {
  title: string;
  icon?: LucideIcon;
  badge?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  accessory?: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-white/[0.055] last:border-none">
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="flex h-11 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          aria-expanded={open}
        >
          {Icon ? <Icon className="h-3.5 w-3.5 text-white/30" strokeWidth={1.8} /> : null}
          <span className="text-[11.5px] font-medium text-white/72">{title}</span>
          {badge}
          <ChevronDown
            className={cn(
              'ml-auto h-3.5 w-3.5 text-white/25 transition-transform duration-200',
              open && 'rotate-180',
            )}
          />
        </button>
        {accessory ? <div className="ml-2">{accessory}</div> : null}
      </div>
      <motion.div
        initial={false}
        animate={{ height: open ? 'auto' : 0, opacity: open ? 1 : 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="overflow-hidden"
      >
        <div className="pb-4 pt-0.5">{children}</div>
      </motion.div>
    </div>
  );
}
