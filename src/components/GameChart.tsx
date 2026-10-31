'use client';

import React from 'react';
import { RoundPhase } from '@/types/trader';
import { GAME_NAME } from './ui';

const VISIBLE_STEPS = 34;
const RING_RADIUS = 44;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

interface GameChartProps {
  phase: RoundPhase;
  roundId: string;
  countdown: number;
  countdownTotal: number;
  steps: number[]; // absolute multiplier per step, oldest first
  currentMultiplier: number;
  dotsLeft: number;
  dotsTotal: number;
}

export const GameChart: React.FC<GameChartProps> = ({
  phase,
  roundId,
  countdown,
  countdownTotal,
  steps,
  currentMultiplier,
  dotsLeft,
  dotsTotal,
}) => {
  const waiting = phase === 'BETTING' || phase === 'SETTLED';
  const crashed = phase === 'CRASHED';

  // Sliding window of the latest steps; x-axis keeps the true step numbers
  const offset = Math.max(0, steps.length - VISIBLE_STEPS);
  const visible = steps.slice(offset);
  const scaleMax = Math.max(2, ...visible.map((m) => m * 1.15));
  const oneXLine = (1 / scaleMax) * 100;
  const recentValues = steps.slice(-8);

  return (
    <div className="relative w-full h-[300px] sm:h-[360px] lg:h-[400px] rounded-2xl overflow-hidden chart-surface select-none">
      {waiting ? (
        <div key={`wait_${roundId}`} className="absolute inset-0 flex flex-col items-center justify-center animate-fade-scale">
          <div className="relative w-28 h-28">
            <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
              <circle cx="50" cy="50" r={RING_RADIUS} fill="none" stroke="#1F2A1F" strokeWidth="6" />
              <circle
                cx="50"
                cy="50"
                r={RING_RADIUS}
                fill="none"
                stroke="#28C76F"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={RING_LENGTH}
                style={
                  {
                    '--ring-length': `${RING_LENGTH}`,
                    animation: `countdown-drain ${countdownTotal}s linear forwards`,
                  } as React.CSSProperties
                }
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-4xl font-extrabold text-white tabular-nums">
              {Math.max(0, countdown)}
            </span>
          </div>
          <div className="mt-4 text-lg sm:text-xl font-extrabold tracking-wide text-white">MAKE YOUR BETS!</div>
          <div className="absolute bottom-3 text-[10px] font-semibold tracking-[0.25em] text-white/25">
            {GAME_NAME} OFFICIAL GAME
          </div>
        </div>
      ) : (
        <div key={`live_${roundId}`} className="absolute inset-0 animate-fade-scale">
          {/* Header: current X or crash banner */}
          <div className="absolute top-3 inset-x-0 flex flex-col items-center z-10">
            {crashed ? (
              <div key="crashed" className="flex flex-col items-center animate-fade-scale">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#FF4D4F]/80">Crashed</span>
                <span className="text-4xl sm:text-5xl font-extrabold text-[#FF4D4F] tabular-nums leading-tight">0.00x</span>
                <span className="text-sm font-semibold text-white/70">Better luck next time!</span>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <span className="text-xs font-semibold text-white/60">Current X</span>
                <span className="text-4xl sm:text-5xl font-extrabold text-[#B48CFF] tabular-nums leading-tight">
                  {currentMultiplier.toFixed(2)}x
                </span>
                <div className="flex gap-1.5 mt-1" aria-label={`${dotsLeft} of ${dotsTotal} until next step`}>
                  {Array.from({ length: dotsTotal }, (_, i) => (
                    <span
                      key={i}
                      className={`w-1.5 h-1.5 rounded-full transition-colors duration-150 ${
                        i < dotsLeft ? 'bg-[#B48CFF]' : 'bg-white/15'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Thin row of this round's step values, latest bold white */}
          <div className="absolute top-[104px] sm:top-[112px] inset-x-3 flex justify-center gap-2.5 overflow-hidden text-[11px] tabular-nums whitespace-nowrap">
            {recentValues.map((m, i) => {
              const latest = i === recentValues.length - 1;
              return (
                <span
                  key={steps.length - recentValues.length + i}
                  className={latest ? (crashed ? 'font-bold text-[#FF4D4F]' : 'font-bold text-white') : 'text-white/40'}
                >
                  {m.toFixed(2)}
                </span>
              );
            })}
          </div>

          {/* Bars */}
          <div className="absolute left-2 right-2 sm:left-3 sm:right-3 top-[128px] sm:top-[136px] bottom-6">
            <div
              className="absolute inset-x-0 border-t border-dashed border-white/15"
              style={{ bottom: `${oneXLine}%` }}
            >
              <span className="absolute right-0 -top-4 text-[9px] text-white/30">1.00x</span>
            </div>
            <div
              className="relative h-full grid items-end gap-[2px] sm:gap-1"
              style={{ gridTemplateColumns: `repeat(${VISIBLE_STEPS}, minmax(0, 1fr))` }}
            >
              {visible.map((m, i) => (
                <div key={offset + i} className="h-full flex items-end justify-center">
                  <div
                    className="w-full max-w-[18px] rounded-t-full rounded-b-sm animate-bar-grow transition-[height,background] duration-300"
                    style={{
                      height: `${Math.max(2, (m / scaleMax) * 100)}%`,
                      background: crashed
                        ? 'linear-gradient(180deg, #FF7A7B 0%, #FF4D4F 100%)'
                        : 'linear-gradient(180deg, #B48CFF 0%, #7C4DFF 100%)',
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* X axis: step numbers */}
          <div
            className="absolute left-2 right-2 sm:left-3 sm:right-3 bottom-1.5 grid gap-[2px] sm:gap-1 text-[8px] sm:text-[9px] text-white/30 tabular-nums"
            style={{ gridTemplateColumns: `repeat(${VISIBLE_STEPS}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: VISIBLE_STEPS }, (_, i) => (
              <span key={i} className={`text-center ${i % 2 === 1 ? 'invisible sm:visible' : ''}`}>
                {offset + i + 1}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
