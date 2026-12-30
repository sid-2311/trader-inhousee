'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useIsLive } from '@/lib/vortex';
import { Avatar, CloseIcon, GAME_NAME, MAX_BET, MIN_BET, Toggle, formatMoney, multiplierColor } from './ui';

export interface BetHistoryEntry {
  id: string;
  time: number;
  bet: number;
  multiplier: number | null; // null = lost
  payout: number;
}

export interface RoundFairness {
  roundId: string;
  seed: string;
  crashMultiplier: number;
  houseEdge: number;
}

type ModalId = 'free' | 'history' | 'limits' | 'how' | 'rules' | 'fair';

const MENU_ITEMS: { id: ModalId; label: string }[] = [
  { id: 'free', label: 'Free Bets' },
  { id: 'history', label: 'Bet History' },
  { id: 'limits', label: 'Game Limits' },
  { id: 'how', label: 'How to Play' },
  { id: 'rules', label: 'Game Rules' },
  { id: 'fair', label: 'Fairness Settings' },
];

interface GameMenuProps {
  open: boolean;
  onClose: () => void;
  playerName: string;
  soundOn: boolean;
  onSoundChange: (on: boolean) => void;
  musicOn: boolean;
  onMusicChange: (on: boolean) => void;
  isEmbedded: boolean;
  onResetBalance: () => void;
  betHistory: BetHistoryEntry[];
  houseEdge: number;
  lastRound: RoundFairness | null;
  currency: string;
}

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[85vh] flex flex-col bg-[#1E1E1E] rounded-2xl shadow-2xl border border-[#2E2E2E] animate-fade-scale"
      >
        <div className="flex items-center justify-between px-4 h-12 border-b border-white/5 shrink-0">
          <span className="font-bold text-white">{title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#2E2E2E] text-[#C8C8C8] hover:text-white active:scale-90"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto text-sm text-[#C8C8C8] leading-relaxed">{children}</div>
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
    <span className="text-[#9A9A9A]">{label}</span>
    <span className="font-semibold text-white tabular-nums">{value}</span>
  </div>
);

export const GameMenu: React.FC<GameMenuProps> = ({
  open,
  onClose,
  playerName,
  soundOn,
  onSoundChange,
  musicOn,
  onMusicChange,
  isEmbedded,
  onResetBalance,
  betHistory,
  houseEdge,
  lastRound,
  currency,
}) => {
  const live = useIsLive();
  const [modal, setModal] = useState<ModalId | null>(null);
  const closeModal = React.useCallback(() => setModal(null), []);

  const openModal = (id: ModalId) => {
    setModal(id);
    onClose();
  };

  return (
    <>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden="true" />
          <div className="absolute z-40 right-0 top-full mt-2 w-[260px] bg-[#1E1E1E] rounded-2xl shadow-2xl border border-[#2E2E2E] overflow-hidden animate-fade-scale origin-top-right">
            <div className="flex items-center gap-3 px-4 py-3 bg-[#262626]">
              <Avatar name={playerName} size={36} />
              <div className="min-w-0">
                <div className="font-bold text-white truncate">{playerName}</div>
                <div className="text-[11px] text-[#9A9A9A]">{isEmbedded ? 'Connected player' : 'Demo player'}</div>
              </div>
            </div>

            <div className="px-4 py-1">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-sm text-white">Sound</span>
                <Toggle label="Sound" checked={soundOn} onChange={onSoundChange} />
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-sm text-white">Music</span>
                <Toggle label="Music" checked={musicOn} onChange={onMusicChange} />
              </div>
            </div>

            <nav className="border-t border-white/5 py-1">
              {MENU_ITEMS.filter((item) => !live || item.id !== 'fair').map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openModal(item.id)}
                  className="w-full text-left px-4 py-2.5 text-sm text-[#C8C8C8] hover:bg-[#262626] hover:text-white active:scale-[0.98] transition-colors"
                >
                  {item.label}
                </button>
              ))}
              {!isEmbedded && (
                <button
                  type="button"
                  onClick={() => {
                    onResetBalance();
                    onClose();
                  }}
                  className="w-full text-left px-4 py-2.5 text-sm text-[#C8C8C8] hover:bg-[#262626] hover:text-white active:scale-[0.98] transition-colors"
                >
                  Reset Demo Balance
                </button>
              )}
            </nav>

            {!isEmbedded && (
              <div className="p-3 border-t border-white/5">
                <Link
                  href="/"
                  onClick={onClose}
                  className="block w-full text-center py-2 rounded-full bg-[#2E2E2E] text-sm font-bold text-white hover:bg-[#3A3A3A] active:scale-95 transition"
                >
                  Home
                </Link>
              </div>
            )}
          </div>
        </>
      )}

      {modal === 'free' && (
        <Modal title="Free Bets" onClose={closeModal}>
          <p>You have no free bets right now. Free bets granted to your account will appear here and in the Free Bet tab of each bet panel.</p>
        </Modal>
      )}

      {modal === 'history' && (
        <Modal title="Bet History" onClose={closeModal}>
          {betHistory.length === 0 ? (
            <p>No bets yet in this session.</p>
          ) : (
            <div className="flex flex-col gap-1">
              <div className="grid grid-cols-4 text-[10px] uppercase tracking-wide text-[#6B6B6B] px-2 pb-1">
                <span>Time</span>
                <span className="text-right">Bet</span>
                <span className="text-right">X</span>
                <span className="text-right">Win</span>
              </div>
              {betHistory.map((b) => (
                <div
                  key={b.id}
                  className={`grid grid-cols-4 px-2 h-8 items-center rounded-lg text-xs tabular-nums ${
                    b.multiplier !== null ? 'bg-[#1F4D33]/60' : 'bg-[#262626]'
                  }`}
                >
                  <span className="text-[#9A9A9A]">
                    {new Date(b.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  <span className="text-right text-white">{formatMoney(b.bet)}</span>
                  <span className="text-right font-bold" style={b.multiplier !== null ? { color: multiplierColor(b.multiplier) } : undefined}>
                    {b.multiplier !== null ? `${b.multiplier.toFixed(2)}x` : '—'}
                  </span>
                  <span className="text-right font-bold text-white">{formatMoney(b.payout)}</span>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      {modal === 'limits' && (
        <Modal title="Game Limits" onClose={closeModal}>
          <Row label="Minimum bet" value={`${formatMoney(MIN_BET)} ${currency}`} />
          <Row label="Maximum bet" value={`${formatMoney(MAX_BET)} ${currency}`} />
          <Row label="Bets per round" value="2" />
          <Row label="Maximum multiplier" value="1,000.00x" />
          <Row label="Return to player" value={`${(100 - houseEdge).toFixed(2)}%`} />
        </Modal>
      )}

      {modal === 'how' && (
        <Modal title="How to Play" onClose={closeModal}>
          <ol className="list-decimal pl-5 flex flex-col gap-2">
            <li>While the countdown runs, set your amount and press <b className="text-[#28C76F]">BET</b>. You can use both panels for two bets.</li>
            <li>When the round starts, a new bar appears every step. The latest bar is the <b className="text-[#B48CFF]">Current X</b>.</li>
            <li>The five dots under the multiplier show the time left before the next bar.</li>
            <li>Press <b className="text-[#F7931E]">CASH OUT</b> to take your bet × Current X.</li>
            <li>If the market crashes before you cash out, the bet is lost.</li>
          </ol>
        </Modal>
      )}

      {modal === 'rules' && (
        <Modal title="Game Rules" onClose={closeModal}>
          <ul className="list-disc pl-5 flex flex-col gap-2">
            <li>Each round has a betting phase followed by a live phase made of steps.</li>
            <li>Every step has its own multiplier. Values are absolute, not cumulative, and can drop below 1.00x; cashing out below 1.00x returns less than your bet.</li>
            <li>A cash out pays bet × the multiplier of the latest bar at the moment it is received.</li>
            <li>The round ends with a crash at a random step. Any bet still open is lost.</li>
            <li>A bet placed while a round is running is queued for the next round and can be cancelled until then.</li>
            <li>Auto play places bets for the chosen number of rounds and stops early when a stop condition is met.</li>
            {live ? (
              <li>If your connection drops while a bet is open, an automatic cash out you set still applies. Without one, the bet stays open until the crash.</li>
            ) : (
              <>
                <li>If your connection drops while a bet is open, the game tries to cash it out automatically.</li>
                <li>{GAME_NAME} is a demo game played with virtual credits only.</li>
              </>
            )}
          </ul>
        </Modal>
      )}

      {modal === 'fair' && (
        <Modal title="Fairness Settings" onClose={closeModal}>
          <p className="mb-3">
            Each round&apos;s result is drawn from a seeded random generator with a {houseEdge.toFixed(2)}% house edge, the same for every
            player. The seed is revealed after the round ends so the result can be replayed. Seeds are not committed before the round, so
            this is not a provably fair system.
          </p>
          {lastRound ? (
            <div className="rounded-xl bg-[#262626] px-3">
              <Row label="Last round" value={<span className="font-mono text-[11px]">{lastRound.roundId}</span>} />
              <Row label="Seed" value={<span className="font-mono text-[11px] break-all">{lastRound.seed}</span>} />
              <Row label="Crash point" value={`${lastRound.crashMultiplier.toFixed(2)}x`} />
              <Row label="House edge" value={`${lastRound.houseEdge.toFixed(2)}%`} />
            </div>
          ) : (
            <p className="text-[#9A9A9A]">The seed of the last round will show here once a round has finished.</p>
          )}
        </Modal>
      )}
    </>
  );
};
