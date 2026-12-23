import {
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="mb-4">
      <label className="block text-[11px] font-semibold text-neutral-400 uppercase tracking-[0.06em] mb-1.5">
        {label}
      </label>
      {children}
      {hint && <p className="text-[11px] text-neutral-500 mt-1">{hint}</p>}
    </div>
  );
}

const inputClass =
  'w-full h-10 px-3.5 rounded-xl bg-white/[0.03] border border-white/10 text-sm text-white placeholder:text-neutral-500 focus:border-white/35 focus:bg-white/[0.05] focus:ring-2 focus:ring-white/10 transition-colors duration-150 outline-none';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className || ''}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputClass} ${props.className || ''}`} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputClass} h-auto py-2.5 resize-none ${props.className || ''}`} />;
}

type ButtonVariant = 'primary' | 'ghost' | 'danger' | 'outline';

export function Button({
  variant = 'primary',
  className = '',
  disabled,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      'btn-solid bg-[#e20613] hover:bg-[#c80510] text-white font-semibold border border-transparent shadow-sm',
    outline:
      'bg-white/[0.04] border border-white/12 text-white hover:bg-white/[0.08] hover:border-white/20',
    ghost: 'bg-transparent text-neutral-400 hover:text-white hover:bg-white/[0.06]',
    danger: 'bg-red-500/12 border border-red-500/25 text-red-300 hover:bg-red-500/20',
  };

  return (
    <button
      type={type}
      disabled={disabled}
      {...props}
      className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold transition-colors duration-150 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${variants[variant]} ${className}`}
    />
  );
}

export function Card({
  children,
  className = '',
  style,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
}) {
  return (
    <div
      className={`ds-card rounded-xl p-5 bg-[#090C13] border border-white/[0.08] hover:border-white/[0.14] ${className}`}
      style={style}
      onClick={onClick}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-white/[0.08]">
      <div className="min-w-0">
        <h1 className="ds-title text-xl sm:text-2xl font-bold tracking-tight text-white">
          {title}
        </h1>
        {subtitle && (
          <p className="ds-subtitle text-sm text-[#a1a1a6] mt-1">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: {
  options: { id: T; label: string; count?: number | string }[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white/[0.03] border border-white/[0.08] ${className}`}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              active
                ? 'bg-white/[0.1] text-white border border-white/[0.14]'
                : 'text-neutral-400 hover:text-white border border-transparent'
            }`}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span className="text-[11px] font-mono opacity-75">{opt.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function StatusNotice({
  type = 'info',
  message,
  onDismiss,
}: {
  type?: 'success' | 'error' | 'info';
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  const styles =
    type === 'error'
      ? 'bg-red-500/10 border-red-500/25 text-red-300'
      : type === 'success'
      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
      : 'bg-white/[0.04] border-white/[0.12] text-neutral-200';
  return (
    <div className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-medium ${styles}`}>
      <div className="flex items-center gap-2 min-w-0">
        {type === 'error' ? (
          <AlertCircle className="w-4 h-4 shrink-0" />
        ) : type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0" />
        ) : null}
        <span className="truncate">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso"
          className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
