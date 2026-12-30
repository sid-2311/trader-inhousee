export type RoundPhase = 'BETTING' | 'LIVE' | 'CRASHED' | 'SETTLED';

export type SlotId = 'slot1' | 'slot2';

export type SlotStatus =
  | 'EMPTY'
  | 'BET_PENDING'
  | 'BET_CHECKING' // the answer to the bet got lost, so the server is asked to take it back
  | 'ACTIVE'
  | 'CASHOUT_PENDING'
  | 'CASHED_OUT'
  | 'LOST'
  | 'REJECTED';

export type OutcomeType = 'CASHOUT' | 'CRASH';

export interface TrajectoryPoint {
  t: number;
  multiplier: number;
}

export interface Position {
  transactionId: string;
  requestId: string;
  roundId: string;
  slotId: SlotId;
  amount: number;
  status: SlotStatus;
  createdAt: number;
  cashoutMultiplier?: number;
  payout?: number;
  settledAt?: number;
}

export interface BetSlotState {
  id: SlotId;
  label: string;
  amount: number;
  status: SlotStatus;
  requestId: string | null;
  transactionId: string | null;
  roundId: string | null;
  cashedMultiplier?: number;
  payout?: number;
  autoCashoutEnabled: boolean;
  autoCashoutMultiplier: number;
}

export interface TraderEconomics {
  houseEdge: number;
  version: number;
}

// PostMessage Inbound & Outbound Types
export type TraderReadyMessage = {
  type: 'TRADER_READY';
  game?: string;
  gameId?: string;
};

export type BetadrixInitMessage = {
  type: 'BETADRiX_TRADER_INIT';
  balance: number;
  currency?: string;
  user?: { id?: string; name?: string };
  economics?: TraderEconomics;
};

export type TraderBetRequestMessage = {
  type: 'TRADER_BET_REQUEST';
  gameId?: string;
  requestId: string;
  roundId: string;
  slotId: SlotId;
  amount: number;
};

export type BetadrixBetAcceptedMessage = {
  type: 'BETADRiX_BET_ACCEPTED';
  requestId: string;
  roundId?: string;
  slotId?: SlotId;
  amount?: number;
  balance: number;
};

export type BetadrixBetRejectedMessage = {
  type: 'BETADRiX_BET_REJECTED';
  requestId: string;
  roundId?: string;
  slotId?: SlotId;
  reason?: string;
};

export type TraderCashoutRequestMessage = {
  type: 'TRADER_CASHOUT_REQUEST';
  gameId?: string;
  requestId: string;
  roundId: string;
  slotId: SlotId;
  multiplier: number;
  amount?: number;
  payout?: number;
};

export type TraderResultMessage = {
  type: 'TRADER_RESULT';
  gameId?: string;
  requestId: string;
  roundId: string;
  slotId: SlotId;
  outcome: OutcomeType;
  multiplier: number;
  betAmount?: number;
  payout?: number;
};

export type BetadrixResultSettledMessage = {
  type: 'BETADRiX_RESULT_SETTLED';
  requestId: string;
  roundId?: string;
  slotId?: SlotId;
  betAmount?: number;
  payout?: number;
  balance: number;
};

export type BetadrixBalanceUpdateMessage = {
  type: 'BETADRiX_BALANCE_UPDATE';
  balance: number;
};

export type BetadrixEconomicsUpdateMessage = {
  type: 'BETADRiX_ECONOMICS_UPDATE';
  economics: TraderEconomics;
};

export type BetadrixInboundMessage =
  | BetadrixInitMessage
  | BetadrixBetAcceptedMessage
  | BetadrixBetRejectedMessage
  | BetadrixResultSettledMessage
  | BetadrixBalanceUpdateMessage
  | BetadrixEconomicsUpdateMessage;

export type TraderOutboundMessage =
  | TraderReadyMessage
  | TraderBetRequestMessage
  | TraderCashoutRequestMessage
  | TraderResultMessage;

export interface HistoryItem {
  id: string;
  roundId: string;
  multiplier: number;
  timestamp: number;
}

export interface SimulatedTrader {
  id: string;
  name: string;
  bet: number;
  targetMultiplier: number;
  status: 'TRADING' | 'CASHED' | 'LOST';
  cashedMultiplier?: number;
  winAmount?: number;
}

/**
 * UI-facing game events emitted by useTraderGame (subscribe via `subscribe`).
 * These are the integration points for the UI layer: round_waiting, round_step,
 * round_crash, bet_placed, bet_cashed_out, bet_lost.
 */
export type TraderGameEvent =
  | { type: 'round_waiting'; roundId: string; countdown: number }
  | { type: 'round_step'; roundId: string; stepIndex: number; multiplier: number }
  | { type: 'round_crash'; roundId: string; crashMultiplier: number; resultMultiplier: number }
  | { type: 'bet_placed'; roundId: string; slotId: SlotId; amount: number }
  | { type: 'bet_cashed_out'; roundId: string; slotId: SlotId; amount: number; multiplier: number; payout: number }
  | { type: 'bet_lost'; roundId: string; slotId: SlotId; amount: number };
