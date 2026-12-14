import { Chess } from 'chess.js';
import { RLMemoryState, evaluateLegalMoves } from './chessRlEngine';
import { MoveQuality, classifyLoss, winPercent, winPercentLoss } from './winProbability';

/**
 * Livello adattivo: il bot prova a giocare con la stessa precisione del giocatore.
 *
 * 1. Ogni tua mossa viene analizzata dal motore (ricerca a 2 semimosse). La "perdita" è quanti
 *    punti di probabilità di vittoria hai ceduto rispetto alla mossa migliore. Ne teniamo una media mobile.
 * 2. Il bot sceglie le sue mosse con una temperatura T (vedi `selectRLMove`): più T è alta, più spesso
 *    gioca mosse peggiori della migliore. Dopo ogni sua mossa T si corregge in modo che la perdita media
 *    del bot si avvicini all'obiettivo (approssimazione stocastica: se ha sbagliato meno dell'obiettivo
 *    T sale, se ha sbagliato di più scende).
 * 3. L'obiettivo è la tua perdita media moltiplicata per una correzione appresa dai risultati: se il bot
 *    vince spesso anche con la tua stessa precisione deve sbagliare un po' di più, e viceversa.
 *    Così il sistema punta a vincere circa metà delle partite.
 */

export interface PlayerProfile {
  version: 1;
  enabled: boolean;
  /** Media mobile dei punti di probabilità di vittoria persi per mossa dal giocatore */
  humanAvgLoss: number;
  /** Media mobile della frazione di errori gravi (perdita >= 15) del giocatore */
  humanBlunderRate: number;
  humanMovesGraded: number;
  /** Media mobile dei punti persi per mossa dal bot */
  botAvgLoss: number;
  botMovesGraded: number;
  /** Temperatura con cui il bot sceglie le mosse (punti di probabilità di vittoria) */
  temperature: number;
  /** Correzione appresa dai risultati (logaritmo del rapporto obiettivo bot / perdita del giocatore) */
  resultBias: number;
  ratedGames: number;
  /** Risultati del bot nelle ultime partite valutate: 1 vittoria, 0.5 patta, 0 sconfitta */
  recentBotScores: number[];
}

export interface MoveGrade {
  /** Punti di probabilità di vittoria persi rispetto alla mossa migliore */
  loss: number;
  quality: MoveQuality;
  bestSan: string;
}

const PROFILE_STORAGE_KEY = 'scacchi_rl_player_profile_v1';

export const MIN_TEMPERATURE = 0.2;
export const MAX_TEMPERATURE = 60;
const INITIAL_TEMPERATURE = 8;
/** Stima iniziale della perdita media del giocatore, prima di aver visto le sue mosse */
const PRIOR_LOSS = 8;
/** Una singola mossa non può pesare più di così sulle medie (es. un matto mancato) */
const LOSS_CAP = 60;
const LOSS_EMA_RATE = 0.06;
const TEMPERATURE_STEP = 0.08;
const MAX_TEMPERATURE_STEP = 0.25;
const RESULT_BIAS_STEP = 0.35;
const MAX_RESULT_BIAS = 1.5;
const RECENT_RESULTS = 10;
/** Sotto questa temperatura il bot gioca quasi sempre la mossa migliore: allora cerca più a fondo */
const DEEP_SEARCH_TEMPERATURE = 1;
/** Una partita interrotta con "Nuova Partita" conta solo dopo almeno queste semimosse */
export const MIN_PLIES_FOR_ABANDON = 10;
/** Probabilità di vittoria del bot oltre la quale una partita abbandonata conta come sua vittoria */
const ABANDON_DECISIVE_WIN_PERCENT = 75;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampTemperature(temperature: number): number {
  return clamp(temperature, MIN_TEMPERATURE, MAX_TEMPERATURE);
}

