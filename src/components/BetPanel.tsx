'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BetSlotState, RoundPhase, SlotId, TraderGameEvent } from '@/types/trader';
import { PillTabs, clampBet, formatMoney, MIN_BET, MAX_BET } from './ui';

type PanelTab = 'bet' | 'auto' | 'free';
type CashoutMode = 'x' | 'bars' | 'win';
type AdjustMode = 'reset' | 'increase' | 'decrease';

interface AutoConfig {
  rounds: number;
  cashoutMode: CashoutMode;
  cashoutX: number;
  cashoutBars: number;
  cashoutWin: number;
  stopLoss: number; // 0 = off
  stopProfit: number; // 0 = off
  stopSingleWin: number; // 0 = off
  onWin: { mode: AdjustMode; pct: number };
  onLoss: { mode: AdjustMode; pct: number };
}

interface AutoRun {
  remaining: number;
  baseBet: number;
  startBalance: number;
}

interface BetPanelProps {
  slot: BetSlotState;
  roundId: string;
  roundPhase: RoundPhase;
  currentMultiplier: number;
  balance: number;
  currency: string;
  locked: boolean;
  subscribe: (listener: (event: TraderGameEvent) => void) => () => void;
  onPlaceBet: (slotId: SlotId, amount: number) => void;
  onCashOut: (slotId: SlotId) => void;
  onAmountChange: (slotId: SlotId, amount: number) => void;
  onAutoCashoutChange: (slotId: SlotId, enabled: boolean, multiplier?: number) => void;
}

const DEFAULT_AUTO: AutoConfig = {
  rounds: 10,
  cashoutMode: 'x',
  cashoutX: 2,
  cashoutBars: 5,
  cashoutWin: 10,
  stopLoss: 0,
  stopProfit: 0,
  stopSingleWin: 0,
  onWin: { mode: 'reset', pct: 0 },
  onLoss: { mode: 'reset', pct: 0 },
};

function stepSize(amount: number): number {
  if (amount < 1) return 0.1;
  if (amount < 10) return 1;
  if (amount < 100) return 5;
  return 25;
}

function adjustedBet(current: number, base: number, rule: AutoConfig['onWin']): number {
  if (rule.mode === 'reset') return clampBet(base);
  const factor = rule.mode === 'increase' ? 1 + rule.pct / 100 : 1 - rule.pct / 100;
  return clampBet(current * factor);
}

const NumberField: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  suffix?: string;
  step?: number;
  min?: number;
  placeholder?: string;
}> = ({ label, value, onChange, disabled, suffix, step = 1, min = 0, placeholder }) => {
  // What is being typed. It counts when the player leaves the field, so an empty field stays empty until then.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex items-center justify-between gap-2 text-[11px] text-[#9A9A9A]">
      <span className="truncate">{label}</span>
      <span className="flex items-center gap-1 shrink-0">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          disabled={disabled}
          value={draft ?? (value === 0 && placeholder ? '' : value)}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft === null) return;
            const n = parseFloat(draft);
            if (Number.isFinite(n)) onChange(Math.max(min, n));
            else if (placeholder) onChange(0);
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          className="w-20 h-7 px-2 rounded-lg bg-[#141414] text-white text-right font-semibold tabular-nums outline-none focus:ring-1 focus:ring-[#7C4DFF] disabled:opacity-50"
        />
        {suffix && <span className="w-7 text-[10px]">{suffix}</span>}
      </span>
    </label>
  );
};

