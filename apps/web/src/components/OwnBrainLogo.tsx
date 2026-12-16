import { useId } from 'react';

export interface OwnBrainLogoProps {
  className?: string;
  'aria-hidden'?: boolean | 'true' | 'false';
}

export function OwnBrainMark({
  className = 'h-6 w-6',
  'aria-hidden': ariaHidden = 'true',
}: OwnBrainLogoProps) {
  const uid = useId().replace(/:/g, '');
  const leftGradId = `obm-tl-${uid}`;
  const rightGradId = `obm-tr-${uid}`;

  return (
    <svg
      viewBox="18 14 92 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={ariaHidden}
    >
      <defs>
        <linearGradient id={leftGradId} x1="42" y1="73" x2="39" y2="95" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8A5639" />
          <stop offset="100%" stopColor="#B57852" />
        </linearGradient>
        <linearGradient id={rightGradId} x1="86" y1="73" x2="89" y2="95" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7B6B58" />
          <stop offset="100%" stopColor="#B6A38A" />
        </linearGradient>
      </defs>
      <polygon points="39,95 54.5,85.8 64,90.5 64,109" fill="#A46B4F" />
      <polygon points="89,95 73.5,85.8 64,90.5 64,109" fill="#9B8A7A" />
      <polygon points="30,72 54.5,85.8 39,95" fill={`url(#${leftGradId})`} />
      <polygon points="98,72 73.5,85.8 89,95" fill={`url(#${rightGradId})`} />
      <polygon points="64,19.5 62.2,56 62.6,90.5 64,109 65.2,90.5 65.4,56" fill="#694A37" />
      <polygon points="64,19.5 39,43.5 62.8,56" fill="#C78561" />
      <polygon points="39,43.5 30,72 62.8,56" fill="#CF9A60" />
      <polygon points="30,72 62.8,56 63.2,90.5" fill="#C1844F" />
      <polygon points="64,19.5 89,43.5 64.6,56" fill="#E5D6BF" />
      <polygon points="89,43.5 98,72 64.6,56" fill="#D2C0A8" />
      <polygon points="98,72 64.6,56 64.6,90.5" fill="#C3B298" />
    </svg>
  );
}

export function OwnBrainIcon({
  className = 'h-5 w-5',
  'aria-hidden': ariaHidden = 'true',
}: OwnBrainLogoProps) {
  return (
    <img
      src="/logo.png"
      alt=""
      aria-hidden={ariaHidden}
      draggable={false}
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
}