/**
 * Peso della nuova osservazione: media semplice finché ci sono poche mosse
 * (la stima iniziale vale come una mossa), poi media mobile esponenziale.
 */
function averagingRate(observations: number): number {
  return Math.max(LOSS_EMA_RATE, 1 / (observations + 2));
}

export function createInitialPlayerProfile(enabled = true): PlayerProfile {
  return {
    version: 1,
    enabled,
    humanAvgLoss: PRIOR_LOSS,
    humanBlunderRate: 0,
    humanMovesGraded: 0,
    botAvgLoss: PRIOR_LOSS,
    botMovesGraded: 0,
    temperature: INITIAL_TEMPERATURE,
    resultBias: 0,
    ratedGames: 0,
    recentBotScores: [],
  };
}

export function normalizePlayerProfile(raw: unknown): PlayerProfile {
  const base = createInitialPlayerProfile();
  if (!raw || typeof raw !== 'object') return base;
  const parsed = raw as Partial<PlayerProfile>;

  const num = (value: unknown, fallback: number, min: number, max: number): number => {
    const n = Number(value);
    return Number.isFinite(n) ? clamp(n, min, max) : fallback;
  };

  return {
    version: 1,
    enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : base.enabled,
    humanAvgLoss: num(parsed.humanAvgLoss, base.humanAvgLoss, 0, LOSS_CAP),
    humanBlunderRate: num(parsed.humanBlunderRate, base.humanBlunderRate, 0, 1),
    humanMovesGraded: Math.floor(num(parsed.humanMovesGraded, 0, 0, Number.MAX_SAFE_INTEGER)),
    botAvgLoss: num(parsed.botAvgLoss, base.botAvgLoss, 0, LOSS_CAP),
    botMovesGraded: Math.floor(num(parsed.botMovesGraded, 0, 0, Number.MAX_SAFE_INTEGER)),
    temperature: num(parsed.temperature, base.temperature, MIN_TEMPERATURE, MAX_TEMPERATURE),
    resultBias: num(parsed.resultBias, base.resultBias, -MAX_RESULT_BIAS, MAX_RESULT_BIAS),
    ratedGames: Math.floor(num(parsed.ratedGames, 0, 0, Number.MAX_SAFE_INTEGER)),
    recentBotScores: Array.isArray(parsed.recentBotScores)
      ? parsed.recentBotScores
          .map(Number)
          .filter((s) => s === 0 || s === 0.5 || s === 1)
          .slice(-RECENT_RESULTS)
      : [],
  };
}

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    return raw ? normalizePlayerProfile(JSON.parse(raw)) : createInitialPlayerProfile();
  } catch {
    return createInitialPlayerProfile();
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Spazio di archiviazione pieno: il profilo resta in memoria fino alla chiusura
  }
}

/**
 * Analizza la mossa `playedUci` giocata nella posizione `chessBefore`.
 * Restituisce null se non c'era scelta (una sola mossa) o se la mossa non è stata
 * analizzata alla stessa profondità delle altre (budget di ricerca esaurito).
 */
export function gradeMove(chessBefore: Chess, memory: RLMemoryState, playedUci: string): MoveGrade | null {
  const mover = chessBefore.turn();
  const { candidates } = evaluateLegalMoves(chessBefore, memory, mover, 2);
  const pool = candidates.filter((c) => c.eligible);
  if (pool.length < 2) return null;

  const played = pool.find((c) => c.uci === playedUci);
  if (!played) return null;

  let best = pool[0];
  for (const c of pool) {
    if (c.valueAfter > best.valueAfter) best = c;
  }
  const loss = winPercentLoss(best.valueAfter, played.valueAfter);
  return { loss, quality: classifyLoss(loss), bestSan: best.san };
}