function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          disabled={disabled}
          onClick={() => onChange(o.id)}
          className={`flex-1 h-7 px-2 rounded-full text-[11px] font-semibold transition-colors active:scale-95 disabled:opacity-50 ${
            value === o.id ? 'bg-[#3A3A3A] text-white' : 'bg-[#141414] text-[#9A9A9A] hover:text-white'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const ADJUST_OPTIONS: { id: AdjustMode; label: string }[] = [
  { id: 'reset', label: 'Reset' },
  { id: 'increase', label: 'Increase' },
  { id: 'decrease', label: 'Decrease' },
];

export const BetPanel: React.FC<BetPanelProps> = ({
  slot,
  roundId,
  roundPhase,
  currentMultiplier,
  balance,
  currency,
  locked,
  subscribe,
  onPlaceBet,
  onCashOut,
  onAmountChange,
  onAutoCashoutChange,
}) => {
  const [tab, setTab] = useState<PanelTab>('bet');
  const [queued, setQueued] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [autoCfg, setAutoCfg] = useState<AutoConfig>(DEFAULT_AUTO);
  const [autoRun, setAutoRun] = useState<AutoRun | null>(null);

  // Latest values for the event subscription, which is registered once
  const latest = useRef({ queued, autoRun, autoCfg, slot, balance, roundPhase });
  useEffect(() => {
    latest.current = { queued, autoRun, autoCfg, slot, balance, roundPhase };
  });
  const placedForRoundRef = useRef<string | null>(null);
  const handlersRef = useRef({ onPlaceBet, onCashOut, onAmountChange, onAutoCashoutChange });
  useEffect(() => {
    handlersRef.current = { onPlaceBet, onCashOut, onAmountChange, onAutoCashoutChange };
  });

  const slotId = slot.id;

  useEffect(() => {
    const stopAuto = () => {
      setAutoRun(null);
      handlersRef.current.onAutoCashoutChange(slotId, false);
    };

    return subscribe((event) => {
      const L = latest.current;
      const h = handlersRef.current;

      switch (event.type) {
        case 'round_waiting': {
          if (placedForRoundRef.current === event.roundId) return;
          if (L.queued) {
            placedForRoundRef.current = event.roundId;
            setQueued(false);
            h.onPlaceBet(slotId, L.slot.amount);
            return;
          }
          const run = L.autoRun;
          if (!run) return;
          const delta = L.balance - run.startBalance;
          if (
            run.remaining <= 0 ||
            L.slot.amount > L.balance ||
            (L.autoCfg.stopLoss > 0 && -delta >= L.autoCfg.stopLoss) ||
            (L.autoCfg.stopProfit > 0 && delta >= L.autoCfg.stopProfit)
          ) {
            stopAuto();
            return;
          }
          placedForRoundRef.current = event.roundId;
          h.onPlaceBet(slotId, L.slot.amount);
          setAutoRun({ ...run, remaining: run.remaining - 1 });
          return;
        }

        case 'round_step': {
          // Bars-count and win-amount auto cash out (X-reached runs inside the game loop)
          const run = L.autoRun;
          if (!run || L.slot.status !== 'ACTIVE') return;
          const cfg = L.autoCfg;
          if (cfg.cashoutMode === 'bars' && event.stepIndex >= cfg.cashoutBars) h.onCashOut(slotId);
          if (cfg.cashoutMode === 'win' && L.slot.amount * event.multiplier >= cfg.cashoutWin) h.onCashOut(slotId);
          return;
        }

        case 'bet_cashed_out':
        case 'bet_lost': {
          if (event.slotId !== slotId) return;
          const run = L.autoRun;
          if (!run) return;
          const won = event.type === 'bet_cashed_out';
          const rule = won ? L.autoCfg.onWin : L.autoCfg.onLoss;
          h.onAmountChange(slotId, adjustedBet(event.amount, run.baseBet, rule));
          const bigWin = won && L.autoCfg.stopSingleWin > 0 && event.payout >= L.autoCfg.stopSingleWin;
          if (bigWin || run.remaining <= 0) stopAuto();
          return;
        }
      }
    });
  }, [subscribe, slotId]);

  const status = slot.status;
  const betting = roundPhase === 'BETTING';
  const isFreeSlot = status === 'EMPTY' || status === 'CASHED_OUT' || status === 'LOST' || status === 'REJECTED';
  const insufficient = slot.amount > balance;
  const controlsDisabled = locked || queued || autoRun !== null || !isFreeSlot;

  const commitAmount = (value: number) => {
    onAmountChange(slotId, clampBet(value));
    setDraft(null);
  };

  const handleBet = () => {
    if (locked || insufficient) return;
    if (betting && status === 'EMPTY') {
      placedForRoundRef.current = roundId;
      onPlaceBet(slotId, slot.amount);
    } else {
      setQueued(true);
    }
  };

  const startAuto = () => {
    if (locked || autoRun) return;
    const run: AutoRun = { remaining: autoCfg.rounds, baseBet: slot.amount, startBalance: balance };
    onAutoCashoutChange(slotId, autoCfg.cashoutMode === 'x', autoCfg.cashoutX);
    if (betting && status === 'EMPTY' && slot.amount <= balance && autoCfg.rounds > 0) {
      placedForRoundRef.current = roundId;
      onPlaceBet(slotId, slot.amount);
      run.remaining -= 1;
    }
    setAutoRun(run);
  };

  const stopAuto = () => {
    setAutoRun(null);
    onAutoCashoutChange(slotId, false);
  };

  // --- Action button ---
  let action: React.ReactNode;
  const baseBtn =
    'w-full h-full min-h-[76px] rounded-2xl flex flex-col items-center justify-center font-extrabold text-white transition-transform active:scale-95 disabled:active:scale-100';

  if (locked) {
    action = (
      <button type="button" disabled className={`${baseBtn} bg-[#3A3A3A] text-[#9A9A9A]`}>
        <span className="text-lg">CONNECTING</span>
        <span className="text-xs font-semibold opacity-80">Waiting for host</span>
      </button>
    );
  } else if (queued) {
    action = (
      <button type="button" onClick={() => setQueued(false)} className={`${baseBtn} bg-[#E74C3C] hover:brightness-110`}>
        <span className="text-xl">CANCEL</span>
        <span className="text-xs font-semibold opacity-90">Waiting for next round</span>
      </button>
    );
  } else if (status === 'ACTIVE' && roundPhase === 'LIVE') {
    action = (
      <button
        type="button"
        onClick={() => onCashOut(slotId)}
        className={`${baseBtn} bg-[#F7931E] hover:brightness-110 animate-cashout-pulse`}
      >
        <span className="text-xl">CASH OUT</span>
        <span className="text-sm font-bold tabular-nums">
          {formatMoney(slot.amount * currentMultiplier)} {currency}
        </span>
      </button>
    );
  } else if (status === 'CASHOUT_PENDING') {
    action = (
      <button type="button" disabled className={`${baseBtn} bg-[#F7931E]/70`}>
        <span className="text-xl">CASHING OUT</span>
        <span className="text-xs font-semibold opacity-90">Confirming…</span>
      </button>
    );
  } else if (status === 'BET_CHECKING') {
    action = (
      <button type="button" disabled className={`${baseBtn} bg-[#3A3A3A] text-[#9A9A9A]`}>
        <span className="text-lg">PLEASE WAIT</span>
        <span className="text-xs font-semibold opacity-80">Checking your last bet…</span>
      </button>
    );
  } else if (status === 'BET_PENDING' || status === 'ACTIVE') {
    action = (
      <button type="button" disabled className={`${baseBtn} bg-[#E74C3C]/80`}>
        <span className="text-xl">{status === 'BET_PENDING' ? 'PENDING' : 'BET PLACED'}</span>
        <span className="text-xs font-semibold opacity-90">
          {status === 'BET_PENDING' ? 'Confirming bet…' : 'Waiting for round start'}
        </span>
      </button>
    );
  } else {
    action = (
      <button
        type="button"
        onClick={handleBet}
        disabled={insufficient || autoRun !== null}
        className={`${baseBtn} bg-[#28C76F] hover:brightness-110 disabled:bg-[#28C76F]/40`}
      >
        <span className="text-xl">BET</span>
        <span className="text-sm font-bold tabular-nums">
          {autoRun
            ? 'Auto play running'
            : insufficient
            ? 'Insufficient balance'
            : `${formatMoney(slot.amount)} ${currency}`}
        </span>
      </button>
    );
  }

  const stepper = (
    <div className="flex flex-col gap-1.5 w-[46%] min-w-[140px]">
      <div className="flex items-center h-10 rounded-full bg-[#141414] px-1">
        <button
          type="button"
          aria-label="Decrease bet"
          disabled={controlsDisabled || slot.amount <= MIN_BET}
          onClick={() => commitAmount(slot.amount - stepSize(slot.amount - 0.001))}
          className="w-8 h-8 shrink-0 rounded-full bg-[#3A3A3A] text-white text-lg font-bold leading-none active:scale-90 disabled:opacity-40"
        >
          –
        </button>
        <input
          type="text"
          inputMode="decimal"
          aria-label="Bet amount"
          disabled={controlsDisabled}
          value={draft ?? slot.amount.toFixed(2)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft === null) return;
            const n = parseFloat(draft);
            if (Number.isFinite(n)) commitAmount(n);
            else setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          className="flex-1 min-w-0 bg-transparent text-center text-white font-bold tabular-nums outline-none disabled:opacity-60"
        />
        <button
          type="button"
          aria-label="Increase bet"
          disabled={controlsDisabled || slot.amount >= MAX_BET}
          onClick={() => commitAmount(slot.amount + stepSize(slot.amount))}
          className="w-8 h-8 shrink-0 rounded-full bg-[#3A3A3A] text-white text-lg font-bold leading-none active:scale-90 disabled:opacity-40"
        >
          +
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={controlsDisabled}
          onClick={() => commitAmount(slot.amount / 2)}
          className="h-7 rounded-full bg-[#141414] text-xs font-bold text-[#C8C8C8] hover:text-white active:scale-95 disabled:opacity-40"
        >
          /2
        </button>
        <button
          type="button"
          disabled={controlsDisabled}
          onClick={() => commitAmount(Math.min(slot.amount * 2, Math.max(MIN_BET, balance)))}
          className="h-7 rounded-full bg-[#141414] text-xs font-bold text-[#C8C8C8] hover:text-white active:scale-95 disabled:opacity-40"
        >
          x2
        </button>
      </div>
    </div>
  );

  const cfgLocked = autoRun !== null;
  const setCfg = (patch: Partial<AutoConfig>) => setAutoCfg((prev) => ({ ...prev, ...patch }));

  return (
    <div className="bg-[#1E1E1E] rounded-2xl p-3 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <PillTabs<PanelTab>
          className="flex-1 max-w-[260px] mx-auto"
          tabs={[
            { id: 'bet', label: 'Bet' },
            { id: 'auto', label: 'Auto' },
            { id: 'free', label: 'Free Bet' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {autoRun && (
          <button
            type="button"
            onClick={stopAuto}
            title="Stop auto play"
            className="shrink-0 h-7 px-2.5 rounded-full bg-[#7C4DFF] text-white text-[11px] font-bold tabular-nums active:scale-95 flex items-center gap-1.5"
          >
            <span className="w-2 h-2 rounded-sm bg-white" />
            {autoRun.remaining} left
          </button>
        )}
      </div>

      {tab === 'free' ? (
        <div className="min-h-[76px] rounded-2xl bg-[#262626] flex flex-col items-center justify-center text-center px-4">
          <span className="text-sm font-semibold text-white">No free bets available</span>
          <span className="text-[11px] text-[#9A9A9A]">Free bets you receive will show up here.</span>
        </div>
      ) : (
        <div className="flex items-stretch gap-3">
          {stepper}
          <div className="flex-1">{action}</div>
        </div>
      )}

      {tab === 'auto' && (
        <div className="rounded-xl bg-[#262626] p-3 flex flex-col gap-2.5">
          <NumberField
            label="Number of rounds"
            value={autoCfg.rounds}
            min={1}
            disabled={cfgLocked}
            onChange={(v) => setCfg({ rounds: Math.max(1, Math.floor(v)) })}
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] text-[#9A9A9A]">Auto cash out</span>
            <Segmented<CashoutMode>
              options={[
                { id: 'x', label: 'X reached' },
                { id: 'bars', label: 'Bars count' },
                { id: 'win', label: 'Win amount' },
              ]}
              value={autoCfg.cashoutMode}
              onChange={(m) => setCfg({ cashoutMode: m })}
              disabled={cfgLocked}
            />
            {autoCfg.cashoutMode === 'x' && (
              <NumberField label="Cash out at" suffix="x" step={0.1} min={1.05} value={autoCfg.cashoutX} disabled={cfgLocked} onChange={(v) => setCfg({ cashoutX: Math.max(1.05, v) })} />
            )}
            {autoCfg.cashoutMode === 'bars' && (
              <NumberField label="Cash out after" suffix="bars" min={1} value={autoCfg.cashoutBars} disabled={cfgLocked} onChange={(v) => setCfg({ cashoutBars: Math.max(1, Math.floor(v)) })} />
            )}
            {autoCfg.cashoutMode === 'win' && (
              <NumberField label="Cash out when win ≥" suffix={currency} step={0.5} min={0.1} value={autoCfg.cashoutWin} disabled={cfgLocked} onChange={(v) => setCfg({ cashoutWin: v })} />
            )}
          </div>

          <div className="flex flex-col gap-1.5 pt-1 border-t border-white/5">
            <span className="text-[11px] text-[#9A9A9A]">Stop if (empty = off)</span>
            <NumberField label="Balance decreases by" suffix={currency} placeholder="off" value={autoCfg.stopLoss} disabled={cfgLocked} onChange={(v) => setCfg({ stopLoss: v })} />
            <NumberField label="Balance increases by" suffix={currency} placeholder="off" value={autoCfg.stopProfit} disabled={cfgLocked} onChange={(v) => setCfg({ stopProfit: v })} />
            <NumberField label="Single win exceeds" suffix={currency} placeholder="off" value={autoCfg.stopSingleWin} disabled={cfgLocked} onChange={(v) => setCfg({ stopSingleWin: v })} />
          </div>

          {(['onWin', 'onLoss'] as const).map((key) => (
            <div key={key} className="flex flex-col gap-1.5 pt-1 border-t border-white/5">
              <span className="text-[11px] text-[#9A9A9A]">{key === 'onWin' ? 'On win' : 'On loss'}</span>
              <Segmented<AdjustMode>
                options={ADJUST_OPTIONS}
                value={autoCfg[key].mode}
                onChange={(mode) => setCfg({ [key]: { ...autoCfg[key], mode } })}
                disabled={cfgLocked}
              />
              {autoCfg[key].mode !== 'reset' && (
                <NumberField
                  label={autoCfg[key].mode === 'increase' ? 'Increase bet by' : 'Decrease bet by'}
                  suffix="%"
                  value={autoCfg[key].pct}
                  disabled={cfgLocked}
                  onChange={(pct) => setCfg({ [key]: { ...autoCfg[key], pct: Math.min(autoCfg[key].mode === 'decrease' ? 99 : 1000, pct) } })}
                />
              )}
            </div>
          ))}

          {autoRun ? (
            <button
              type="button"
              onClick={stopAuto}
              className="h-10 rounded-full bg-[#E74C3C] text-white text-sm font-extrabold active:scale-95 tabular-nums"
            >
              STOP AUTO · {autoRun.remaining} rounds left
            </button>
          ) : (
            <button
              type="button"
              onClick={startAuto}
              disabled={locked || !isFreeSlot || queued}
              className="h-10 rounded-full bg-[#7C4DFF] text-white text-sm font-extrabold active:scale-95 disabled:opacity-40"
            >
              START AUTO PLAY
            </button>
          )}
        </div>
      )}
    </div>
  );
};
