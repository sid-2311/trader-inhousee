'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  RoundPhase,
  SlotId,
  BetSlotState,
  HistoryItem,
  SimulatedTrader,
  TrajectoryPoint,
  TraderEconomics,
  BetadrixInboundMessage,
  TraderOutboundMessage,
  TraderGameEvent,
} from '@/types/trader';
import { isAllowedOrigin, getSafeTargetOrigin, validateHouseEdge, validateEconomicsVersion } from '@/lib/security';
import { soundManager } from '@/lib/sound';
import { TraderRoundEngine } from '@/lib/traderEngine';
import { isLive, liveCall, LiveError, startLiveSession } from '@/lib/vortex';
import { clampBet, setBetLimits } from '@/components/ui';

const STANDALONE_INITIAL_BALANCE = 1250.0;
const STORAGE_STANDALONE_BALANCE = 'trader_standalone_balance';
const STORAGE_STANDALONE_HISTORY = 'trader_standalone_history';
export const BETTING_COUNTDOWN_SECONDS = 5;
// One bar per step; each step is split into DOTS_PER_STEP decision-timer dots
export const STEP_SECONDS = 1.0;
export const DOTS_PER_STEP = 5;

const MOCK_NAMES = [
  'Alex_M', 'Ryan_K', 'Sam_T', 'Elena_R', 'Marcus_B',
  'David_L', 'Chloe_S', 'Leo_V', 'Sophia_P', 'Lucas_D'
];

interface LivePosition {
  slot: SlotId;
  status: 'active' | 'cashed' | 'lost';
  amount: number;
  multiplier: number | null;
  payout: number | null;
}

interface LiveTick {
  phase: 'live' | 'crashed';
  step?: number;
  steps: number[];
  crash: number | null;
  positions: LivePosition[];
  balance: number;
}

/** How often the chart asks the server for the latest bar during real play. */
const LIVE_TICK_MS = 300;
/** Wait before asking again when a launch or a bet got no answer. */
const LIVE_RETRY_MS = 2000;
const retryPause = () => new Promise((resolve) => setTimeout(resolve, LIVE_RETRY_MS));
/** How long a message stays: enough to read the longest one twice. */
const LIVE_ERROR_MS = 7000;
/** A player who comes back to the page gets a fresh balance, at most this often. */
const BALANCE_EVERY_MS = 5000;

export interface UseTraderGameOptions {
  forceEmbedded?: boolean;
}

