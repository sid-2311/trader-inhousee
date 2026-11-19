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

export const isLive = () => !!param('token') && !!param('api');
export const liveCurrency = () => param('currency') ?? 'INR';

export async function liveCall<T>(path: string, body: unknown = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${param('api')}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${param('token')}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? 'Something went wrong.');
  return data as T;
}

export const startLiveSession = () => liveCall<LiveSession>('/play/session');

const noSubscribe = () => () => {};

/** Safe during server rendering, where the address isn't known yet. */
export const useIsLive = () => useSyncExternalStore(noSubscribe, isLive, () => false);
export const useCurrency = (demo: string) => useSyncExternalStore(noSubscribe, () => (isLive() ? liveCurrency() : demo), () => demo);
