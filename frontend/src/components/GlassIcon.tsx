import type { LucideIcon } from 'lucide-react';

interface GlassIconProps {
  icon: LucideIcon;
  color?: string;
  size?: number;
  active?: boolean;
  className?: string;
}

export default function GlassIcon({
  icon: Icon,
  color = 'var(--color-primary)',
  size = 18,
  active = false,
  className = '',
}: GlassIconProps) {
  return (
    <div
      className={`flex items-center justify-center rounded-lg p-2 transition-colors duration-150 ${
        active
          ? 'bg-white/[0.08] border border-white/[0.14]'
          : 'bg-white/[0.03] border border-white/[0.07] group-hover:bg-white/[0.06] group-hover:border-white/[0.12]'
      } ${className}`}
    >
      <Icon
        size={size}
        style={{
          color: active ? color : 'var(--color-text-muted)',
        }}
      />
    </div>
  );
}
