'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BETTING_COUNTDOWN_SECONDS, DOTS_PER_STEP, useTraderGame } from '@/hooks/useTraderGame';
import { soundManager } from '@/lib/sound';
import { BetSlotState } from '@/types/trader';
import { TopBar } from './TopBar';
import { HistoryStrip } from './HistoryStrip';
import { GameChart } from './GameChart';
import { BetPanel } from './BetPanel';
import { BetRow, LiveBetsSidebar } from './LiveBetsSidebar';
import { BetHistoryEntry, GameMenu } from './GameMenu';
import { formatMoney } from './ui';

interface TraderGameProps {
  forceEmbedded?: boolean;
}

interface Toast {
  id: number;
  multiplier: number;
  payout: number;
}

const TOP_RESULTS_LIMIT = 10;
const BET_HISTORY_LIMIT = 50;

function playerRow(slot: BetSlotState, roundId: string, name: string): BetRow | null {
  if (slot.roundId !== roundId || !slot.requestId) return null;
  if (!['BET_PENDING', 'ACTIVE', 'CASHOUT_PENDING', 'CASHED_OUT', 'LOST'].includes(slot.status)) return null;
  const cashed = slot.status === 'CASHED_OUT' || slot.status === 'CASHOUT_PENDING';
  return {
    id: slot.requestId,
    name,
    bet: slot.amount,
    multiplier: cashed ? slot.cashedMultiplier : undefined,
    win: cashed ? slot.payout : undefined,
    cashed,
    isPlayer: true,
  };
}