export function useTraderGame(options?: UseTraderGameOptions) {
  // Mode detection
  const [isEmbedded, setIsEmbedded] = useState<boolean>(false);
  const [detectedHostOrigin, setDetectedHostOrigin] = useState<string | null>(null);

  // Authoritative Round State
  const [roundId, setRoundId] = useState<string>('round_init');
  const [roundPhase, setRoundPhase] = useState<RoundPhase>('BETTING');
  const [countdown, setCountdown] = useState<number>(BETTING_COUNTDOWN_SECONDS);
  const [currentMultiplier, setCurrentMultiplier] = useState<number>(1.0);
  const [finalMultiplier, setFinalMultiplier] = useState<number | null>(null);
  const [trajectory, setTrajectory] = useState<TrajectoryPoint[]>([{ t: 0, multiplier: 1.0 }]);
  const [stepDotsLeft, setStepDotsLeft] = useState<number>(DOTS_PER_STEP);
  const [playerName, setPlayerName] = useState<string | null>(null);
  // Seed of the last finished round only: revealing a live round's seed would reveal its crash point
  const [lastRoundFairness, setLastRoundFairness] = useState<{
    roundId: string;
    seed: string;
    crashMultiplier: number;
    houseEdge: number;
  } | null>(null);

  // Authoritative Wallet & Balance
  const [balance, setBalance] = useState<number>(
    options?.forceEmbedded ? 0 : STANDALONE_INITIAL_BALANCE
  );
  const [currency, setCurrency] = useState<string>('USD');
  const [isInitialized, setIsInitialized] = useState<boolean>(!options?.forceEmbedded);

  // History & Simulated Live Bets
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [simulatedTraders, setSimulatedTraders] = useState<SimulatedTrader[]>([]);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);

  // Two Independent Betting Slots
  const [slot1, setSlot1] = useState<BetSlotState>({
    id: 'slot1',
    label: 'BET 1',
    amount: 1.0,
    status: 'EMPTY',
    requestId: null,
    transactionId: null,
    roundId: null,
    autoCashoutEnabled: false,
    autoCashoutMultiplier: 2.0,
  });

  const [slot2, setSlot2] = useState<BetSlotState>({
    id: 'slot2',
    label: 'BET 2',
    amount: 1.0,
    status: 'EMPTY',
    requestId: null,
    transactionId: null,
    roundId: null,
    autoCashoutEnabled: false,
    autoCashoutMultiplier: 2.0,
  });

  // Economics Configuration (snapshot per round, updated for subsequent rounds)
  const [economics, setEconomics] = useState<TraderEconomics>({ houseEdge: 4.00, version: 1 });
  const currentEconomicsRef = useRef<TraderEconomics>({ houseEdge: 4.00, version: 1 });
  const nextEconomicsRef = useRef<TraderEconomics>({ houseEdge: 4.00, version: 1 });

  // Synchronous State References (Guarantees zero race conditions)
  const roundIdRef = useRef<string>('round_init');
  const phaseRef = useRef<RoundPhase>('BETTING');
  const currentMultiplierRef = useRef<number>(1.0);
  const balanceRef = useRef<number>(options?.forceEmbedded ? 0 : STANDALONE_INITIAL_BALANCE);
  const isEmbeddedRef = useRef<boolean>(!!options?.forceEmbedded);
  const isInitializedRef = useRef<boolean>(!options?.forceEmbedded);
  const detectedOriginRef = useRef<string | null>(null);
  const engineRef = useRef<TraderRoundEngine | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cooldownTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roundStartTimeRef = useRef<number>(0);
  const stepCountRef = useRef<number>(0);

  // Real play: the server holds the market, so the chart shows only bars that have happened.
  const liveRef = useRef<boolean>(false);
  const liveRoundRef = useRef<string | null>(null);
  const livePendingRef = useRef<Set<Promise<unknown>>>(new Set());
  const liveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const limitsRef = useRef<{ min: number; max: number }>({ min: 0.1, max: 500 });
  const [liveError, setLiveError] = useState<string | null>(null);
  const liveErrorTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Counts the balances shown and asked for, so an answer that comes too late is not used
  const balanceTurnRef = useRef<number>(0);
  const balanceWantedRef = useRef<boolean>(false);
  const balanceAskedAtRef = useRef<number>(0);

  const slot1Ref = useRef<BetSlotState>(slot1);
  const slot2Ref = useRef<BetSlotState>(slot2);
  const cashOutRef = useRef<(slotId: SlotId) => void>(() => {});
  // Real play: true when the server has started this round, false when it refused to
  const launchedRef = useRef<Promise<boolean>>(Promise.resolve(false));

  // UI event bus (round_waiting, round_step, round_crash, bet_placed, bet_cashed_out, bet_lost)
  const listenersRef = useRef<Set<(event: TraderGameEvent) => void>>(new Set());
  const emit = useCallback((event: TraderGameEvent) => {
    listenersRef.current.forEach((listener) => {
      try {
        listener(event);
      } catch (err) {
        console.error('[Trader] event listener error:', err);
      }
    });
  }, []);
  const subscribe = useCallback((listener: (event: TraderGameEvent) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  // Synchronize slot refs
  useEffect(() => {
    slot1Ref.current = slot1;
  }, [slot1]);

  useEffect(() => {
    slot2Ref.current = slot2;
  }, [slot2]);

  // Transaction Ledger & Idempotency Registries
  // Pending entries survive slot resets so a late BETADRiX_BET_ACCEPTED can still be refunded
  const pendingRequestsRef = useRef<Map<string, { roundId: string; slotId: SlotId; amount: number }>>(new Map());
  const activeWagersRef = useRef<Map<string, { roundId: string; slotId: SlotId; amount: number }>>(new Map());
  const settledRequestsRef = useRef<Set<string>>(new Set());

  // PostMessage Dispatcher
  const postToHost = useCallback((msg: TraderOutboundMessage) => {
    if (liveRef.current || typeof window === 'undefined' || !window.parent || window.parent === window) {
      return;
    }
    const targetOrigin = getSafeTargetOrigin(detectedOriginRef.current);
    try {
      window.parent.postMessage(msg, targetOrigin);
    } catch (err) {
      console.error('[Trader] postMessage error:', err);
    }
  }, []);

  // Update round phase
  const setPhase = useCallback((phase: RoundPhase) => {
    phaseRef.current = phase;
    setRoundPhase(phase);
  }, []);

  // Generate simulated players for the round
  const createSimulatedTraders = useCallback((): SimulatedTrader[] => {
    // Made-up players are for the demo only; real play never shows them.
    if (liveRef.current) return [];
    const count = 5 + Math.floor(Math.random() * 4);
    const shuffled = [...MOCK_NAMES].sort(() => Math.random() - 0.5).slice(0, count);

    return shuffled.map((name, i) => {
      const bet = [0.1, 0.5, 1.0, 2.0, 5.0, 10.0, 25.0][Math.floor(Math.random() * 7)];
      const target = Number((1.15 + Math.random() * 3.5).toFixed(2));
      return {
        id: `sim_${i}_${Date.now()}`,
        name,
        bet,
        targetMultiplier: target,
        status: 'TRADING',
      };
    });
  }, []);

  // Stop every round timer (countdown, live loop, post-crash cooldown)
  const clearRoundTimers = useCallback(() => {
    if (countdownIntervalRef.current !== null) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (cooldownTimeoutRef.current !== null) {
      clearTimeout(cooldownTimeoutRef.current);
      cooldownTimeoutRef.current = null;
    }
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (liveTimerRef.current !== null) {
      clearInterval(liveTimerRef.current);
      liveTimerRef.current = null;
    }
  }, []);

  // Clean all timers on unmount
  useEffect(() => clearRoundTimers, [clearRoundTimers]);

  // Shows a message for a while. Shown again it stays longer, and until the game is connected it stays for good.
  const showLiveError = useCallback((message: string | null) => {
    clearTimeout(liveErrorTimerRef.current);
    setLiveError(message);
    if (message && isInitializedRef.current) liveErrorTimerRef.current = setTimeout(() => setLiveError(null), LIVE_ERROR_MS);
  }, []);

  // Real play: a balance the server sent
  const showBalance = useCallback((value: number) => {
    balanceTurnRef.current += 1;
    balanceRef.current = value;
    setBalance(value);
  }, []);

  // Real play: asks what the player really has. Without an answer the balance on screen stays.
  const askBalance = useCallback(async () => {
    const turn = ++balanceTurnRef.current;
    balanceAskedAtRef.current = Date.now();
    try {
      const r = await liveCall<{ balance: number }>('/play/balance');
      if (turn === balanceTurnRef.current) showBalance(r.balance);
    } catch {}
  }, [showBalance]);

  // Asks once for a player who came back, but not while a bet is on its way or its market runs
  const askWantedBalance = useCallback(() => {
    const running = liveRoundRef.current !== null && phaseRef.current !== 'BETTING';
    if (!balanceWantedRef.current || running || livePendingRef.current.size > 0) return;
    balanceWantedRef.current = false;
    void askBalance();
  }, [askBalance]);

  // The player may have paid in at the casino in the meantime
  useEffect(() => {
    const onReturn = () => {
      if (!liveRef.current || !isInitializedRef.current || document.hidden) return;
      if (Date.now() - balanceAskedAtRef.current < BALANCE_EVERY_MS) return;
      balanceWantedRef.current = true;
      askWantedBalance();
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [askWantedBalance]);

  // Empty the slots and begin the next betting round
  const finishRound = useCallback(() => {
    setPhase('SETTLED');
    engineRef.current?.settle();

    // Guarantee all active wagers from this round are 0
    activeWagersRef.current.clear();

    // Reset slots to EMPTY for next round (refs too, so round_waiting listeners can bet at once)
    const resetSlot = (prev: BetSlotState): BetSlotState => ({
      ...prev,
      status: 'EMPTY',
      requestId: null,
      transactionId: null,
      roundId: null,
      cashedMultiplier: undefined,
      payout: undefined,
    });
    slot1Ref.current = resetSlot(slot1Ref.current);
    slot2Ref.current = resetSlot(slot2Ref.current);
    setSlot1(resetSlot);
    setSlot2(resetSlot);

    askWantedBalance();
    initNewRound();
  }, [askWantedBalance, setPhase]);

  // Handle market crash event (authoritative atomic execution)
  // resultMultiplier is the last bar shown before the crash; it is what the history strip displays
  const handleMarketCrash = useCallback((crashMultiplier: number, resultMultiplier: number) => {
    // ATOMIC CHECK: Must strictly be LIVE
    if (phaseRef.current !== 'LIVE') return;

    setPhase('CRASHED');
    soundManager.playCrash();
    setFinalMultiplier(crashMultiplier);

    const finishedEngine = engineRef.current;
    if (finishedEngine && !liveRef.current) {
      setLastRoundFairness({
        roundId: finishedEngine.getRoundId(),
        seed: finishedEngine.getSeed(),
        crashMultiplier: finishedEngine.getCrashMultiplier(),
        houseEdge: finishedEngine.getHouseEdge(),
      });
    }

    const activeRound = roundIdRef.current;

    // Add ONE history entry per round
    const histItem: HistoryItem = {
      id: `${activeRound}_${Date.now()}`,
      roundId: activeRound,
      multiplier: resultMultiplier,
      timestamp: Date.now(),
    };

    // In real play a round without a bet is only a display, so it is not a result
    if (!liveRef.current || liveRoundRef.current) setHistory((prev) => {
      const next = [histItem, ...prev.slice(0, 29)];
      if (!isEmbeddedRef.current) {
        try {
          localStorage.setItem(STORAGE_STANDALONE_HISTORY, JSON.stringify(next));
        } catch {}
      }
      return next;
    });

    // Settle Slot 1: If ACTIVE, it is LOST
    const s1 = slot1Ref.current;
    if (s1.status === 'ACTIVE' && s1.requestId) {
      s1.status = 'LOST';
      setSlot1((prev) => ({ ...prev, status: 'LOST' }));
      emit({ type: 'bet_lost', roundId: activeRound, slotId: 'slot1', amount: s1.amount });

      if (isEmbeddedRef.current && !settledRequestsRef.current.has(s1.requestId)) {
        settledRequestsRef.current.add(s1.requestId);
        activeWagersRef.current.delete(s1.requestId);

        postToHost({
          type: 'TRADER_RESULT',
          gameId: 'trader',
          requestId: s1.requestId,
          roundId: activeRound,
          slotId: 'slot1',
          outcome: 'CRASH',
          multiplier: crashMultiplier,
          betAmount: s1.amount,
          payout: 0,
        });
      } else {
        settledRequestsRef.current.add(s1.requestId);
        activeWagersRef.current.delete(s1.requestId);
      }
    }

    // Settle Slot 2: If ACTIVE, it is LOST
    const s2 = slot2Ref.current;
    if (s2.status === 'ACTIVE' && s2.requestId) {
      s2.status = 'LOST';
      setSlot2((prev) => ({ ...prev, status: 'LOST' }));
      emit({ type: 'bet_lost', roundId: activeRound, slotId: 'slot2', amount: s2.amount });

      if (isEmbeddedRef.current && !settledRequestsRef.current.has(s2.requestId)) {
        settledRequestsRef.current.add(s2.requestId);
        activeWagersRef.current.delete(s2.requestId);

        postToHost({
          type: 'TRADER_RESULT',
          gameId: 'trader',
          requestId: s2.requestId,
          roundId: activeRound,
          slotId: 'slot2',
          outcome: 'CRASH',
          multiplier: crashMultiplier,
          betAmount: s2.amount,
          payout: 0,
        });
      } else {
        settledRequestsRef.current.add(s2.requestId);
        activeWagersRef.current.delete(s2.requestId);
      }
    }

    // Update simulated players: any still TRADING are now LOST
    setSimulatedTraders((prev) =>
      prev.map((bot) => (bot.status === 'TRADING' ? { ...bot, status: 'LOST' } : bot))
    );

    emit({ type: 'round_crash', roundId: activeRound, crashMultiplier, resultMultiplier });

    // Cooldown and reset to next betting round
    cooldownTimeoutRef.current = setTimeout(() => {
      cooldownTimeoutRef.current = null;
      finishRound();
    }, 2500);
  }, [emit, finishRound, postToHost, setPhase]);

  // Main simulation tick loop during live round
  const startSimulationLoop = useCallback(() => {
    roundStartTimeRef.current = performance.now();

    const loop = (now: number) => {
      const engine = engineRef.current;
      if (phaseRef.current !== 'LIVE' || !engine) return;

      const elapsedSeconds = (now - roundStartTimeRef.current) / 1000;
      const { state, crashedJustNow } = engine.tickTo(elapsedSeconds);

      // Per-step decision timer: dots empty one by one until the next bar appears
      const stepFraction = (elapsedSeconds % STEP_SECONDS) / STEP_SECONDS;
      setStepDotsLeft(Math.max(1, DOTS_PER_STEP - Math.floor(stepFraction * DOTS_PER_STEP)));

      // Check crash condition
      if (crashedJustNow || state.phase === 'CRASHED') {
        const lastStep = state.trajectory.length > 1 ? state.trajectory[state.trajectory.length - 1].multiplier : null;
        currentMultiplierRef.current = state.crashMultiplier;
        setCurrentMultiplier(state.crashMultiplier);
        handleMarketCrash(state.crashMultiplier, lastStep ?? state.crashMultiplier);
        return;
      }

      const stepCount = state.trajectory.length - 1;
      if (stepCount !== stepCountRef.current) {
        // A new bar was added: this is the only moment the live multiplier changes
        stepCountRef.current = stepCount;
        const mult = state.currentMultiplier;

        currentMultiplierRef.current = mult;
        setCurrentMultiplier(mult);
        setTrajectory(state.trajectory);

        soundManager.playTick(mult);
        emit({ type: 'round_step', roundId: roundIdRef.current, stepIndex: stepCount, multiplier: mult });

        // Auto-cashout checks (trigger ONCE per slot)
        const s1 = slot1Ref.current;
        if (s1.status === 'ACTIVE' && s1.autoCashoutEnabled && mult >= s1.autoCashoutMultiplier) {
          cashOutRef.current('slot1');
        }

        const s2 = slot2Ref.current;
        if (s2.status === 'ACTIVE' && s2.autoCashoutEnabled && mult >= s2.autoCashoutMultiplier) {
          cashOutRef.current('slot2');
        }

        // Check simulated traders cashing out
        setSimulatedTraders((prev) =>
          prev.map((bot) => {
            if (bot.status === 'TRADING' && mult >= bot.targetMultiplier) {
              return {
                ...bot,
                status: 'CASHED',
                cashedMultiplier: mult,
                winAmount: Number((bot.bet * mult).toFixed(2)),
              };
            }
            return bot;
          })
        );
      }

      animationFrameRef.current = requestAnimationFrame(loop);
    };

    animationFrameRef.current = requestAnimationFrame(loop);
  }, [emit, handleMarketCrash]);

  // Real play: a bet the server has settled, by a cash out here or automatically there
  const markCashedOut = useCallback(
    (slotId: SlotId, position: LivePosition) => {
      const multiplier = position.multiplier ?? 0;
      const payout = position.payout ?? 0;
      const ref = slotId === 'slot1' ? slot1Ref : slot2Ref;
      ref.current.status = 'CASHED_OUT';
      const update = (prev: BetSlotState): BetSlotState => ({ ...prev, status: 'CASHED_OUT', cashedMultiplier: multiplier, payout });
      if (slotId === 'slot1') setSlot1(update);
      else setSlot2(update);
      soundManager.playCashout();
      emit({ type: 'bet_cashed_out', roundId: roundIdRef.current, slotId, amount: position.amount, multiplier, payout });
    },
    [emit]
  );

  // Real play: follow the server's market until it ends
  const startLiveLoop = useCallback(
    (serverRound: string) => {
      const startedAt = performance.now();
      let busy = false;
      let failed = false;
      let lastBar = 1;

      const timer = setInterval(async () => {
        const elapsedSeconds = (performance.now() - startedAt) / 1000;
        const stepFraction = (elapsedSeconds % STEP_SECONDS) / STEP_SECONDS;
        setStepDotsLeft(Math.max(1, DOTS_PER_STEP - Math.floor(stepFraction * DOTS_PER_STEP)));

        if (busy) return;
        busy = true;
        try {
          const tick = await liveCall<LiveTick>('/play/trader/tick', { roundId: serverRound });
          if (phaseRef.current !== 'LIVE' || liveTimerRef.current !== timer) return;
          if (failed) showLiveError(null);
          failed = false;

          showBalance(tick.balance);
          for (const position of tick.positions) {
            const slot = position.slot === 'slot1' ? slot1Ref.current : slot2Ref.current;
            // The round is over, so there is nothing to wait for: the server's result counts.
            if (tick.phase === 'crashed' && slot.status === 'CASHOUT_PENDING') slot.status = 'ACTIVE';
            if (position.status === 'cashed' && slot.status === 'ACTIVE') markCashedOut(position.slot, position);
          }

          const stepCount = tick.steps.length - 1;
          if (stepCount !== stepCountRef.current && tick.phase === 'live') {
            stepCountRef.current = stepCount;
            lastBar = tick.steps[stepCount];
            currentMultiplierRef.current = lastBar;
            setCurrentMultiplier(lastBar);
            setTrajectory(tick.steps.map((multiplier, k) => ({ t: k * STEP_SECONDS, multiplier })));
            soundManager.playTick(lastBar);
            emit({ type: 'round_step', roundId: roundIdRef.current, stepIndex: stepCount, multiplier: lastBar });
          }

          if (tick.phase === 'crashed') {
            clearInterval(timer);
            liveTimerRef.current = null;
            const crash = tick.crash ?? lastBar;
            currentMultiplierRef.current = crash;
            setCurrentMultiplier(crash);
            handleMarketCrash(crash, crash);
            liveRoundRef.current = null;
          }
        } catch (err) {
          if (liveTimerRef.current !== timer) return;
          showLiveError((err as Error).message);
          failed = true;
          if (err instanceof LiveError && err.refused) {
            // The server is done with this round or this game, so waiting for a crash would never end.
            clearInterval(timer);
            liveTimerRef.current = null;
            liveRoundRef.current = null;
            finishRound();
          }
        } finally {
          busy = false;
        }
      }, LIVE_TICK_MS);
      liveTimerRef.current = timer;
    },
    [emit, finishRound, handleMarketCrash, markCashedOut, showBalance, showLiveError]
  );

  // Launch the live round
  const launchLiveRound = useCallback(async () => {
    let launched: (ok: boolean) => void = () => {};
    launchedRef.current = new Promise((resolve) => { launched = resolve; });
    setPhase('LIVE');
    if (liveRef.current) {
      // Bets still on their way to the server, or being taken back from it, belong to this round.
      await Promise.all(livePendingRef.current);
      const serverRound = liveRoundRef.current;
      if (serverRound) {
        for (let failed = false; ; failed = true) {
          try {
            await liveCall('/play/trader/launch', { roundId: serverRound });
            launched(true);
            if (failed) showLiveError(null);
            break;
          } catch (err) {
            showLiveError((err as Error).message);
            if (err instanceof LiveError && err.refused) {
              // The round is cancelled and the server returns its bets.
              launched(false);
              liveRoundRef.current = null;
              finishRound();
              void askBalance();
              return;
            }
            // No answer: asking again is safe, and the bets wait for it.
            await retryPause();
          }
        }
        startLiveLoop(serverRound);
        return;
      }
    }
    // Nobody has a bet in this round: the chart is only a display.
    if (engineRef.current) {
      engineRef.current.startLive();
    }
    startSimulationLoop();
  }, [askBalance, finishRound, setPhase, showLiveError, startSimulationLoop, startLiveLoop]);

  // Initialize a completely new round with clean roundId and economics snapshot
  const initNewRound = useCallback((overrideEconomics?: TraderEconomics) => {
    // Only one round may ever be driving timers
    clearRoundTimers();

    const econ = overrideEconomics || nextEconomicsRef.current;
    currentEconomicsRef.current = econ;
    setEconomics(econ);

    const engine = new TraderRoundEngine({
      houseEdge: econ.houseEdge,
      economicsVersion: econ.version,
      stepSeconds: STEP_SECONDS,
    });
    engineRef.current = engine;
    engine.startBetting();

    const newRoundId = engine.getRoundId();
    roundIdRef.current = newRoundId;
    setRoundId(newRoundId);

    setFinalMultiplier(null);
    setCurrentMultiplier(1.0);
    currentMultiplierRef.current = 1.0;
    setTrajectory([{ t: 0, multiplier: 1.0 }]);
    stepCountRef.current = 0;
    setStepDotsLeft(DOTS_PER_STEP);
    setSimulatedTraders(createSimulatedTraders());

    setPhase('BETTING');

    let remaining = BETTING_COUNTDOWN_SECONDS;
    setCountdown(remaining);
    emit({ type: 'round_waiting', roundId: newRoundId, countdown: remaining });

    const interval = setInterval(() => {
      remaining -= 1;
      setCountdown(remaining);
      if (remaining > 0) emit({ type: 'round_waiting', roundId: newRoundId, countdown: remaining });

      if (remaining <= 0) {
        clearInterval(interval);
        if (countdownIntervalRef.current === interval) countdownIntervalRef.current = null;
        if (phaseRef.current === 'BETTING') {
          launchLiveRound();
        }
      }
    }, 1000);
    countdownIntervalRef.current = interval;
  }, [clearRoundTimers, createSimulatedTraders, emit, launchLiveRound, setPhase]);

  // Initialize on mount
  useEffect(() => {
    const embedded =
      options?.forceEmbedded ?? (typeof window !== 'undefined' && window.parent !== window);
    setIsEmbedded(embedded);
    isEmbeddedRef.current = embedded;
    setSoundMuted(soundManager.isMuted());

    if (isLive()) {
      liveRef.current = true;
      setIsEmbedded(true);
      isEmbeddedRef.current = true;
      setBalance(0);
      balanceRef.current = 0;
      setIsInitialized(false);
      isInitializedRef.current = false;
      startLiveSession()
        .then((s) => {
          limitsRef.current = { min: s.game.minBet, max: s.game.maxBet };
          setBetLimits(s.game.minBet, s.game.maxBet);
          const withinLimits = (prev: BetSlotState): BetSlotState => ({ ...prev, amount: clampBet(prev.amount) });
          setSlot1(withinLimits);
          setSlot2(withinLimits);
          showBalance(s.balance);
          setCurrency(s.currency);
          setPlayerName(s.player.username);
          const econ: TraderEconomics = { houseEdge: Number((100 - s.game.rtp).toFixed(2)), version: 1 };
          currentEconomicsRef.current = econ;
          nextEconomicsRef.current = econ;
          setEconomics(econ);
          setIsInitialized(true);
          isInitializedRef.current = true;
        })
        .catch((err: Error) => showLiveError(err.message));
      initNewRound();
      return clearRoundTimers;
    }

    if (embedded) {
      // In embedded mode, balance is NOT loaded from localStorage and defaults to 0 until BETADRiX_TRADER_INIT
      setBalance(0);
      balanceRef.current = 0;
      setIsInitialized(false);
      isInitializedRef.current = false;

      const sendReady = () => {
        postToHost({
          type: 'TRADER_READY',
          game: 'trader',
          gameId: 'trader',
        });
      };

      sendReady();

      const readyInterval = setInterval(() => {
        if (!isInitializedRef.current) {
          sendReady();
        } else {
          clearInterval(readyInterval);
        }
      }, 1000);

      initNewRound();
      return () => {
        clearInterval(readyInterval);
        clearRoundTimers();
      };
    } else {
      setIsInitialized(true);
      isInitializedRef.current = true;
      // Standalone mode: load saved local balance
      try {
        const savedBal = localStorage.getItem(STORAGE_STANDALONE_BALANCE);
        if (savedBal !== null && !isNaN(Number(savedBal))) {
          const parsed = Number(savedBal);
          setBalance(parsed);
          balanceRef.current = parsed;
        }
        const savedHist = localStorage.getItem(STORAGE_STANDALONE_HISTORY);
        if (savedHist) {
          setHistory(JSON.parse(savedHist));
        }
      } catch {}

      initNewRound();
      return clearRoundTimers;
    }
  }, [clearRoundTimers, initNewRound, options?.forceEmbedded, postToHost, showBalance, showLiveError]);

  // Keep balanceRef updated
  useEffect(() => {
    balanceRef.current = balance;
  }, [balance]);

  // Reset standalone demo balance
  const resetStandaloneBalance = useCallback(() => {
    if (isEmbeddedRef.current) return;
    const defaultBal = STANDALONE_INITIAL_BALANCE;
    setBalance(defaultBal);
    balanceRef.current = defaultBal;
    try {
      localStorage.setItem(STORAGE_STANDALONE_BALANCE, String(defaultBal));
    } catch {}
    soundManager.playClick();
  }, []);

  // Toggle sound
  const toggleSound = useCallback(() => {
    const muted = soundManager.toggleMute();
    setSoundMuted(muted);
  }, []);

  // Real play: this slot has no bet at the server, so it can bet again
  const freeSlot = useCallback((slotId: SlotId) => {
    const update = (prev: BetSlotState): BetSlotState => ({ ...prev, status: 'EMPTY', requestId: null });
    const ref = slotId === 'slot1' ? slot1Ref : slot2Ref;
    ref.current = update(ref.current);
    if (slotId === 'slot1') setSlot1(update);
    else setSlot2(update);
  }, []);

  // Real play: the answer to a bet got lost, so the server may hold it. Asks for it back until the server has answered.
  const takeBackBet = useCallback(
    async (slotId: SlotId) => {
      for (;;) {
        await retryPause();
        const roundBefore = liveRoundRef.current;
        try {
          const r = await liveCall<{ balance: number; roundOpen: boolean }>('/play/trader/cancel', { slot: slotId });
          showBalance(r.balance);
          // A round the other slot opened while this answer was on its way is still open.
          if (!r.roundOpen && roundBefore && liveRoundRef.current === roundBefore) {
            liveRoundRef.current = null;
            freeSlot(slotId === 'slot1' ? 'slot2' : 'slot1');
            void askBalance(); // the other bet may still be on its way back
            showLiveError('This round was cancelled and your bets went back. You can bet again.');
          } else {
            showLiveError('Your last bet was cancelled. You can bet again.');
          }
          return;
        } catch (err) {
          showLiveError((err as Error).message);
          // The game is closed for this player. The server returns bets that have not started.
          if (err instanceof LiveError && err.status === 401) return;
        }
      }
    },
    [askBalance, freeSlot, showBalance, showLiveError]
  );

  // User Action: Place Bet for Slot 1 or Slot 2
  const placeBet = useCallback(
    (slotId: SlotId, amount: number) => {
      // 1. MUST be in BETTING phase
      if (phaseRef.current !== 'BETTING') return;

      // In embedded mode, betting is strictly locked until initialized by BETADRiX
      if (isEmbeddedRef.current && !isInitializedRef.current) return;

      const slot = slotId === 'slot1' ? slot1Ref.current : slot2Ref.current;
      // 2. MUST be EMPTY (prevent duplicate click/bet)
      if (slot.status !== 'EMPTY') return;

      // 3. Validate Amount
      if (typeof amount !== 'number' || isNaN(amount) || !isFinite(amount) || amount <= 0) {
        return;
      }
      const roundedAmount = Number(amount.toFixed(2));
      if (roundedAmount < limitsRef.current.min || roundedAmount > limitsRef.current.max) {
        if (liveRef.current) showLiveError(`Bets are ${limitsRef.current.min} to ${limitsRef.current.max}.`);
        return;
      }

      // Validate against current balance
      if (roundedAmount > balanceRef.current) {
        return;
      }

      const activeRound = roundIdRef.current;
      const requestId = `${activeRound}_${slotId}_req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const transactionId = `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

      if (pendingRequestsRef.current.has(requestId) || activeWagersRef.current.has(requestId)) {
        return;
      }

      pendingRequestsRef.current.set(requestId, { roundId: activeRound, slotId, amount: roundedAmount });
      soundManager.playClick();

      const updateSlot = (updater: (prev: BetSlotState) => BetSlotState) => {
        if (slotId === 'slot1') setSlot1(updater);
        else setSlot2(updater);
      };

      if (liveRef.current) {
        // REAL PLAY: the server takes the bet and, once the round starts, owns the outcome
        const ref = slotId === 'slot1' ? slot1Ref : slot2Ref;
        ref.current = { ...ref.current, amount: roundedAmount, status: 'BET_PENDING', requestId, transactionId, roundId: activeRound };
        updateSlot((prev) => ({ ...prev, amount: roundedAmount, status: 'BET_PENDING', requestId, transactionId, roundId: activeRound }));
        showLiveError(null);

        const request = liveCall<{ roundId: string; balance: number }>('/play/trader/bet', {
          amount: roundedAmount,
          slot: slotId,
          autoCashout: slot.autoCashoutEnabled ? slot.autoCashoutMultiplier : null,
        })
          .then((r) => {
            pendingRequestsRef.current.delete(requestId);
            liveRoundRef.current = r.roundId;
            showBalance(r.balance);
            activeWagersRef.current.set(requestId, { roundId: activeRound, slotId, amount: roundedAmount });
            ref.current.status = 'ACTIVE';
            updateSlot((prev) => ({ ...prev, status: 'ACTIVE' }));
            soundManager.playBetAccepted();
            emit({ type: 'bet_placed', roundId: activeRound, slotId, amount: roundedAmount });
          })
          .catch(async (err: Error) => {
            pendingRequestsRef.current.delete(requestId);
            showLiveError(err.message);
            if (err instanceof LiveError && err.uncertain) {
              ref.current.status = 'BET_CHECKING';
              updateSlot((prev) => ({ ...prev, status: 'BET_CHECKING' }));
              await takeBackBet(slotId);
            }
            freeSlot(slotId);
            if (err instanceof LiveError && err.code === 'INSUFFICIENT_FUNDS') void askBalance();
          })
          .finally(() => {
            livePendingRef.current.delete(request);
            askWantedBalance();
          });
        livePendingRef.current.add(request);
      } else if (isEmbeddedRef.current) {
        // EMBEDDED MODE: Request authoritative deduction from BETADRiX host
        updateSlot((prev) => ({
          ...prev,
          amount: roundedAmount,
          status: 'BET_PENDING',
          requestId,
          transactionId,
          roundId: activeRound,
        }));

        postToHost({
          type: 'TRADER_BET_REQUEST',
          gameId: 'trader',
          requestId,
          roundId: activeRound,
          slotId,
          amount: roundedAmount,
        });
      } else {
        // STANDALONE MODE: Local wallet validation & deduction
        const nextBal = Number((balanceRef.current - roundedAmount).toFixed(2));
        setBalance(nextBal);
        balanceRef.current = nextBal;
        try {
          localStorage.setItem(STORAGE_STANDALONE_BALANCE, String(nextBal));
        } catch {}

        pendingRequestsRef.current.delete(requestId);
        activeWagersRef.current.set(requestId, {
          roundId: activeRound,
          slotId,
          amount: roundedAmount,
        });

        updateSlot((prev) => ({
          ...prev,
          amount: roundedAmount,
          status: 'ACTIVE',
          requestId,
          transactionId,
          roundId: activeRound,
        }));

        soundManager.playBetAccepted();
        emit({ type: 'bet_placed', roundId: activeRound, slotId, amount: roundedAmount });
      }
    },
    [askBalance, askWantedBalance, emit, freeSlot, postToHost, showBalance, showLiveError, takeBackBet]
  );

  // User Action: Cash Out for Slot 1 or Slot 2
  const cashOut = useCallback(
    (slotId: SlotId) => {
      // 1. Round must be strictly LIVE
      if (phaseRef.current !== 'LIVE' || !engineRef.current) return;

      const slot = slotId === 'slot1' ? slot1Ref.current : slot2Ref.current;
      // 2. Position must be strictly ACTIVE
      if (slot.status !== 'ACTIVE' || !slot.requestId || !slot.roundId) return;

      if (liveRef.current) {
        const serverRound = liveRoundRef.current;
        if (!serverRound) return;
        const { requestId } = slot;
        const ref = slotId === 'slot1' ? slot1Ref : slot2Ref;
        // False once the crash settled this bet, or when a new round uses the slot
        const stillWaiting = () => ref.current.requestId === requestId && ref.current.status === 'CASHOUT_PENDING';
        slot.status = 'CASHOUT_PENDING';
        const update = (status: BetSlotState['status']) => (prev: BetSlotState): BetSlotState => ({ ...prev, status });
        if (slotId === 'slot1') setSlot1(update('CASHOUT_PENDING'));
        else setSlot2(update('CASHOUT_PENDING'));
        // A click in the moment before the server has started the round counts too.
        launchedRef.current
          .then((ok) => (ok ? liveCall<{ position: LivePosition; balance: number }>('/play/trader/cashout', { roundId: serverRound, slot: slotId }) : null))
          .then((r) => {
            if (!r || !stillWaiting()) return;
            showBalance(r.balance);
            markCashedOut(slotId, r.position);
          })
          .catch((err: Error) => {
            showLiveError(err.message);
            if (!stillWaiting()) return;
            // Refused by the server, for example just after a crash: the bet stays open.
            ref.current.status = 'ACTIVE';
            if (slotId === 'slot1') setSlot1(update('ACTIVE'));
            else setSlot2(update('ACTIVE'));
          });
        return;
      }

      // Authoritative cashout from simulation engine
      const outcome = engineRef.current.cashout(slotId, slot.amount);
      if (!outcome.success) return;

      // ATOMIC LOCK: Immediately transition out of ACTIVE to avoid any race condition
      slot.status = 'CASHOUT_PENDING';

      const mult = outcome.multiplier;
      const calculatedPayout = outcome.payout;
      const reqId = slot.requestId;
      const rId = slot.roundId;

      soundManager.playCashout();
      emit({ type: 'bet_cashed_out', roundId: rId, slotId, amount: slot.amount, multiplier: mult, payout: calculatedPayout });

      const updateSlot = (updater: (prev: BetSlotState) => BetSlotState) => {
        if (slotId === 'slot1') setSlot1(updater);
        else setSlot2(updater);
      };

      if (isEmbeddedRef.current) {
        updateSlot((prev) => ({
          ...prev,
          status: 'CASHOUT_PENDING',
          cashedMultiplier: mult,
          payout: calculatedPayout,
        }));

        // Single authoritative settlement event dispatched to host
        postToHost({
          type: 'TRADER_RESULT',
          gameId: 'trader',
          requestId: reqId,
          roundId: rId,
          slotId,
          outcome: 'CASHOUT',
          multiplier: mult,
          betAmount: slot.amount,
          payout: calculatedPayout,
        });
      } else {
        const nextBal = Number((balanceRef.current + calculatedPayout).toFixed(2));
        setBalance(nextBal);
        balanceRef.current = nextBal;
        try {
          localStorage.setItem(STORAGE_STANDALONE_BALANCE, String(nextBal));
        } catch {}

        updateSlot((prev) => ({
          ...prev,
          status: 'CASHED_OUT',
          cashedMultiplier: mult,
          payout: calculatedPayout,
        }));

        settledRequestsRef.current.add(reqId);
        activeWagersRef.current.delete(reqId);
      }
    },
    [emit, postToHost, markCashedOut, showBalance, showLiveError]
  );

  useEffect(() => {
    cashOutRef.current = cashOut;
  }, [cashOut]);

  // Update Slot Amount
  const setSlotAmount = useCallback((slotId: SlotId, amount: number) => {
    const clamped = Math.max(limitsRef.current.min, Math.min(limitsRef.current.max, Number(amount.toFixed(2))));
    if (slotId === 'slot1') {
      setSlot1((prev) => ({ ...prev, amount: clamped }));
    } else {
      setSlot2((prev) => ({ ...prev, amount: clamped }));
    }
  }, []);

  // Update Auto-Cashout Settings
  const setAutoCashout = useCallback(
    (slotId: SlotId, enabled: boolean, multiplier?: number) => {
      const update = (prev: BetSlotState): BetSlotState => ({
        ...prev,
        autoCashoutEnabled: enabled,
        autoCashoutMultiplier: multiplier !== undefined ? Math.max(1.05, multiplier) : prev.autoCashoutMultiplier,
      });
      // The ref too: auto play places its first bet right after this, and the bet carries the auto cash out
      const ref = slotId === 'slot1' ? slot1Ref : slot2Ref;
      ref.current = update(ref.current);
      if (slotId === 'slot1') setSlot1(update);
      else setSlot2(update);
    },
    []
  );

  // Inbound PostMessage Listener (Authoritative Host Protocol)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleMessage = (event: MessageEvent) => {
      if (!isAllowedOrigin(event.origin)) return;

      // When embedded, strictly validate event.source is window.parent
      if (
        isEmbeddedRef.current &&
        typeof window !== 'undefined' &&
        window.parent &&
        window.parent !== window &&
        event.source !== window.parent
      ) {
        return;
      }

      if (event.origin && event.origin !== 'null') {
        detectedOriginRef.current = event.origin;
        setDetectedHostOrigin(event.origin);
      }

      const data = event.data as BetadrixInboundMessage;
      if (!data || typeof data !== 'object' || !data.type) return;

      switch (data.type) {
        case 'BETADRiX_TRADER_INIT': {
          // In embedded mode, economics MUST be provided and valid
          if (isEmbeddedRef.current) {
            if (!data.economics || typeof data.economics !== 'object') {
              console.error('[Trader] BETADRiX_TRADER_INIT rejected: missing economics configuration.');
              return;
            }
            const edgeVal = validateHouseEdge(data.economics.houseEdge);
            const verVal = validateEconomicsVersion(data.economics.version);
            if (!edgeVal.valid || edgeVal.normalized === undefined || !verVal.valid || verVal.normalized === undefined) {
              console.error('[Trader] BETADRiX_TRADER_INIT rejected: invalid economics configuration.', edgeVal.error || verVal.error);
              return;
            }

            const validatedEcon: TraderEconomics = {
              houseEdge: edgeVal.normalized,
              version: verVal.normalized,
            };
            nextEconomicsRef.current = validatedEcon;

            if (!isInitializedRef.current) {
              // First INIT: no wagers can exist yet, so restart the round with the authenticated snapshot
              currentEconomicsRef.current = validatedEcon;
              setEconomics(validatedEcon);
              initNewRound(validatedEcon);
            }
            // Repeated INIT (e.g. host reconnect): never reset a running round that may hold
            // host-deducted wagers; the new economics apply from the next round.
          }

          if (typeof data.balance === 'number' && !isNaN(data.balance)) {
            setBalance(data.balance);
            balanceRef.current = data.balance;
          }
          if (data.currency) setCurrency(data.currency);
          if (data.user && typeof data.user.name === 'string' && data.user.name.trim() !== '') {
            setPlayerName(data.user.name.trim().slice(0, 32));
          }
          setIsInitialized(true);
          isInitializedRef.current = true;
          break;
        }

        case 'BETADRiX_ECONOMICS_UPDATE': {
          if (!data.economics || typeof data.economics !== 'object') {
            console.warn('[Trader] BETADRiX_ECONOMICS_UPDATE ignored: missing economics object.');
            return;
          }
          const edgeVal = validateHouseEdge(data.economics.houseEdge);
          const verVal = validateEconomicsVersion(data.economics.version);
          if (!edgeVal.valid || edgeVal.normalized === undefined || !verVal.valid || verVal.normalized === undefined) {
            console.warn('[Trader] BETADRiX_ECONOMICS_UPDATE ignored: invalid values.', edgeVal.error || verVal.error);
            return;
          }

          const newEcon: TraderEconomics = {
            houseEdge: edgeVal.normalized,
            version: verVal.normalized,
          };

          // CRITICAL: Mid-round snapshot stability rule
          // Active running round continues using its existing economics snapshot (currentEconomicsRef).
          // The new configuration is queued into nextEconomicsRef and will be applied to the subsequent round.
          nextEconomicsRef.current = newEcon;
          console.log(`[Trader] Queued new economics config (v${newEcon.version}, ${newEcon.houseEdge}% edge) for next round.`);
          break;
        }

        case 'BETADRiX_BET_ACCEPTED': {
          const reqId = data.requestId;
          const pending = pendingRequestsRef.current.get(reqId);
          if (!pending) return;

          pendingRequestsRef.current.delete(reqId);

          if (typeof data.balance === 'number') {
            setBalance(data.balance);
            balanceRef.current = data.balance;
          }

          // Late acceptance: the betting window of the wager's round has closed (round went LIVE,
          // crashed, or a new round began). The host has already deducted the stake, so it must be
          // settled; refund it as a 1.00x cashout instead of letting it join a round in progress.
          if (pending.roundId !== roundIdRef.current || phaseRef.current !== 'BETTING') {
            postToHost({
              type: 'TRADER_RESULT',
              gameId: 'trader',
              requestId: reqId,
              roundId: pending.roundId,
              slotId: pending.slotId,
              outcome: 'CASHOUT',
              multiplier: 1.0,
              betAmount: pending.amount,
              payout: pending.amount,
            });

            const resetSlot = (prev: BetSlotState): BetSlotState => ({
              ...prev,
              status: 'EMPTY',
              requestId: null,
              transactionId: null,
              roundId: null,
            });
            if (slot1Ref.current.requestId === reqId) {
              slot1Ref.current = resetSlot(slot1Ref.current);
              setSlot1(resetSlot);
            } else if (slot2Ref.current.requestId === reqId) {
              slot2Ref.current = resetSlot(slot2Ref.current);
              setSlot2(resetSlot);
            }
            break;
          }

          soundManager.playBetAccepted();

          if (slot1Ref.current.requestId === reqId) {
            slot1Ref.current.status = 'ACTIVE';
            activeWagersRef.current.set(reqId, {
              roundId: slot1Ref.current.roundId || roundIdRef.current,
              slotId: 'slot1',
              amount: slot1Ref.current.amount,
            });
            setSlot1((prev) => ({ ...prev, status: 'ACTIVE' }));
            emit({ type: 'bet_placed', roundId: pending.roundId, slotId: 'slot1', amount: pending.amount });
          } else if (slot2Ref.current.requestId === reqId) {
            slot2Ref.current.status = 'ACTIVE';
            activeWagersRef.current.set(reqId, {
              roundId: slot2Ref.current.roundId || roundIdRef.current,
              slotId: 'slot2',
              amount: slot2Ref.current.amount,
            });
            setSlot2((prev) => ({ ...prev, status: 'ACTIVE' }));
            emit({ type: 'bet_placed', roundId: pending.roundId, slotId: 'slot2', amount: pending.amount });
          }
          break;
        }

        case 'BETADRiX_BET_REJECTED': {
          const reqId = data.requestId;
          if (pendingRequestsRef.current.has(reqId)) {
            pendingRequestsRef.current.delete(reqId);
          }

          if (slot1Ref.current.requestId === reqId) {
            slot1Ref.current.status = 'EMPTY';
            setSlot1((prev) => ({ ...prev, status: 'EMPTY', requestId: null }));
          } else if (slot2Ref.current.requestId === reqId) {
            slot2Ref.current.status = 'EMPTY';
            setSlot2((prev) => ({ ...prev, status: 'EMPTY', requestId: null }));
          }
          break;
        }

        case 'BETADRiX_RESULT_SETTLED': {
          const reqId = data.requestId;
          if (settledRequestsRef.current.has(reqId)) return;

          // Round isolation check
          const targetSlot =
            slot1Ref.current.requestId === reqId
              ? slot1Ref.current
              : slot2Ref.current.requestId === reqId
              ? slot2Ref.current
              : null;

          if (data.roundId && targetSlot && targetSlot.roundId && data.roundId !== targetSlot.roundId) {
            return;
          }

          settledRequestsRef.current.add(reqId);
          activeWagersRef.current.delete(reqId);

          if (typeof data.balance === 'number' && !isNaN(data.balance)) {
            setBalance(data.balance);
            balanceRef.current = data.balance;
          }

          if (slot1Ref.current.requestId === reqId) {
            setSlot1((prev) => ({
              ...prev,
              status: prev.cashedMultiplier ? 'CASHED_OUT' : 'LOST',
              payout: data.payout !== undefined ? data.payout : prev.payout,
            }));
          } else if (slot2Ref.current.requestId === reqId) {
            setSlot2((prev) => ({
              ...prev,
              status: prev.cashedMultiplier ? 'CASHED_OUT' : 'LOST',
              payout: data.payout !== undefined ? data.payout : prev.payout,
            }));
          }
          break;
        }

        case 'BETADRiX_BALANCE_UPDATE': {
          if (typeof data.balance === 'number' && !isNaN(data.balance)) {
            setBalance(data.balance);
            balanceRef.current = data.balance;
          }
          break;
        }

        default:
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [emit, initNewRound, postToHost]);

  return {
    isEmbedded,
    isInitialized,
    roundId,
    roundPhase,
    countdown,
    currentMultiplier,
    finalMultiplier,
    balance,
    currency,
    history,
    simulatedTraders,
    soundMuted,
    detectedHostOrigin,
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
    economics: currentEconomicsRef.current,
    nextEconomics: nextEconomicsRef.current,
  };
}
