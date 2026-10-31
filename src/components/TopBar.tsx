'use client';

import React from 'react';
import { GAME_NAME, MenuIcon, formatMoney } from './ui';

interface TopBarProps {
  balance: number;
  currency: string;
  connecting: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ balance, currency, connecting, menuOpen, onToggleMenu }) => (
  <header className="flex items-center justify-between px-3 sm:px-4 h-12 bg-[#1E1E1E] rounded-2xl">
    <div className="flex items-center gap-2">
      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
        <rect x="3" y="12" width="4" height="9" rx="2" fill="#F5A623" opacity="0.55" />
        <rect x="10" y="7" width="4" height="14" rx="2" fill="#F5A623" opacity="0.8" />
        <rect x="17" y="3" width="4" height="18" rx="2" fill="#F5A623" />
      </svg>
      <span className="text-[#F5A623] font-extrabold text-lg tracking-wide">{GAME_NAME}</span>
    </div>

    <div className="flex items-center gap-2">
      <div className="px-3 h-8 flex items-center rounded-full bg-[#2E2E2E] text-sm font-bold tabular-nums">
        {connecting ? (
          <span className="text-[#9A9A9A] font-medium">Connecting…</span>
        ) : (
          <>
            <span className="text-white">{formatMoney(balance)}</span>
            <span className="ml-1 text-[#9A9A9A] font-semibold">{currency}</span>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onToggleMenu}
        aria-label="Open menu"
        aria-expanded={menuOpen}
        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors active:scale-90 ${
          menuOpen ? 'bg-[#3A3A3A] text-white' : 'bg-[#2E2E2E] text-[#C8C8C8] hover:text-white'
        }`}
      >
        <MenuIcon className="w-4 h-4" />
      </button>
    </div>
  </header>
);
