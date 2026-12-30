'use client';

import React from 'react';

export const GAME_NAME = 'TRADER';
export const BRAND_NAME = 'BETADRiX';

export let MIN_BET = 0.1;
export let MAX_BET = 500;
/** Real play uses the server's limits. */
export function setBetLimits(min: number, max: number): void {
  MIN_BET = min;
  MAX_BET = max;
}

export function formatMoney(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function clampBet(value: number): number {
  if (!Number.isFinite(value)) return MIN_BET;
  return Math.max(MIN_BET, Math.min(MAX_BET, Number(value.toFixed(2))));
}

/** "david_19" -> "d***9" */
export function maskName(name: string): string {
  const clean = name.trim();
  if (clean.length <= 2) return `${clean.charAt(0) || '?'}***`;
  return `${clean.charAt(0).toLowerCase()}***${clean.charAt(clean.length - 1).toLowerCase()}`;
}

/** History / result colour tiers */
export function multiplierColor(m: number): string {
  if (m < 1) return '#D9D9D9';
  if (m < 2) return '#3BA7FF';
  if (m < 10) return '#9B5CFF';
  return '#D63BD6';
}

const AVATAR_COLORS = ['#7C4DFF', '#3BA7FF', '#28C76F', '#F5A623', '#D63BD6', '#FF6B6B', '#00BFA6', '#9B5CFF'];

export const Avatar: React.FC<{ name: string; size?: number; className?: string }> = ({ name, size = 24, className = '' }) => {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  const color = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-bold text-white shrink-0 ring-2 ring-[#1E1E1E] ${className}`}
      style={{ width: size, height: size, backgroundColor: color, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
};

type IconProps = { className?: string };

export const ClockIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const MenuIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className={className}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className={className}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const ShieldIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" className={className}>
    <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" />
    <path d="M8.5 12l2.5 2.5 4.5-5" strokeLinecap="round" />
  </svg>
);

export const ChevronIcon: React.FC<IconProps & { up?: boolean }> = ({ className = 'w-3 h-3', up }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" className={className}>
    <path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
  </svg>
);

/** Pill tab switcher used by the bet panel and the sidebar */
export function PillTabs<T extends string>({
  tabs,
  value,
  onChange,
  disabled,
  className = '',
}: {
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex p-0.5 bg-[#141414] rounded-full ${className}`} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          disabled={disabled}
          onClick={() => onChange(tab.id)}
          className={`flex-1 px-3 py-1 rounded-full text-xs font-semibold transition-colors active:scale-95 disabled:opacity-50 ${
            value === tab.id ? 'bg-[#3A3A3A] text-white' : 'text-[#9A9A9A] hover:text-white'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative w-10 h-6 rounded-full transition-colors active:scale-95 ${checked ? 'bg-[#28C76F]' : 'bg-[#3A3A3A]'}`}
  >
    <span
      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : ''}`}
    />
  </button>
);