export const TraderGame: React.FC<TraderGameProps> = ({ forceEmbedded }) => {
  const game = useTraderGame({ forceEmbedded });
  const {
    isEmbedded,
    isInitialized,
    roundId,
    roundPhase,
    countdown,
    currentMultiplier,
    balance,
    currency,
    history,
    simulatedTraders,
    soundMuted,
    slot1,
    slot2,
    trajectory,
    stepDotsLeft,
    playerName,
    lastRoundFairness,
    liveError,
    subscribe,
    placeBet,
    cashOut,
    setSlotAmount,
    setAutoCashout,
    resetStandaloneBalance,
    toggleSound,
    economics,
  } = game;

  const [menuOpen, setMenuOpen] = useState(false);
  const [musicOn, setMusicOn] = useState(() => soundManager.isMusicEnabled());
  const [toast, setToast] = useState<Toast | null>(null);
  const [betHistory, setBetHistory] = useState<BetHistoryEntry[]>([]);
  const [previousRows, setPreviousRows] = useState<BetRow[]>([]);
  const [topRows, setTopRows] = useState<BetRow[]>([]);

  const displayName = playerName ?? (isEmbedded ? 'Player' : 'Demo Player');
  const connecting = isEmbedded && !isInitialized;
  const steps = useMemo(() => trajectory.slice(1).map((p) => p.multiplier), [trajectory]);

  const liveRows = useMemo<BetRow[]>(() => {
    const mine = [playerRow(slot1, roundId, displayName), playerRow(slot2, roundId, displayName)].filter(
      (r): r is BetRow => r !== null
    );
    const bots: BetRow[] = simulatedTraders.map((bot) => ({
      id: bot.id,
      name: bot.name,
      bet: bot.bet,
      multiplier: bot.status === 'CASHED' ? bot.cashedMultiplier : undefined,
      win: bot.status === 'CASHED' ? bot.winAmount : undefined,
      cashed: bot.status === 'CASHED',
    }));
    return [...mine, ...bots];
  }, [slot1, slot2, roundId, displayName, simulatedTraders]);

  const liveRowsRef = useRef(liveRows);
  useEffect(() => {
    liveRowsRef.current = liveRows;
  }, [liveRows]);

  // Game events -> toast, bet history, previous round and top results
  useEffect(() => {
    let toastTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribe((event) => {
      switch (event.type) {
        case 'bet_cashed_out': {
          setToast({ id: Date.now(), multiplier: event.multiplier, payout: event.payout });
          if (toastTimer) clearTimeout(toastTimer);
          toastTimer = setTimeout(() => setToast(null), 3000);
          setBetHistory((prev) =>
            [
              { id: `${event.roundId}_${event.slotId}`, time: Date.now(), bet: event.amount, multiplier: event.multiplier, payout: event.payout },
              ...prev,
            ].slice(0, BET_HISTORY_LIMIT)
          );
          break;
        }
        case 'bet_lost': {
          setBetHistory((prev) =>
            [{ id: `${event.roundId}_${event.slotId}`, time: Date.now(), bet: event.amount, multiplier: null, payout: 0 }, ...prev].slice(
              0,
              BET_HISTORY_LIMIT
            )
          );
          break;
        }
        case 'round_crash': {
          const finalRows = liveRowsRef.current.map((r) => ({ ...r, id: `${event.roundId}_${r.id}` }));
          setPreviousRows(finalRows);
          setTopRows((prev) =>
            [...prev, ...finalRows.filter((r) => r.cashed && r.win !== undefined)]
              .sort((a, b) => (b.win ?? 0) - (a.win ?? 0))
              .slice(0, TOP_RESULTS_LIMIT)
          );
          break;
        }
      }
    });
    return () => {
      unsubscribe();
      if (toastTimer) clearTimeout(toastTimer);
    };
  }, [subscribe]);

  // Connection drop while a bet is open: cash out through the regular handler
  useEffect(() => {
    const onOffline = () => {
      cashOut('slot1');
      cashOut('slot2');
    };
    window.addEventListener('offline', onOffline);
    return () => window.removeEventListener('offline', onOffline);
  }, [cashOut]);

  // Browsers block audio until a user gesture: resume saved music on the first one
  useEffect(() => {
    const resume = () => soundManager.resumeMusicIfEnabled();
    window.addEventListener('pointerdown', resume, { once: true });
    return () => window.removeEventListener('pointerdown', resume);
  }, []);

  // Client keepalive: touches /api/health to keep Render free instance active
  useEffect(() => {
    const pingHealth = () => {
      fetch('/api/health').catch(() => {});
    };
    pingHealth();
    const keeperInterval = setInterval(pingHealth, 4 * 60 * 1000);
    return () => clearInterval(keeperInterval);
  }, []);

  const handleSoundChange = useCallback(
    (on: boolean) => {
      if (on === soundMuted) toggleSound();
    },
    [soundMuted, toggleSound]
  );

  const handleMusicChange = useCallback((on: boolean) => {
    soundManager.setMusicEnabled(on);
    setMusicOn(on);
  }, []);

  const panelProps = {
    roundId,
    roundPhase,
    currentMultiplier,
    balance,
    currency,
    locked: connecting,
    subscribe,
    onPlaceBet: placeBet,
    onCashOut: cashOut,
    onAmountChange: setSlotAmount,
    onAutoCashoutChange: setAutoCashout,
  };

  return (
    <div
      className={`w-full flex flex-col gap-2 bg-[#141414] select-none text-white font-sans ${
        isEmbedded ? 'min-h-full p-2' : 'max-w-[1400px] mx-auto p-2 sm:p-3'
      }`}
    >
      <div className="relative">
        <TopBar
          balance={balance}
          currency={currency}
          connecting={connecting}
          menuOpen={menuOpen}
          onToggleMenu={() => setMenuOpen((v) => !v)}
        />
        <GameMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          playerName={displayName}
          soundOn={!soundMuted}
          onSoundChange={handleSoundChange}
          musicOn={musicOn}
          onMusicChange={handleMusicChange}
          isEmbedded={isEmbedded}
          onResetBalance={resetStandaloneBalance}
          betHistory={betHistory}
          houseEdge={economics.houseEdge}
          lastRound={lastRoundFairness}
          currency={currency}
        />
      </div>

      <div className="flex flex-col lg:flex-row gap-2 items-stretch">
        {/* Mobile: main column first (history, chart, bets), sidebar below. Desktop: sidebar left. */}
        <div className="w-full lg:w-[24%] lg:min-w-[280px] shrink-0 order-2 lg:order-1">
          <LiveBetsSidebar liveRows={liveRows} previousRows={previousRows} topRows={topRows} currency={currency} />
        </div>

        <main className="flex-1 min-w-0 flex flex-col gap-2 order-1 lg:order-2">
          <HistoryStrip history={history} />
          <GameChart
            phase={roundPhase}
            roundId={roundId}
            countdown={countdown}
            countdownTotal={BETTING_COUNTDOWN_SECONDS}
            steps={steps}
            currentMultiplier={currentMultiplier}
            dotsLeft={stepDotsLeft}
            dotsTotal={DOTS_PER_STEP}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <BetPanel slot={slot1} {...panelProps} />
            <BetPanel slot={slot2} {...panelProps} />
          </div>
        </main>
      </div>

      {/* Below the top bar, so that no message covers the balance */}
      <div className="fixed z-50 top-16 inset-x-2 flex flex-col items-center gap-2 pointer-events-none">
        {liveError && (
          <p role="alert" className="rounded-2xl bg-red-600 px-4 py-1.5 text-center text-sm text-white shadow-2xl">
            {liveError}
          </p>
        )}

        {toast && (
          <div
            key={toast.id}
            role="status"
            className="flex items-center gap-3 pl-4 pr-3 py-2 rounded-full bg-[#1F7A47] shadow-2xl ring-1 ring-[#28C76F]/60 animate-toast-in"
          >
            <span className="text-sm text-white/90">
              You cashed out at <b className="text-white">{toast.multiplier.toFixed(2)}x</b>
            </span>
            <span className="px-3 py-1 rounded-full bg-[#28C76F] text-sm font-extrabold text-white tabular-nums">
              +{formatMoney(toast.payout)} {currency}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
