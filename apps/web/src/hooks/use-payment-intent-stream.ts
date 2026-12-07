'use client';

import { useEffect, useState } from 'react';
import type { OrderPaymentIntent } from '@/lib/api/order.api';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type PaymentIntentStreamState = {
  latestIntent: OrderPaymentIntent | null;
  lastEvent: 'snapshot' | 'paid' | null;
  connected: boolean;
};

function parseStreamIntent(event: MessageEvent) {
  try {
    const payload = JSON.parse(event.data) as { intent?: OrderPaymentIntent | null };
    return payload.intent ?? null;
  } catch {
    return null;
  }
}

export function usePaymentIntentStream(code?: string | null, enabled = true) {
  const [state, setState] = useState<PaymentIntentStreamState>({
    latestIntent: null,
    lastEvent: null,
    connected: false,
  });

  useEffect(() => {
    if (!enabled || !code || typeof window === 'undefined') {
      setState({
        latestIntent: null,
        lastEvent: null,
        connected: false,
      });
      return;
    }

    const stream = new EventSource(
      `${API_URL}/api/payment-intents/${encodeURIComponent(code)}/stream`,
      { withCredentials: true },
    );
    const seenPayloads = new Set<string>();
    let active = true;

    const applyIntent = (
      intent: OrderPaymentIntent,
      lastEvent: 'snapshot' | 'paid',
      connected: boolean,
    ) => {
      const dedupeKey = `${intent.id}:${intent.status}:${intent.updatedAt ?? ''}`;
      if (seenPayloads.has(dedupeKey)) return;
      seenPayloads.add(dedupeKey);
      if (seenPayloads.size > 20) seenPayloads.delete(seenPayloads.values().next().value as string);
      setState({ latestIntent: intent, lastEvent, connected });
    };

    const handleSnapshot = (event: MessageEvent) => {
      const intent = parseStreamIntent(event);
      if (!intent) return;

      applyIntent(intent, 'snapshot', true);
    };

    const handlePaid = (event: MessageEvent) => {
      const intent = parseStreamIntent(event);
      if (!intent) return;

      applyIntent(intent, 'paid', true);
    };

    const handleError = () => {
      setState((current) => ({
        ...current,
        connected: false,
      }));
    };

    stream.addEventListener('snapshot', handleSnapshot as EventListener);
    stream.addEventListener('paid', handlePaid as EventListener);
    stream.onerror = handleError;

    const fallbackPoll = window.setInterval(async () => {
      if (!active || stream.readyState === EventSource.OPEN) return;
      try {
        const response = await fetch(`${API_URL}/api/payment-intents/${encodeURIComponent(code)}`, {
          credentials: 'include',
        });
        if (!response.ok) return;
        const body = (await response.json()) as { data?: { intent?: OrderPaymentIntent | null } };
        const intent = body.data?.intent ?? null;
        if (intent) applyIntent(intent, 'snapshot', false);
      } catch {
        // EventSource and polling both remain best-effort transport paths.
      }
    }, 10_000);

    return () => {
      active = false;
      window.clearInterval(fallbackPoll);
      stream.removeEventListener('snapshot', handleSnapshot as EventListener);
      stream.removeEventListener('paid', handlePaid as EventListener);
      stream.close();
    };
  }, [code, enabled]);

  return state;
}
