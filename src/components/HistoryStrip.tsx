'use client';

import React, { useState } from 'react';
import { HistoryItem } from '@/types/trader';
import { ChevronIcon, ClockIcon, multiplierColor } from './ui';

interface HistoryStripProps {
  history: HistoryItem[]; // newest first
}

export const HistoryStrip: React.FC<HistoryStripProps> = ({ history }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="relative">
      <div className="flex items-center gap-2 h-9 pl-2 pr-1 bg-[#1E1E1E] rounded-xl">
        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {history.length === 0 && <span className="text-xs text-[#6B6B6B] px-1">No rounds yet</span>}
          {history.map((item) => (
            <span
              key={item.id}
              className="shrink-0 px-2 py-0.5 rounded-full bg-[#262626] text-xs font-bold tabular-nums animate-fade-scale"
              style={{ color: multiplierColor(item.multiplier) }}
            >
              {item.multiplier.toFixed(2)}x
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-label="Round history"
          aria-expanded={expanded}
          className={`shrink-0 h-7 px-2 flex items-center gap-1 rounded-full transition-colors active:scale-95 ${
            expanded ? 'bg-[#3A3A3A] text-white' : 'bg-[#262626] text-[#9A9A9A] hover:text-white'
          }`}
        >
          <ClockIcon className="w-3.5 h-3.5" />
          <ChevronIcon up={expanded} />
        </button>
      </div>

      {expanded && (
        <div className="absolute z-20 left-0 right-0 top-full mt-1.5 p-3 bg-[#1E1E1E] rounded-xl shadow-2xl border border-[#2E2E2E] animate-fade-scale">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9A9A9A] mb-2">Round history</div>
          {history.length === 0 ? (
            <div className="text-xs text-[#6B6B6B]">No rounds yet</div>
          ) : (
            <div className="grid grid-cols-5 sm:grid-cols-8 lg:grid-cols-10 gap-1.5">
              {history.map((item) => (
                <span
                  key={item.id}
                  className="text-center py-1 rounded-full bg-[#262626] text-xs font-bold tabular-nums"
                  style={{ color: multiplierColor(item.multiplier) }}
                >
                  {item.multiplier.toFixed(2)}x
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
