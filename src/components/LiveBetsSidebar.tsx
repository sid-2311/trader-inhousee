'use client';

import React, { useState } from 'react';
import { useIsLive } from '@/lib/vortex';
import { Avatar, BRAND_NAME, PillTabs, ShieldIcon, formatMoney, maskName, multiplierColor } from './ui';

export interface BetRow {
  id: string;
  name: string;
  bet: number;
  multiplier?: number;
  win?: number;
  cashed: boolean;
  isPlayer?: boolean;
}

type SidebarTab = 'live' | 'previous' | 'top';

interface LiveBetsSidebarProps {
  liveRows: BetRow[];
  previousRows: BetRow[];
  topRows: BetRow[];
  currency: string;
}

export const LiveBetsSidebar: React.FC<LiveBetsSidebarProps> = ({ liveRows, previousRows, topRows, currency }) => {
  const live = useIsLive();
  const [tab, setTab] = useState<SidebarTab>('live');
  const rows = tab === 'live' ? liveRows : tab === 'previous' ? previousRows : topRows;

  const cashedCount = rows.filter((r) => r.cashed).length;
  const totalWin = rows.reduce((sum, r) => sum + (r.cashed ? r.win ?? 0 : 0), 0);
  const progress = rows.length > 0 ? (cashedCount / rows.length) * 100 : 0;

  return (
    <aside className="h-full bg-[#1E1E1E] rounded-2xl p-3 flex flex-col gap-3 min-h-[360px]">
      <PillTabs<SidebarTab>
        tabs={[
          { id: 'live', label: 'Live bets' },
          { id: 'previous', label: 'Previous' },
          { id: 'top', label: 'Top results' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {/* Summary card */}
      <div className="rounded-xl p-3 bg-gradient-to-br from-[#1F4D33] to-[#13291D] flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-1.5">
            <div className="flex -space-x-2">
              {rows.slice(0, 3).map((r) => (
                <Avatar key={r.id} name={r.name} size={22} />
              ))}
              {rows.length === 0 && <span className="h-[22px]" />}
            </div>
            <span className="text-xs font-bold text-white tabular-nums">
              {cashedCount}/{rows.length} <span className="font-medium text-white/60">Bets</span>
            </span>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-lg font-extrabold text-white tabular-nums">{formatMoney(totalWin)}</span>
            <span className="text-[11px] text-white/60">Total win, {currency}</span>
          </div>
        </div>
        <div className="h-1 rounded-full bg-black/30 overflow-hidden">
          <div className="h-full bg-[#28C76F] rounded-full transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="grid grid-cols-[1.4fr_1fr_0.8fr_1fr] gap-1 px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#6B6B6B]">
          <span>Player</span>
          <span className="text-right">Bet {currency}</span>
          <span className="text-right">X</span>
          <span className="text-right">Win {currency}</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 max-h-[420px] lg:max-h-none">
          {rows.length === 0 && (
            <div className="text-center text-xs text-[#6B6B6B] py-6">
              {tab === 'live' ? 'No bets this round yet' : tab === 'previous' ? 'No finished round yet' : 'No wins yet'}
            </div>
          )}
          {rows.map((r) => (
            <div
              key={r.id}
              className={`grid grid-cols-[1.4fr_1fr_0.8fr_1fr] gap-1 items-center px-2 h-9 rounded-lg text-xs tabular-nums transition-colors duration-300 ${
                r.cashed ? 'bg-[#1F4D33]/70 ring-1 ring-[#28C76F]/40' : 'bg-[#262626]'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Avatar name={r.name} size={20} />
                <span className={`truncate ${r.isPlayer ? 'text-[#F5A623] font-bold' : 'text-white/80'}`}>
                  {r.isPlayer ? 'You' : maskName(r.name)}
                </span>
              </span>
              <span className="text-right text-white/80">{formatMoney(r.bet)}</span>
              <span className="text-right font-bold" style={r.multiplier ? { color: multiplierColor(r.multiplier) } : undefined}>
                {r.multiplier ? `${r.multiplier.toFixed(2)}x` : ''}
              </span>
              <span className={`text-right font-bold ${r.cashed ? 'text-white' : 'text-white/30'}`}>
                {r.win !== undefined ? formatMoney(r.win) : ''}
              </span>
            </div>
          ))}
        </div>
      </div>

      {!live && (
      <footer className="flex items-center justify-between pt-2 border-t border-white/5 text-[11px] text-[#9A9A9A]">
        <span className="flex items-center gap-1.5">
          <ShieldIcon className="w-3.5 h-3.5 text-[#28C76F]" />
          Demo game · virtual credits
        </span>
        <span>
          Powered by <span className="font-bold text-white/80">{BRAND_NAME}</span>
        </span>
      </footer>
      )}
    </aside>
  );
};
