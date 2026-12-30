/**
 * Connection to the VORTEXPLAY server. Opened from the site the address carries a short-lived
 * token, and then the server holds the wallet and decides every result; this game only shows
 * them. Without a token the game runs in its local demo mode.
 */
import { useSyncExternalStore } from 'react';

export interface LiveSession {
  player: { username: string; displayName: string };
  game: { key: string; name: string; enabled: boolean; rtp: number; minBet: number; maxBet: number; maxWin: number };
  balance: number;
  currency: string;
}

const param = (name: string) => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(name));

/** Built with this on, the game has no demo mode: opened without a token it only shows a message. */
export const LIVE_ONLY = process.env.NEXT_PUBLIC_LIVE_ONLY === 'true';

const originOf = (url: string) => {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
};

/** Servers the token may be sent to, separated by spaces or commas. Not set: the one in the address. */
const API_ORIGINS = (process.env.NEXT_PUBLIC_API_ORIGIN ?? '').split(/[\s,]+/).filter(Boolean).map(originOf);

export class LiveError extends Error {
  /** The server answered and said no, so sending the same again won't help. */
  readonly refused: boolean;
  /** The HTTP status, or 0 when nothing came back. */
  readonly status: number;
  /** The server's word for what went wrong, or null when the answer did not come from the game server. */
  readonly code: string | null;
  constructor(message: string, { refused = false, status = 0, code = null as string | null } = {}) {
    super(message);
    this.refused = refused;
    this.status = status;
    this.code = code;
  }

  /** The server may have done what it was asked: its answer got lost, or it broke down on the way. */
  get uncertain(): boolean {
    return this.code === null || this.code === 'SERVER_ERROR';
  }
}

export const isLive = () => !!param('token') && !!param('api');
export const liveCurrency = () => param('currency') ?? 'INR';

export async function liveCall<T>(path: string, body: unknown = {}): Promise<T> {
  const url = `${param('api')}${path}`;
  if (API_ORIGINS.length && (!originOf(url) || !API_ORIGINS.includes(originOf(url)))) {
    throw new LiveError("This game can't use that server. Open it again from your casino site.", { refused: true, code: 'WRONG_SERVER' });
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${param('token')}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new LiveError("Can't reach the server. Check your connection.");
  }
  // Null when the connection broke halfway, or when something in front of the server answered.
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data as T;
  throw new LiveError(data?.message ?? 'Something went wrong.', {
    refused: !res.ok && res.status < 500 && res.status !== 408 && res.status !== 429,
    status: res.status,
    code: data?.code ?? null,
  });
}

export const startLiveSession = () => liveCall<LiveSession>('/play/session');

const noSubscribe = () => () => {};

/** Safe during server rendering, where the address isn't known yet. */
export const useIsLive = () => useSyncExternalStore(noSubscribe, isLive, () => false);
/** Null until the address is known: during server rendering and hydration. */
export const useLiveWhenKnown = () => useSyncExternalStore<boolean | null>(noSubscribe, isLive, () => null);
export const useCurrency = (demo: string) => useSyncExternalStore(noSubscribe, () => (isLive() ? liveCurrency() : demo), () => demo);