/** Aggiorna la stima della precisione del giocatore con la perdita della sua ultima mossa. */
export function recordHumanMoveLoss(profile: PlayerProfile, loss: number): PlayerProfile {
  const capped = clamp(loss, 0, LOSS_CAP);
  const rate = averagingRate(profile.humanMovesGraded);
  const isBlunder = classifyLoss(capped) === 'blunder' ? 1 : 0;
  return {
    ...profile,
    humanAvgLoss: profile.humanAvgLoss + rate * (capped - profile.humanAvgLoss),
    humanBlunderRate: profile.humanBlunderRate + rate * (isBlunder - profile.humanBlunderRate),
    humanMovesGraded: profile.humanMovesGraded + 1,
  };
}

/** Perdita media per mossa che il bot deve avere per essere alla pari col giocatore. */
export function targetBotLoss(profile: PlayerProfile): number {
  return clamp(profile.humanAvgLoss * Math.exp(profile.resultBias), 0, LOSS_CAP);
}

/**
 * Dopo ogni mossa del bot: se ha perso meno dell'obiettivo la temperatura sale
 * (la prossima volta sbaglierà di più), se ha perso di più scende.
 */
export function recordBotMoveLoss(profile: PlayerProfile, loss: number): PlayerProfile {
  const capped = clamp(loss, 0, LOSS_CAP);
  const target = targetBotLoss(profile);
  const step = clamp(
    (TEMPERATURE_STEP * (target - capped)) / (target + 3),
    -MAX_TEMPERATURE_STEP,
    MAX_TEMPERATURE_STEP
  );
  const rate = averagingRate(profile.botMovesGraded);
  return {
    ...profile,
    temperature: clampTemperature(profile.temperature * Math.exp(step)),
    botAvgLoss: profile.botAvgLoss + rate * (capped - profile.botAvgLoss),
    botMovesGraded: profile.botMovesGraded + 1,
  };
}

/**
 * A fine partita valutata: `botScore` è 1 se ha vinto il bot, 0.5 patta, 0 se hai vinto tu.
 * Una vittoria del bot alza l'obiettivo di errore (e subito la temperatura), una sconfitta li abbassa.
 */
export function recordGameResult(profile: PlayerProfile, botScore: number): PlayerProfile {
  const delta = RESULT_BIAS_STEP * (botScore - 0.5);
  return {
    ...profile,
    resultBias: clamp(profile.resultBias + delta, -MAX_RESULT_BIAS, MAX_RESULT_BIAS),
    temperature: clampTemperature(profile.temperature * Math.exp(delta)),
    ratedGames: profile.ratedGames + 1,
    recentBotScores: [...profile.recentBotScores, botScore].slice(-RECENT_RESULTS),
  };
}

/**
 * Giudica una partita interrotta dalla valutazione del bot dopo la sua ultima mossa.
 * Restituisce il punteggio del bot, o null se non c'è una valutazione.
 */
export function adjudicateAbandonedGame(botEval: number | null): number | null {
  if (botEval === null || !Number.isFinite(botEval)) return null;
  const botWinPercent = winPercent(botEval);
  if (botWinPercent >= ABANDON_DECISIVE_WIN_PERCENT) return 1;
  if (botWinPercent <= 100 - ABANDON_DECISIVE_WIN_PERCENT) return 0;
  return 0.5;
}

/** Profondità di ricerca del bot in modalità adattiva: 3 solo quando deve giocare quasi al massimo. */
export function adaptiveSearchDepth(profile: PlayerProfile): 2 | 3 {
  return profile.temperature <= DEEP_SEARCH_TEMPERATURE ? 3 : 2;
}

/** Livello del bot da 1 (sbaglia spesso) a 10 (gioca al massimo), solo per l'interfaccia. */
export function botLevelFromTemperature(temperature: number): number {
  const position =
    (Math.log(clampTemperature(temperature)) - Math.log(MIN_TEMPERATURE)) /
    (Math.log(MAX_TEMPERATURE) - Math.log(MIN_TEMPERATURE));
  return Math.round(10 - 9 * position);
}
