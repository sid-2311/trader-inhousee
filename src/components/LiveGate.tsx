'use client';
import { LIVE_ONLY, useLiveWhenKnown } from '@/lib/vortex';

import React from 'react';

/** Live-only builds show the game to players sent by a casino site, and a message to everyone else. */
export const LiveGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const live = useLiveWhenKnown();
  if (!LIVE_ONLY || live) return children;
  if (live === null) return null;
  return (
    <p className="fixed inset-0 flex items-center justify-center p-6 text-center text-white">
      Open this game from your casino site.
    </p>
  );
};
