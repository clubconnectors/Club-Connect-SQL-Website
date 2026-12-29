/**
 * changeStreams.js — RETIRED
 *
 * This file implemented MongoDB Change Stream watchers for real-time SSE events.
 * It has been fully superseded by server/services/realtimeService.js, which
 * uses deterministic post-commit event emissions via emitXxx() calls in routes.
 *
 * Do NOT import or use this file. It is retained for historical reference only.
 */

export function startChangeStreams() {
    console.warn('[changeStreams] RETIRED: Use realtimeService.js emitters in routes instead.');
}
