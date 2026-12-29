import { useId } from 'react';
import { cn } from '../lib/cn';

export function LogoMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('h-8 w-8', className)}
      role="img"
      aria-label="Lumen"
    >
      <defs>
        <linearGradient id={`lumen-${id}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#C3BAFF" />
          <stop offset="0.52" stopColor="#8B7CFF" />
          <stop offset="1" stopColor="#5EEAD4" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill="rgba(255,255,255,0.045)" />
      <rect x="0.5" y="0.5" width="63" height="63" rx="16.5" fill="none" stroke="rgba(255,255,255,0.1)" />
      <path
        d="M20.5 18.5v20.4c0 4.6 3.3 7.8 8.2 7.8H44"
        fill="none"
        stroke={`url(#lumen-${id})`}
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      <circle cx="43.2" cy="21.2" r="5.4" fill={`url(#lumen-${id})`} />
    </svg>
  );
}
