/**
 * Conversione tra la valutazione del motore e la probabilità di vittoria.
 *
 * La valutazione del motore vale circa 0.65 per pedone (vedi `tacticalPrior` in chessRlEngine.ts),
 * cioè 1 unità ≈ 154 centipawn. Usiamo la stessa curva logistica di Lichess
 * (win% = 100 / (1 + e^(-0.00368208 · cp))) riscalata sulle unità del motore.
 * È un'approssimazione: serve a confrontare mosse tra loro, non a dare percentuali "vere".
 */
const WIN_PROB_SLOPE = 0.566;

/** Probabilità di vittoria (0-100) di chi ha la valutazione `evalValue` dal proprio punto di vista. */
export function winPercent(evalValue: number): number {
  if (!Number.isFinite(evalValue)) return evalValue > 0 ? 100 : 0;
  return 100 / (1 + Math.exp(-WIN_PROB_SLOPE * evalValue));
}

/**
 * Punti di probabilità di vittoria persi giocando una mossa che vale `playedValue`
 * invece della migliore che vale `bestValue` (sempre >= 0).
 * Usare la probabilità invece della valutazione grezza evita che le mosse in posizioni
 * già decise (+8 o -8) pesino come errori enormi.
 */
export function winPercentLoss(bestValue: number, playedValue: number): number {
  return Math.max(0, winPercent(bestValue) - winPercent(playedValue));
}

/** Precisione 0-100 a partire dalla perdita media per mossa (stessa formula usata da Lichess). */
export function accuracyFromLoss(avgLoss: number): number {
  const accuracy = 103.1668 * Math.exp(-0.04354 * Math.max(0, avgLoss)) - 3.1669;
  return Math.max(0, Math.min(100, accuracy));
}

export type MoveQuality = 'ok' | 'inaccuracy' | 'mistake' | 'blunder';

/** Soglie in punti di probabilità di vittoria, come su Lichess (imprecisione 5, errore 10, errore grave 15). */
export function classifyLoss(loss: number): MoveQuality {
  if (loss >= 15) return 'blunder';
  if (loss >= 10) return 'mistake';
  if (loss >= 5) return 'inaccuracy';
  return 'ok';
}
