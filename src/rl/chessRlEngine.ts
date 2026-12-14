import { Chess, Color, Move, PieceSymbol, Square } from 'chess.js';
import { CURATED_1000_ELO_PGN_DATASET, parseMultiGamePgn } from './pgnDataset';
import { winPercentLoss } from './winProbability';

export const FEATURE_NAMES_IT = [
  'Vantaggio Materiale',
  'Controllo Centro',
  'Sviluppo Pezzi',
  'Sicurezza del Re',
  'Mobilità Legale',
  'Spinta Pedoni',
  'Minacce Tattiche',
  'Scacco al Re',
  'Posizionamento PST',
  'Struttura Pedoni',
  'Colonne Aperte Torri',
  'Coppia degli Alfieri',
] as const;

export const TENSOR_CHANNEL_LABELS = [
  { channel: 0, code: 'P', color: 'w' as Color, name: 'Pedoni Bianchi' },
  { channel: 1, code: 'N', color: 'w' as Color, name: 'Cavalli Bianchi' },
  { channel: 2, code: 'B', color: 'w' as Color, name: 'Alfieri Bianchi' },
  { channel: 3, code: 'R', color: 'w' as Color, name: 'Torri Bianche' },
  { channel: 4, code: 'Q', color: 'w' as Color, name: 'Regine Bianche' },
  { channel: 5, code: 'K', color: 'w' as Color, name: 'Re Bianco' },
  { channel: 6, code: 'p', color: 'b' as Color, name: 'Pedoni Neri' },
  { channel: 7, code: 'n', color: 'b' as Color, name: 'Cavalli Neri' },
  { channel: 8, code: 'b', color: 'b' as Color, name: 'Alfieri Neri' },
  { channel: 9, code: 'r', color: 'b' as Color, name: 'Torri Neri' },
  { channel: 10, code: 'q', color: 'b' as Color, name: 'Regine Nere' },
  { channel: 11, code: 'k', color: 'b' as Color, name: 'Re Nero' },
] as const;

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3.2,
  b: 3.3,
  r: 5.0,
  q: 9.0,
  k: 0,
};

const CENTER_SQUARES = new Set<Square>(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTER = new Set<Square>([
  'c3', 'd3', 'e3', 'f3',
  'c4', 'f4',
  'c5', 'f5',
  'c6', 'd6', 'e6', 'f6',
]);

export interface RLHyperparams {
  epsilon: number;
  epsilonMin: number;
  epsilonDecay: number;
  alpha: number;
  gamma: number;
  imitationWeight: number;
  searchDepth: 1 | 2 | 3;
}

export interface ReplayTransition {
  id: string;
  stateKey: string;
  moveSan: string;
  moveUci: string;
  reward: number;
  nextStateKey: string;
  done: boolean;
  tdError: number;
  source: 'human' | 'bot' | 'selfplay' | 'dataset';
  featuresBefore: number[];
  featuresAfter: number[];
  timestamp: number;
}

export interface EpisodeMetric {
  episode: number;
  totalReward: number;
  epsilon: number;
  winner: 'bot' | 'human' | 'draw' | 'selfplay-w' | 'selfplay-b';
  avgTdError: number;
  plies: number;
  userImitationHits: number;
}

export interface CandidateMoveEval {
  san: string;
  uci: string;
  from: Square;
  to: Square;
  qValue: number;
  policyProb: number;
  valueAfter: number;
  qTableMemory: number;
  featuresAfter: number[];
  /** Depth (in plies) at which `valueAfter` was computed */
  searchDepth: number;
  /** False when the search budget ran out before this move was analysed as deep as the others */
  eligible: boolean;
  /** The move checkmates immediately */
  deliversMate: boolean;
}

export interface RLDecisionSnapshot {
  moveSan: string;
  moveUci: string;
  from: Square;
  to: Square;
  strategy: 'EXPLOIT' | 'EXPLORE' | 'ADAPTIVE';
  epsilonUsed: number;
  stateValueEstimate: number;
  qValue: number;
  policyProb: number;
  candidates: CandidateMoveEval[];
  tdError?: number;
  searchDepthUsed?: number;
  nodesEvaluated?: number;
  /** Win-% points the chosen move gives up compared with the best one (undefined if the move was forced) */
  moveLoss?: number;
  /** Search value of the chosen move from the mover's point of view */
  evalAfter?: number;
  /** Temperature used when the adaptive level picked the move */
  adaptiveTemperature?: number;
}

export interface EloDeltaSummary {
  human: number;
  bot: number;
  result: 'human' | 'bot' | 'draw';
}

export interface RLMemoryState {
  version: number;
  qTable: Record<string, Record<string, number>>;
  valueWeights: number[];
  policyWeights: number[];
  replayBuffer: ReplayTransition[];
  metrics: EpisodeMetric[];
  hyperparams: RLHyperparams;
  botWins: number;
  humanWins: number;
  draws: number;
  userImitationCount: number;
  datasetGamesTrained: number;
  humanElo: number;
  botElo: number;
  lastEloDelta?: EloDeltaSummary | null;
}

export const DEFAULT_INITIAL_ELO = 1200;
const STORAGE_KEY = 'scacchi_rl_lab_memory_v1';
export const MAX_REPLAY_BUFFER = 600;
export const MAX_Q_STATES = 15000;

export function createInitialMemory(): RLMemoryState {
  return {
    version: 3,
    qTable: {},
    valueWeights: new Array(FEATURE_NAMES_IT.length).fill(0),
    policyWeights: new Array(FEATURE_NAMES_IT.length).fill(0),
    replayBuffer: [],
    metrics: [],
    hyperparams: {
      epsilon: 0.35,
      epsilonMin: 0.05,
      epsilonDecay: 0.965,
      alpha: 0.18,
      gamma: 0.92,
      imitationWeight: 1.45,
      searchDepth: 2,
    },
    botWins: 0,
    humanWins: 0,
    draws: 0,
    userImitationCount: 0,
    datasetGamesTrained: 0,
    humanElo: DEFAULT_INITIAL_ELO,
    botElo: DEFAULT_INITIAL_ELO,
    lastEloDelta: null,
  };
}

export function updateEloRatings(
  humanElo: number,
  botElo: number,
  result: 'human' | 'bot' | 'draw',
  kFactor = 32
): {
  humanElo: number;
  botElo: number;
  deltaHuman: number;
  deltaBot: number;
} {
  const safeHuman = Number.isFinite(humanElo) ? humanElo : DEFAULT_INITIAL_ELO;
  const safeBot = Number.isFinite(botElo) ? botElo : DEFAULT_INITIAL_ELO;
  const expectedHuman = 1 / (1 + Math.pow(10, (safeBot - safeHuman) / 400));
  const actualHuman = result === 'human' ? 1 : result === 'draw' ? 0.5 : 0;
  const rawDelta = Math.round(kFactor * (actualHuman - expectedHuman));

  const nextHuman = Math.max(100, Math.round(safeHuman + rawDelta));
  const nextBot = Math.max(100, Math.round(safeBot - rawDelta));

  return {
    humanElo: nextHuman,
    botElo: nextBot,
    deltaHuman: nextHuman - Math.round(safeHuman),
    deltaBot: nextBot - Math.round(safeBot),
  };
}

function padWeightsToFeatureCount(weights: unknown): number[] {
  const target = new Array(FEATURE_NAMES_IT.length).fill(0);
  if (!Array.isArray(weights)) return target;
  for (let i = 0; i < Math.min(weights.length, FEATURE_NAMES_IT.length); i++) {
    const val = Number(weights[i]);
    target[i] = Number.isFinite(val) ? val : 0;
  }
  return target;
}

export function normalizeMemoryState(parsed: Partial<RLMemoryState> | null | undefined): RLMemoryState {
  const base = createInitialMemory();
  if (!parsed || typeof parsed !== 'object') return base;

  let valueWeights = padWeightsToFeatureCount(parsed.valueWeights);
  let policyWeights = padWeightsToFeatureCount(parsed.policyWeights);

  // Rescale legacy v1 weights if they saturated at +-6 due to unbounded bootstrap
  const isSaturatedV1 =
    (parsed.version ?? 1) < 2 &&
    (valueWeights.some((w) => Math.abs(w) >= 5.5) || policyWeights.some((w) => Math.abs(w) >= 5.5));
  if (isSaturatedV1) {
    valueWeights = valueWeights.map((w) => Number((w * 0.18).toFixed(4)));
    policyWeights = policyWeights.map((w) => Number((w * 0.18).toFixed(4)));
  }

  const parsedHumanElo = Number(parsed.humanElo);
  const parsedBotElo = Number(parsed.botElo);
  const parsedDatasetGames = Number(parsed.datasetGamesTrained);

  return {
    ...base,
    ...parsed,
    version: 3,
    valueWeights,
    policyWeights,
    datasetGamesTrained:
      Number.isFinite(parsedDatasetGames) && parsedDatasetGames >= 0
        ? Math.floor(parsedDatasetGames)
        : 0,
    humanElo:
      Number.isFinite(parsedHumanElo) && parsedHumanElo >= 100
        ? Math.round(parsedHumanElo)
        : DEFAULT_INITIAL_ELO,
    botElo:
      Number.isFinite(parsedBotElo) && parsedBotElo >= 100
        ? Math.round(parsedBotElo)
        : DEFAULT_INITIAL_ELO,
    lastEloDelta:
      parsed.lastEloDelta &&
      typeof parsed.lastEloDelta === 'object' &&
      Number.isFinite(Number(parsed.lastEloDelta.human)) &&
      Number.isFinite(Number(parsed.lastEloDelta.bot))
        ? parsed.lastEloDelta
        : null,
    hyperparams: {
      ...base.hyperparams,
      ...(parsed.hyperparams ?? {}),
    },
    replayBuffer: Array.isArray(parsed.replayBuffer) ? parsed.replayBuffer.slice(-MAX_REPLAY_BUFFER) : [],
    metrics: Array.isArray(parsed.metrics) ? parsed.metrics.slice(-200) : [],
    qTable: trimQTableToCapacity(
      parsed.qTable && typeof parsed.qTable === 'object' ? parsed.qTable : {},
      MAX_Q_STATES
    ),
  };
}

function trimQTableToCapacity(
  rawTable: Record<string, Record<string, number>>,
  maxStates: number
): Record<string, Record<string, number>> {
  const keys = Object.keys(rawTable);
  if (keys.length <= maxStates) return rawTable;
  const trimmed: Record<string, Record<string, number>> = {};
  for (const k of keys.slice(-maxStates)) {
    trimmed[k] = rawTable[k];
  }
  return trimmed;
}

function cloneQTableShallow(
  rawTable: Record<string, Record<string, number>>
): Record<string, Record<string, number>> {
  const copy: Record<string, Record<string, number>> = {};
  for (const key in rawTable) {
    if (Object.prototype.hasOwnProperty.call(rawTable, key)) {
      copy[key] = { ...rawTable[key] };
    }
  }
  return copy;
}

export function loadMemoryFromStorage(): RLMemoryState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialMemory();
    const parsed = JSON.parse(raw) as Partial<RLMemoryState>;
    return normalizeMemoryState(parsed);
  } catch {
    return createInitialMemory();
  }
}

export function saveMemoryToStorage(state: RLMemoryState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Graceful fallback if WebView storage quota is tight: keep the most recent states
    try {
      const fallbackQ = trimQTableToCapacity(state.qTable, 4000);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, qTable: fallbackQ }));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
}

/**
 * Compact FEN state key (pieces + turn + castling) for Q-Table lookup
 */
export function getStateKey(fen: string): string {
  const parts = fen.split(' ');
  return `${parts[0]} ${parts[1]} ${parts[2] ?? '-'}`;
}

export function toUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

/**
 * Encodes a FEN board into a 12x8x8 binary tensor (same layout as PyTorch Conv2d input)
 */
export function encodeBoardTensor12x8x8(fen: string): number[][][] {
  const tensor: number[][][] = Array.from({ length: 12 }, () =>
    Array.from({ length: 8 }, () => new Array(8).fill(0))
  );

  const chess = new Chess(fen);
  const board = chess.board();
  const pieceOffset: Record<PieceSymbol, number> = {
    p: 0,
    n: 1,
    b: 2,
    r: 3,
    q: 4,
    k: 5,
  };

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const ch = (cell.color === 'w' ? 0 : 6) + pieceOffset[cell.type];
      tensor[ch][r][c] = 1;
    }
  }

  return tensor;
}

// Piece-Square Tables (centipawn-like positional bonuses from White's perspective: row 0 = rank 8)
const PST_TABLES: Record<PieceSymbol, number[][]> = {
  p: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5, 5, 10, 27, 27, 10, 5, 5],
    [0, 0, 0, 24, 24, 0, 0, 0],
    [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -22, -22, 10, 10, 5],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ],
  n: [
    [-50, -40, -30, -30, -30, -30, -40, -50],
    [-40, -20, 0, 5, 5, 0, -20, -40],
    [-30, 5, 12, 16, 16, 12, 5, -30],
    [-30, 0, 16, 22, 22, 16, 0, -30],
    [-30, 5, 16, 22, 22, 16, 5, -30],
    [-30, 0, 12, 16, 16, 12, 0, -30],
    [-40, -20, 0, 0, 0, 0, -20, -40],
    [-50, -40, -30, -30, -30, -30, -40, -50],
  ],
  b: [
    [-20, -10, -10, -10, -10, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 8, 12, 12, 8, 0, -10],
    [-10, 8, 8, 12, 12, 8, 8, -10],
    [-10, 0, 12, 12, 12, 12, 0, -10],
    [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 6, 0, 0, 0, 0, 6, -10],
    [-20, -10, -10, -10, -10, -10, -10, -20],
  ],
  r: [
    [0, 0, 0, 5, 5, 0, 0, 0],
    [8, 14, 14, 14, 14, 14, 14, 8],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [0, 0, 0, 8, 8, 0, 0, 0],
  ],
  q: [
    [-20, -10, -10, -5, -5, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 5, 5, 5, 0, -10],
    [-5, 0, 5, 5, 5, 5, 0, -5],
    [0, 0, 5, 5, 5, 5, 0, -5],
    [-10, 5, 5, 5, 5, 5, 0, -10],
    [-10, 0, 5, 0, 0, 0, 0, -10],
    [-20, -10, -10, -5, -5, -10, -10, -20],
  ],
  k: [
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-20, -30, -30, -40, -40, -30, -30, -20],
    [-10, -20, -20, -20, -20, -20, -20, -10],
    [18, 18, 0, -10, -10, 0, 18, 18],
    [20, 32, 12, 0, 0, 12, 32, 20],
  ],
};

// Endgame King Piece-Square Table: centralize the King to aid passed pawns and deliver mate
const PST_KING_ENDGAME: number[][] = [
  [-50, -30, -20, -15, -15, -20, -30, -50],
  [-30, -10, 0, 5, 5, 0, -10, -30],
  [-20, 0, 18, 24, 24, 18, 0, -20],
  [-15, 5, 24, 34, 34, 24, 5, -15],
  [-15, 5, 24, 34, 34, 24, 5, -15],
  [-20, 0, 18, 24, 24, 18, 0, -20],
  [-30, -10, 0, 5, 5, 0, -10, -30],
  [-50, -30, -20, -15, -15, -20, -30, -50],
];

/**
 * Reconstructs position occurrence counts for the current game from SAN move history
 * so Alpha-Beta avoids sterile loops and threefold draws when ahead.
 */
export function buildStateCountsFromHistory(historySans: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  const board = new Chess();
  const initialKey = getStateKey(board.fen());
  counts[initialKey] = 1;
  for (const san of historySans) {
    try {
      const mv = board.move(san);
      if (!mv) break;
      const key = getStateKey(board.fen());
      counts[key] = (counts[key] ?? 0) + 1;
    } catch {
      break;
    }
  }
  return counts;
}

/**
 * Extracts 12 normalized interpretable board features from `perspective` point of view,
 * including Piece-Square Tables, Pawn Structure, Open Files, and Bishop Pair.
 */
export function extractBoardFeatures(
  chess: Chess,
  perspective: Color,
  precomputedMoves?: Move[]
): number[] {
  const board = chess.board();
  let myMat = 0;
  let oppMat = 0;
  let myCenter = 0;
  let oppCenter = 0;
  let myDev = 0;
  let oppDev = 0;
  let myPawnPush = 0;
  let oppPawnPush = 0;
  let myKingSafety = 0;
  let oppKingSafety = 0;
  let myPst = 0;
  let oppPst = 0;
  let myBishops = 0;
  let oppBishops = 0;

  const myPawnsByFile = new Array<number>(8).fill(0);
  const oppPawnsByFile = new Array<number>(8).fill(0);
  const myPawnRanks: Array<{ file: number; rankFromHome: number }> = [];
  const oppPawnRanks: Array<{ file: number; rankFromHome: number }> = [];
  const myRookFiles: Array<{ file: number; rankFromHome: number }> = [];
  const oppRookFiles: Array<{ file: number; rankFromHome: number }> = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const val = PIECE_VALUES[cell.type];
      const isMine = cell.color === perspective;
      const rankFromHome = cell.color === 'w' ? 7 - r : r; // 0 = home rank, 7 = promo rank
      const pstRow = cell.color === 'w' ? r : 7 - r;
      const pstVal = PST_TABLES[cell.type][pstRow][c];

      if (isMine) {
        myMat += val;
        myPst += pstVal;
      } else {
        oppMat += val;
        oppPst += pstVal;
      }

      if (CENTER_SQUARES.has(cell.square)) {
        if (isMine) myCenter += 1.0;
        else oppCenter += 1.0;
      } else if (EXTENDED_CENTER.has(cell.square)) {
        if (isMine) myCenter += 0.4;
        else oppCenter += 0.4;
      }

      if ((cell.type === 'n' || cell.type === 'b') && rankFromHome >= 1) {
        if (isMine) myDev += 1;
        else oppDev += 1;
      }

      if (cell.type === 'b') {
        if (isMine) myBishops += 1;
        else oppBishops += 1;
      }

      if (cell.type === 'p') {
        const push = Math.max(0, rankFromHome - 1) / 5;
        if (isMine) {
          myPawnPush += push;
          myPawnsByFile[c] += 1;
          myPawnRanks.push({ file: c, rankFromHome });
        } else {
          oppPawnPush += push;
          oppPawnsByFile[c] += 1;
          oppPawnRanks.push({ file: c, rankFromHome });
        }
      }

      if (cell.type === 'r') {
        if (isMine) myRookFiles.push({ file: c, rankFromHome });
        else oppRookFiles.push({ file: c, rankFromHome });
      }

      if (cell.type === 'k') {
        const onWing = c <= 2 || c >= 6;
        const safe = rankFromHome === 0 && onWing ? 0.6 : rankFromHome >= 2 ? -0.6 : 0;
        if (isMine) myKingSafety += safe;
        else oppKingSafety += safe;
      }
    }
  }

  // Pawn structure: doubled, isolated, and passed pawns
  let myStructure = 0;
  let oppStructure = 0;
  for (let f = 0; f < 8; f++) {
    if (myPawnsByFile[f] > 1) myStructure -= (myPawnsByFile[f] - 1) * 0.35;
    if (oppPawnsByFile[f] > 1) oppStructure -= (oppPawnsByFile[f] - 1) * 0.35;
  }
  for (const p of myPawnRanks) {
    const hasLeft = p.file > 0 && myPawnsByFile[p.file - 1] > 0;
    const hasRight = p.file < 7 && myPawnsByFile[p.file + 1] > 0;
    if (!hasLeft && !hasRight) myStructure -= 0.28;
    const hasEnemyBlocker = oppPawnRanks.some(
      (ep) => Math.abs(ep.file - p.file) <= 1 && 7 - ep.rankFromHome > p.rankFromHome
    );
    if (!hasEnemyBlocker) myStructure += 0.45 + p.rankFromHome * 0.1;
  }
  for (const p of oppPawnRanks) {
    const hasLeft = p.file > 0 && oppPawnsByFile[p.file - 1] > 0;
    const hasRight = p.file < 7 && oppPawnsByFile[p.file + 1] > 0;
    if (!hasLeft && !hasRight) oppStructure -= 0.28;
    const hasEnemyBlocker = myPawnRanks.some(
      (mp) => Math.abs(mp.file - p.file) <= 1 && 7 - mp.rankFromHome > p.rankFromHome
    );
    if (!hasEnemyBlocker) oppStructure += 0.45 + p.rankFromHome * 0.1;
  }

  // Open & semi-open files + 7th-rank bonus for Rooks
  let myRookFileScore = 0;
  let oppRookFileScore = 0;
  for (const rk of myRookFiles) {
    if (myPawnsByFile[rk.file] === 0) {
      myRookFileScore += oppPawnsByFile[rk.file] === 0 ? 0.7 : 0.35;
    }
    if (rk.rankFromHome === 6) myRookFileScore += 0.4;
  }
  for (const rk of oppRookFiles) {
    if (oppPawnsByFile[rk.file] === 0) {
      oppRookFileScore += myPawnsByFile[rk.file] === 0 ? 0.7 : 0.35;
    }
    if (rk.rankFromHome === 6) oppRookFileScore += 0.4;
  }

  const materialBalance = Math.max(-1, Math.min(1, (myMat - oppMat) / 14));
  const centerControl = Math.max(-1, Math.min(1, (myCenter - oppCenter) / 4));
  const pieceDevelopment = Math.max(-1, Math.min(1, (myDev - oppDev) / 4));
  const kingSafety = Math.max(-1, Math.min(1, myKingSafety - oppKingSafety));
  const pawnAdvancement = Math.max(-1, Math.min(1, (myPawnPush - oppPawnPush) / 3));
  const pstBalance = Math.max(-1, Math.min(1, (myPst - oppPst) / 160));
  const pawnStructure = Math.max(-1, Math.min(1, (myStructure - oppStructure) / 2.5));
  const openFiles = Math.max(-1, Math.min(1, (myRookFileScore - oppRookFileScore) / 2.0));
  const bishopPair = (myBishops >= 2 ? 0.6 : 0) - (oppBishops >= 2 ? 0.6 : 0);

  const turnColor = chess.turn();
  const isMyTurn = turnColor === perspective;
  const defenderColor: Color = turnColor === 'w' ? 'b' : 'w';
  const legalMoves = precomputedMoves ?? chess.moves({ verbose: true });
  const mobilityRaw = Math.min(1, legalMoves.length / 40);
  const mobility = isMyTurn ? mobilityRaw : -mobilityRaw * 0.2;

  // True tactical threat: undefended captures or favorable exchanges (e.g. pawn attacks queen)
  let maxNetThreat = 0;
  for (const mv of legalMoves) {
    if (mv.captured) {
      const targetVal = PIECE_VALUES[mv.captured];
      const attackerVal = PIECE_VALUES[mv.piece];
      const isDefended = !mv.flags.includes('e') && chess.isAttacked(mv.to, defenderColor);
      const netGain = !isDefended ? targetVal : Math.max(0, targetVal - attackerVal);
      if (netGain > maxNetThreat) {
        maxNetThreat = netGain;
      }
    }
  }
  const normalizedThreat = Math.min(1, maxNetThreat / 9.0);
  const captureThreat = isMyTurn ? normalizedThreat : -normalizedThreat;
  const checkBonus = chess.inCheck() ? (isMyTurn ? -0.8 : 0.8) : 0;

  return [
    materialBalance,
    centerControl,
    pieceDevelopment,
    kingSafety,
    mobility,
    pawnAdvancement,
    captureThreat,
    checkBonus,
    pstBalance,
    pawnStructure,
    openFiles,
    bishopPair,
  ];
}

function dot(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

function softmax(values: number[], temperature = 1.0): number[] {
  if (values.length === 0) return [];
  const scaled = values.map((v) => v / Math.max(0.1, temperature));
  const maxVal = Math.max(...scaled);
  const exps = scaled.map((v) => Math.exp(Math.max(-20, Math.min(20, v - maxVal))));
  const sum = exps.reduce((acc, v) => acc + v, 0) || 1;
  return exps.map((v) => v / sum);
}

function orderMovesForSearch(
  moves: Move[],
  stateQ: Record<string, number>,
  ttBestMoveUci?: string
): Move[] {
  return [...moves].sort((a, b) => {
    const uciA = toUci(a);
    const uciB = toUci(b);
    const scoreA =
      (ttBestMoveUci && uciA === ttBestMoveUci ? 10000 : 0) +
      (a.captured ? PIECE_VALUES[a.captured] * 10 - PIECE_VALUES[a.piece] : 0) +
      (a.promotion ? 8 : 0) +
      (a.san.includes('+') ? 2 : 0) +
      (CENTER_SQUARES.has(a.to) ? 0.9 : EXTENDED_CENTER.has(a.to) ? 0.45 : 0) +
      (a.piece === 'n' || a.piece === 'b' ? 0.25 : 0) +
      (stateQ[uciA] ?? 0);
    const scoreB =
      (ttBestMoveUci && uciB === ttBestMoveUci ? 10000 : 0) +
      (b.captured ? PIECE_VALUES[b.captured] * 10 - PIECE_VALUES[b.piece] : 0) +
      (b.promotion ? 8 : 0) +
      (b.san.includes('+') ? 2 : 0) +
      (CENTER_SQUARES.has(b.to) ? 0.9 : EXTENDED_CENTER.has(b.to) ? 0.45 : 0) +
      (b.piece === 'n' || b.piece === 'b' ? 0.25 : 0) +
      (stateQ[uciB] ?? 0);
    return scoreB - scoreA;
  });
}

/**
 * Ultra-fast static board evaluation (zero chess.moves() allocation) for deep Alpha-Beta/Quiescence leaves.
 */
function evaluateLeafStatic(
  chess: Chess,
  memory: RLMemoryState,
  perspective: Color
): number {
  const board = chess.board();
  let myMat = 0;
  let oppMat = 0;
  let myMinorMajorMat = 0;
  let oppMinorMajorMat = 0;
  let myCenter = 0;
  let oppCenter = 0;
  let myDev = 0;
  let oppDev = 0;
  let myPawnPush = 0;
  let oppPawnPush = 0;
  let myKingPos: { r: number; c: number; rankFromHome: number } | null = null;
  let oppKingPos: { r: number; c: number; rankFromHome: number } | null = null;
  let myPst = 0;
  let oppPst = 0;
  let myBishops = 0;
  let oppBishops = 0;

  const myPawnsByFile = new Array<number>(8).fill(0);
  const oppPawnsByFile = new Array<number>(8).fill(0);
  const myRookFiles: Array<{ file: number; rankFromHome: number }> = [];
  const oppRookFiles: Array<{ file: number; rankFromHome: number }> = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const val = PIECE_VALUES[cell.type];
      const isMine = cell.color === perspective;
      const rankFromHome = cell.color === 'w' ? 7 - r : r;
      const pstRow = cell.color === 'w' ? r : 7 - r;

      if (cell.type === 'k') {
        if (isMine) myKingPos = { r, c, rankFromHome };
        else oppKingPos = { r, c, rankFromHome };
      } else {
        const pstVal = PST_TABLES[cell.type][pstRow][c];
        if (isMine) {
          myMat += val;
          myPst += pstVal;
          if (cell.type !== 'p') myMinorMajorMat += val;
        } else {
          oppMat += val;
          oppPst += pstVal;
          if (cell.type !== 'p') oppMinorMajorMat += val;
        }
      }

      if (CENTER_SQUARES.has(cell.square)) {
        if (isMine) myCenter += 1.0;
        else oppCenter += 1.0;
      } else if (EXTENDED_CENTER.has(cell.square)) {
        if (isMine) myCenter += 0.4;
        else oppCenter += 0.4;
      }

      if ((cell.type === 'n' || cell.type === 'b') && rankFromHome >= 1) {
        if (isMine) myDev += 1;
        else oppDev += 1;
      }

      if (cell.type === 'b') {
        if (isMine) myBishops += 1;
        else oppBishops += 1;
      }

      if (cell.type === 'p') {
        const push = Math.max(0, rankFromHome - 1) / 5;
        if (isMine) {
          myPawnPush += push;
          myPawnsByFile[c] += 1;
        } else {
          oppPawnPush += push;
          oppPawnsByFile[c] += 1;
        }
      }

      if (cell.type === 'r') {
        if (isMine) myRookFiles.push({ file: c, rankFromHome });
        else oppRookFiles.push({ file: c, rankFromHome });
      }
    }
  }

  // Smooth Middlegame -> Endgame phase blending (0 = opening/mid, 1 = pure endgame)
  const totalMinorMajor = myMinorMajorMat + oppMinorMajorMat;
  const endgameWeight = Math.max(0, Math.min(1, 1 - totalMinorMajor / 28));

  let myKingSafety = 0;
  let oppKingSafety = 0;
  if (myKingPos) {
    const pstRow = perspective === 'w' ? myKingPos.r : 7 - myKingPos.r;
    const midK = PST_TABLES.k[pstRow][myKingPos.c];
    const endK = PST_KING_ENDGAME[pstRow][myKingPos.c];
    myPst += midK * (1 - endgameWeight) + endK * endgameWeight;
    const onWing = myKingPos.c <= 2 || myKingPos.c >= 6;
    const rawSafe = myKingPos.rankFromHome === 0 && onWing ? 0.6 : myKingPos.rankFromHome >= 2 ? -0.6 : 0;
    myKingSafety = rawSafe * (1 - endgameWeight);
  }
  if (oppKingPos) {
    const oppColor: Color = perspective === 'w' ? 'b' : 'w';
    const pstRow = oppColor === 'w' ? oppKingPos.r : 7 - oppKingPos.r;
    const midK = PST_TABLES.k[pstRow][oppKingPos.c];
    const endK = PST_KING_ENDGAME[pstRow][oppKingPos.c];
    oppPst += midK * (1 - endgameWeight) + endK * endgameWeight;
    const onWing = oppKingPos.c <= 2 || oppKingPos.c >= 6;
    const rawSafe = oppKingPos.rankFromHome === 0 && onWing ? 0.6 : oppKingPos.rankFromHome >= 2 ? -0.6 : 0;
    oppKingSafety = rawSafe * (1 - endgameWeight);
  }

  // Endgame Mop-Up Evaluation: force losing King to the edge/corner and bring winning King close
  let mopUpBonus = 0;
  const matDiff = myMat - oppMat;
  if (myKingPos && oppKingPos) {
    const kingManhattan = Math.abs(myKingPos.r - oppKingPos.r) + Math.abs(myKingPos.c - oppKingPos.c);
    if (matDiff >= 2.5 && oppMinorMajorMat <= 6.5) {
      const oppCenterDist = Math.abs(oppKingPos.r - 3.5) + Math.abs(oppKingPos.c - 3.5);
      mopUpBonus = oppCenterDist * 0.14 + (14 - kingManhattan) * 0.09;
    } else if (matDiff <= -2.5 && myMinorMajorMat <= 6.5) {
      const myCenterDist = Math.abs(myKingPos.r - 3.5) + Math.abs(myKingPos.c - 3.5);
      mopUpBonus = -(myCenterDist * 0.14 + (14 - kingManhattan) * 0.09);
    }
  }

  let myStructure = 0;
  let oppStructure = 0;
  for (let f = 0; f < 8; f++) {
    if (myPawnsByFile[f] > 1) myStructure -= (myPawnsByFile[f] - 1) * 0.35;
    if (oppPawnsByFile[f] > 1) oppStructure -= (oppPawnsByFile[f] - 1) * 0.35;
  }

  let myRookFileScore = 0;
  let oppRookFileScore = 0;
  for (const rk of myRookFiles) {
    if (myPawnsByFile[rk.file] === 0) {
      myRookFileScore += oppPawnsByFile[rk.file] === 0 ? 0.7 : 0.35;
    }
    if (rk.rankFromHome === 6) myRookFileScore += 0.4;
  }
  for (const rk of oppRookFiles) {
    if (oppPawnsByFile[rk.file] === 0) {
      oppRookFileScore += myPawnsByFile[rk.file] === 0 ? 0.7 : 0.35;
    }
    if (rk.rankFromHome === 6) oppRookFileScore += 0.4;
  }

  const materialBalance = Math.max(-1, Math.min(1, matDiff / 14));
  const centerControl = Math.max(-1, Math.min(1, (myCenter - oppCenter) / 4));
  const pieceDevelopment = Math.max(-1, Math.min(1, (myDev - oppDev) / 4));
  const kingSafety = Math.max(-1, Math.min(1, myKingSafety - oppKingSafety));
  const pawnAdvancement = Math.max(-1, Math.min(1, (myPawnPush - oppPawnPush) / 3));
  const pstBalance = Math.max(-1, Math.min(1, (myPst - oppPst) / 160));
  const pawnStructure = Math.max(-1, Math.min(1, (myStructure - oppStructure) / 2.5));
  const openFiles = Math.max(-1, Math.min(1, (myRookFileScore - oppRookFileScore) / 2.0));
  const bishopPair = (myBishops >= 2 ? 0.6 : 0) - (oppBishops >= 2 ? 0.6 : 0);
  const isMyTurn = chess.turn() === perspective;
  const checkBonus = chess.inCheck() ? (isMyTurn ? -0.8 : 0.8) : 0;

  const w = memory.valueWeights;
  const learnedValue =
    (w[0] ?? 0) * materialBalance +
    (w[1] ?? 0) * centerControl +
    (w[2] ?? 0) * pieceDevelopment +
    (w[3] ?? 0) * kingSafety +
    (w[5] ?? 0) * pawnAdvancement +
    (w[7] ?? 0) * checkBonus +
    (w[8] ?? 0) * pstBalance +
    (w[9] ?? 0) * pawnStructure +
    (w[10] ?? 0) * openFiles +
    (w[11] ?? 0) * bishopPair;

  const tacticalPrior =
    matDiff * 0.65 +
    centerControl * 0.2 +
    pieceDevelopment * 0.16 +
    checkBonus * 0.16 +
    pstBalance * 0.28 +
    pawnStructure * 0.22 +
    openFiles * 0.18 +
    bishopPair * 0.14 +
    pawnAdvancement * (0.2 * endgameWeight) +
    mopUpBonus;

  return learnedValue + tacticalPrior;
}

function evaluateTerminalOrStatic(
  chess: Chess,
  memory: RLMemoryState,
  perspective: Color,
  plyFromRoot: number,
  rawMoves: Move[]
): number {
  if (rawMoves.length === 0) {
    if (chess.inCheck()) {
      return (chess.turn() === perspective ? -1 : 1) * (50 - plyFromRoot * 0.5);
    }
    return -0.2;
  }
  return evaluateLeafStatic(chess, memory, perspective);
}

type TTFlag = 'EXACT' | 'LOWER' | 'UPPER';

interface TTEntry {
  depth: number;
  score: number;
  flag: TTFlag;
  bestMoveUci?: string;
}

interface SearchBudget {
  nodes: number;
  maxNodes: number;
  deadlineMs: number;
  maxQDepth: number;
  tt: Map<string, TTEntry>;
}

const MAX_TT_ENTRIES = 16000;

/**
 * Quiescence Search: resolves captures & promotions beyond depth 0 to avoid the horizon effect.
 */
function quiescenceRL(
  chess: Chess,
  qDepth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  perspective: Color,
  memory: RLMemoryState,
  plyFromRoot: number,
  budget: SearchBudget,
  precomputedMoves?: Move[]
): number {
  budget.nodes += 1;

  if (precomputedMoves && precomputedMoves.length === 0) {
    return evaluateTerminalOrStatic(chess, memory, perspective, plyFromRoot, precomputedMoves);
  }

  const standPat = evaluateLeafStatic(chess, memory, perspective);

  if (qDepth <= 0 || budget.nodes >= budget.maxNodes || Date.now() >= budget.deadlineMs) {
    return standPat;
  }

  if (maximizing) {
    if (standPat >= beta) return beta;
    if (standPat + 6.5 < alpha) return alpha; // Delta pruning
    if (standPat > alpha) alpha = standPat;

    const rawMoves = precomputedMoves ?? chess.moves({ verbose: true });
    if (rawMoves.length === 0) {
      return evaluateTerminalOrStatic(chess, memory, perspective, plyFromRoot, rawMoves);
    }

    const tacticalMoves = orderMovesForSearch(
      rawMoves.filter((m) => Boolean(m.captured || m.promotion)),
      {}
    );
    for (const mv of tacticalMoves) {
      chess.move(mv);
      const score = quiescenceRL(
        chess,
        qDepth - 1,
        alpha,
        beta,
        false,
        perspective,
        memory,
        plyFromRoot + 1,
        budget
      );
      chess.undo();
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
      if (budget.nodes >= budget.maxNodes || Date.now() >= budget.deadlineMs) break;
    }
    return alpha;
  } else {
    if (standPat <= alpha) return alpha;
    if (standPat - 6.5 > beta) return beta; // Delta pruning
    if (standPat < beta) beta = standPat;

    const rawMoves = precomputedMoves ?? chess.moves({ verbose: true });
    if (rawMoves.length === 0) {
      return evaluateTerminalOrStatic(chess, memory, perspective, plyFromRoot, rawMoves);
    }

    const tacticalMoves = orderMovesForSearch(
      rawMoves.filter((m) => Boolean(m.captured || m.promotion)),
      {}
    );
    for (const mv of tacticalMoves) {
      chess.move(mv);
      const score = quiescenceRL(
        chess,
        qDepth - 1,
        alpha,
        beta,
        true,
        perspective,
        memory,
        plyFromRoot + 1,
        budget
      );
      chess.undo();
      if (score <= alpha) return alpha;
      if (score < beta) beta = score;
      if (budget.nodes >= budget.maxNodes || Date.now() >= budget.deadlineMs) break;
    }
    return beta;
  }
}

function alphaBetaRL(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  perspective: Color,
  memory: RLMemoryState,
  plyFromRoot: number,
  budget: SearchBudget,
  precomputedMoves?: Move[]
): number {
  budget.nodes += 1;
  const origAlpha = alpha;
  const origBeta = beta;
  const stateKey = getStateKey(chess.fen());
  const ttKey = `${stateKey}|${maximizing ? '1' : '0'}`;
  const ttHit = budget.tt.get(ttKey);

  if (ttHit && ttHit.depth >= depth) {
    if (ttHit.flag === 'EXACT') return ttHit.score;
    if (ttHit.flag === 'LOWER') alpha = Math.max(alpha, ttHit.score);
    else if (ttHit.flag === 'UPPER') beta = Math.min(beta, ttHit.score);
    if (alpha >= beta) return ttHit.score;
  }

  if (depth <= 0) {
    return quiescenceRL(
      chess,
      budget.maxQDepth,
      alpha,
      beta,
      maximizing,
      perspective,
      memory,
      plyFromRoot,
      budget,
      precomputedMoves
    );
  }

  const rawMoves = precomputedMoves ?? chess.moves({ verbose: true });

  if (
    rawMoves.length === 0 ||
    chess.isInsufficientMaterial() ||
    chess.isThreefoldRepetition() ||
    chess.isDrawByFiftyMoves()
  ) {
    return evaluateTerminalOrStatic(chess, memory, perspective, plyFromRoot, rawMoves);
  }

  if (budget.nodes >= budget.maxNodes || Date.now() >= budget.deadlineMs) {
    return evaluateLeafStatic(chess, memory, perspective);
  }

  const stateQ = memory.qTable[stateKey] ?? {};
  const moves = orderMovesForSearch(rawMoves, stateQ, ttHit?.bestMoveUci);

  let bestMoveUci: string | undefined;
  let best: number;

  if (maximizing) {
    best = -Infinity;
    for (const mv of moves) {
      chess.move(mv);
      const isTactical = Boolean(mv.captured || mv.promotion);
      const val =
        depth - 1 <= 0
          ? quiescenceRL(
              chess,
              isTactical ? budget.maxQDepth : Math.min(1, budget.maxQDepth),
              alpha,
              beta,
              false,
              perspective,
              memory,
              plyFromRoot + 1,
              budget
            )
          : alphaBetaRL(
              chess,
              depth - 1,
              alpha,
              beta,
              false,
              perspective,
              memory,
              plyFromRoot + 1,
              budget
            );
      chess.undo();
      if (val > best) {
        best = val;
        bestMoveUci = toUci(mv);
      }
      if (best > alpha) alpha = best;
      if (alpha >= beta || budget.nodes >= budget.maxNodes || Date.now() >= budget.deadlineMs) {
        break;
      }
    }
  } else {
    best = Infinity;
    for (const mv of moves) {
      chess.move(mv);
      const isTactical = Boolean(mv.captured || mv.promotion);
      const val =
        depth - 1 <= 0
          ? quiescenceRL(
              chess,
              isTactical ? budget.maxQDepth : Math.min(1, budget.maxQDepth),
              alpha,
              beta,
              true,
              perspective,
              memory,
              plyFromRoot + 1,
              budget
            )
          : alphaBetaRL(
              chess,
              depth - 1,
              alpha,
              beta,
              true,
              perspective,
              memory,
              plyFromRoot + 1,
              budget
            );
      chess.undo();
      if (val < best) {
        best = val;
        bestMoveUci = toUci(mv);
      }
      if (best < beta) beta = best;
      if (alpha >= beta || budget.nodes >= budget.maxNodes || Date.now() >= budget.deadlineMs) {
        break;
      }
    }
  }

  if (budget.nodes < budget.maxNodes && Date.now() < budget.deadlineMs && budget.tt.size < MAX_TT_ENTRIES) {
    const flag: TTFlag =
      best <= origAlpha ? 'UPPER' : best >= origBeta ? 'LOWER' : 'EXACT';
    budget.tt.set(ttKey, { depth, score: best, flag, bestMoveUci });
  }

  return best;
}

/** Depth-3 values are trusted only once at least this many root moves were searched that deep. */
const MIN_ROOT_MOVES_FOR_DEPTH3 = 4;

/** Above this |value| the search already found a forced mate: no need to search the move deeper. */
const MATE_SCORE_THRESHOLD = 40;

function sampleByWeight<T>(items: T[], weights: number[]): T {
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (!(total > 0)) return items[0];
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * Evaluates all legal moves from the current position using Q-Table + Policy/Value weights
 * optionally backed by Minimax Alpha-Beta + Quiescence + Transposition Table.
 *
 * Moves are only compared at the same search depth. When the node/time budget runs out
 * in the middle of a pass, the moves that were not reached are returned with `eligible: false`
 * instead of competing with a shallower score (the static score cannot see hanging pieces).
 */
export function evaluateLegalMoves(
  chess: Chess,
  memory: RLMemoryState,
  perspective: Color,
  depthOverride?: 1 | 2 | 3,
  fastMode = false,
  recentStateCounts?: Record<string, number>
): {
  candidates: CandidateMoveEval[];
  stateValueEstimate: number;
  nodesEvaluated: number;
  depthUsed: number;
} {
  const depthRequested = depthOverride ?? memory.hyperparams.searchDepth ?? 2;
  const stateKey = getStateKey(chess.fen());
  const currentFeatures = extractBoardFeatures(chess, perspective);
  const stateValueEstimate = dot(memory.valueWeights, currentFeatures);
  const rawMoves = chess.moves({ verbose: true });

  if (rawMoves.length === 0) {
    return { candidates: [], stateValueEstimate, nodesEvaluated: 0, depthUsed: depthRequested };
  }

  const stateQ = memory.qTable[stateKey] ?? {};
  const legalMoves = depthRequested > 1 ? orderMovesForSearch(rawMoves, stateQ) : rawMoves;

  const budget: SearchBudget = {
    nodes: 0,
    maxNodes: fastMode ? 2800 : depthRequested >= 3 ? 20000 : 10000,
    deadlineMs: Date.now() + (fastMode ? 180 : depthRequested >= 3 ? 1200 : 700),
    maxQDepth: fastMode ? 1 : 2,
    tt: new Map<string, TTEntry>(),
  };
  const budgetLeft = (): boolean => budget.nodes < budget.maxNodes && Date.now() < budget.deadlineMs;

  const workBoard = new Chess(chess.fen());

  interface RootEvalEntry {
    mv: Move;
    uci: string;
    qTableMemory: number;
    policyLogit: number;
    featuresAfter: number[];
    /** scoreAt[d] = value of the move searched at depth d (1 = static evaluation right after the move) */
    scoreAt: Record<number, number>;
    /** Deepest depth this move was completely searched at */
    depthReached: number;
    isTerminalOrDraw: boolean;
    deliversMate: boolean;
    seenCount: number;
  }

  const computeRepAdjustment = (seenCount: number, valAfter: number): number => {
    if (seenCount <= 0 || Math.abs(valAfter) >= 40) return 0;
    if (seenCount >= 2) {
      if (valAfter > 0.3) return -4.5;
      if (valAfter >= -0.8) return -0.9;
      return 0.6; // Smart contempt: seek threefold draw if clearly losing
    }
    // Seen once before in the same game
    if (valAfter > 0.3) return -0.65;
    if (valAfter >= -0.6) return -0.22;
    return 0;
  };

  const valueAt = (entry: RootEvalEntry, depth: number): number =>
    entry.scoreAt[Math.min(depth, entry.depthReached)];

  const orderingScore = (entry: RootEvalEntry, depth: number): number => {
    const value = valueAt(entry, depth);
    const capBonus = depth === 1 && entry.mv.captured ? PIECE_VALUES[entry.mv.captured] * 0.45 : 0;
    return (
      value +
      capBonus +
      0.25 * entry.qTableMemory +
      computeRepAdjustment(entry.seenCount, value) +
      0.18 * entry.policyLogit
    );
  };

  // Pass 1 (full-width 1-ply static eval across ALL legal moves)
  const rootEntries: RootEvalEntry[] = [];

  for (const mv of legalMoves) {
    const uci = toUci(mv);
    workBoard.move(mv);
    budget.nodes += 1;

    const oppMoves = workBoard.moves({ verbose: true });
    const featuresAfter = extractBoardFeatures(workBoard, perspective, oppMoves);
    const deltaFeatures = featuresAfter.map((f, idx) => f - currentFeatures[idx]);
    const policyLogit = dot(memory.policyWeights, deltaFeatures);
    const qTableMemory = stateQ[uci] ?? 0;

    const nextKey = getStateKey(workBoard.fen());
    const seenCount = recentStateCounts?.[nextKey] ?? 0;

    let valueAfter: number;
    let isTerminalOrDraw = false;
    const deliversMate = oppMoves.length === 0 && workBoard.inCheck();
    if (oppMoves.length === 0) {
      valueAfter = deliversMate ? 50 : -0.2;
      isTerminalOrDraw = true;
    } else if (
      workBoard.isInsufficientMaterial() ||
      workBoard.isThreefoldRepetition() ||
      workBoard.isDrawByFiftyMoves()
    ) {
      valueAfter = -0.2;
      isTerminalOrDraw = true;
    } else {
      valueAfter = evaluateLeafStatic(workBoard, memory, perspective);
    }

    workBoard.undo();
    rootEntries.push({
      mv,
      uci,
      qTableMemory,
      policyLogit,
      featuresAfter,
      // A finished game has an exact value at every depth
      scoreAt: isTerminalOrDraw ? { 1: valueAfter, 2: valueAfter, 3: valueAfter } : { 1: valueAfter },
      depthReached: isTerminalOrDraw ? 3 : 1,
      isTerminalOrDraw,
      deliversMate,
      seenCount,
    });
  }

  // Pass 2 (2-ply Alpha-Beta + Quiescence in best-first order)
  if (depthRequested >= 2) {
    rootEntries.sort((a, b) => orderingScore(b, 1) - orderingScore(a, 1));

    for (const entry of rootEntries) {
      if (!budgetLeft()) break;
      if (entry.isTerminalOrDraw) continue;

      workBoard.move(entry.mv);
      const val2 = alphaBetaRL(workBoard, 1, -Infinity, Infinity, false, perspective, memory, 1, budget);
      workBoard.undo();
      // A search cut short by the budget is incomplete: keep it out
      if (budgetLeft()) {
        entry.scoreAt[2] = val2;
        entry.depthReached = 2;
      }
    }
  }

  // Pass 3 (depth 3): refine the moves in best-first order
  if (depthRequested >= 3) {
    for (const entry of rootEntries) {
      if (entry.depthReached === 2 && Math.abs(entry.scoreAt[2]) >= MATE_SCORE_THRESHOLD) {
        entry.scoreAt[3] = entry.scoreAt[2];
        entry.depthReached = 3;
      }
    }

    rootEntries.sort((a, b) => orderingScore(b, 2) - orderingScore(a, 2));
    for (const entry of rootEntries) {
      if (!budgetLeft()) break;
      // Skip finished games, mates already found and moves not reached at depth 2
      if (entry.depthReached !== 2) continue;

      workBoard.move(entry.mv);
      const val3 = alphaBetaRL(workBoard, 2, -Infinity, Infinity, false, perspective, memory, 1, budget);
      workBoard.undo();
      if (budgetLeft()) {
        entry.scoreAt[3] = val3;
        entry.depthReached = 3;
      }
    }
  }

  // Pick the depth at which all eligible moves are compared. Depth 2 is used as soon as one move
  // reached it (anything searched beats a static score); depth 3 needs a few searched moves.
  const searchable = rootEntries.filter((e) => !e.isTerminalOrDraw);
  let evalDepth = 1;
  for (let d = 2; d <= depthRequested && searchable.length > 0; d++) {
    const reached = searchable.filter((e) => e.depthReached >= d).length;
    const needed = d === 2 ? 1 : Math.min(MIN_ROOT_MOVES_FOR_DEPTH3, searchable.length);
    if (reached < needed) break;
    evalDepth = d;
  }

  const qMemWeight = evalDepth > 1 ? 0.25 : 0.4;
  const policyWeight = evalDepth > 1 ? 0.18 : 0.25;

  const rawCandidates: Omit<CandidateMoveEval, 'policyProb'>[] = rootEntries.map((entry) => {
    const value = valueAt(entry, evalDepth);
    return {
      san: entry.mv.san,
      uci: entry.uci,
      from: entry.mv.from,
      to: entry.mv.to,
      qValue:
        qMemWeight * entry.qTableMemory +
        value +
        computeRepAdjustment(entry.seenCount, value) +
        policyWeight * entry.policyLogit,
      valueAfter: value,
      qTableMemory: entry.qTableMemory,
      featuresAfter: entry.featuresAfter,
      searchDepth: Math.min(evalDepth, entry.depthReached),
      eligible: entry.depthReached >= evalDepth,
      deliversMate: entry.deliversMate,
    };
  });

  const eligibleProbs = softmax(
    rawCandidates.filter((c) => c.eligible).map((c) => c.qValue),
    0.22
  );
  let probIdx = 0;
  const candidates: CandidateMoveEval[] = rawCandidates
    .map((c) => ({ ...c, policyProb: c.eligible ? eligibleProbs[probIdx++] : 0 }))
    // Eligible moves first (best to worst), then the ones the search did not reach
    .sort((a, b) => (a.eligible === b.eligible ? b.qValue - a.qValue : a.eligible ? -1 : 1));

  return { candidates, stateValueEstimate, nodesEvaluated: budget.nodes, depthUsed: evalDepth };
}

export interface AdaptivePlayOptions {
  /**
   * Temperature in win-probability points. A move is chosen with weight exp(-loss / temperature),
   * where loss is how many win-% points it gives up compared with the best move.
   * About 0.3 plays almost perfectly, 10 makes frequent inaccuracies, 30+ frequent blunders.
   */
  temperature: number;
}

/**
 * Selects a move for the RL agent.
 * Without `adaptive`: Epsilon-Greedy over Q(s,a).
 * With `adaptive`: samples moves by how much they lose, so the bot can play at a chosen level.
 */
export function selectRLMove(
  chess: Chess,
  memory: RLMemoryState,
  depthOverride?: 1 | 2 | 3,
  fastMode = false,
  recentStateCounts?: Record<string, number>,
  adaptive?: AdaptivePlayOptions
): RLDecisionSnapshot | null {
  const perspective = chess.turn();
  const { candidates, stateValueEstimate, nodesEvaluated, depthUsed } = evaluateLegalMoves(
    chess,
    memory,
    perspective,
    depthOverride,
    fastMode,
    recentStateCounts
  );
  if (candidates.length === 0) return null;

  // Only moves analysed at the comparison depth can be played
  const eligible = candidates.filter((c) => c.eligible);
  const pool = eligible.length > 0 ? eligible : candidates;
  const bestQ = pool[0].qValue;
  const eps = memory.hyperparams.epsilon;
  let chosen: CandidateMoveEval;
  let strategy: RLDecisionSnapshot['strategy'];

  if (adaptive) {
    strategy = 'ADAPTIVE';
    // Always finish the game with mate in one, even when playing weaker on purpose
    const mateInOne = pool.find((c) => c.deliversMate);
    if (mateInOne) {
      chosen = mateInOne;
    } else {
      const temperature = Math.max(0.05, adaptive.temperature);
      const weights = pool.map((c) => Math.exp(-winPercentLoss(bestQ, c.qValue) / temperature));
      chosen = sampleByWeight(pool, weights);
    }
  } else {
    const hasForcedMate = bestQ >= 40;
    const explore = !hasForcedMate && Math.random() < eps;
    strategy = explore ? 'EXPLORE' : 'EXPLOIT';

    if (explore) {
      // Tactical-safe exploration: only sample within 0.30 pts (< half a pawn = 0.65),
      // so the bot never skips a free Pawn, Knight, Bishop, Rook, or Queen to explore.
      const maxDiff = depthUsed > 1 ? 0.3 : 0.38;
      const safePool = pool.filter((c) => bestQ - c.qValue <= maxDiff);
      const explorePool = safePool.length > 0 ? safePool : [pool[0]];
      chosen = sampleByWeight(
        explorePool,
        explorePool.map((c) => c.policyProb)
      );
    } else {
      // Tie-break uniformly among top ties (critical when weights are all 0 at start)
      const tied = pool.filter((c) => Math.abs(c.qValue - bestQ) < 1e-6);
      chosen = tied[Math.floor(Math.random() * tied.length)];
    }
  }

  // How many win-% points the chosen move gives up (undefined when there was no real choice)
  const bestValue = Math.max(...pool.map((c) => c.valueAfter));
  const moveLoss = pool.length >= 2 ? winPercentLoss(bestValue, chosen.valueAfter) : undefined;

  // Show the top candidates, making sure the move actually played is among them
  const shownCandidates = candidates.slice(0, 6);
  if (!shownCandidates.some((c) => c.uci === chosen.uci)) {
    shownCandidates[shownCandidates.length - 1] = chosen;
  }

  return {
    moveSan: chosen.san,
    moveUci: chosen.uci,
    from: chosen.from,
    to: chosen.to,
    strategy,
    epsilonUsed: eps,
    stateValueEstimate,
    qValue: chosen.qValue,
    policyProb: chosen.policyProb,
    candidates: shownCandidates,
    searchDepthUsed: depthUsed,
    nodesEvaluated,
    moveLoss,
    evalAfter: chosen.valueAfter,
    adaptiveTemperature: adaptive?.temperature,
  };
}

/**
 * Computes exact raw Material Value Difference (MVD) from `perspective`'s point of view.
 */
export function computeMaterialValueDifference(chess: Chess, perspective: Color): number {
  const board = chess.board();
  let myMat = 0;
  let oppMat = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const val = PIECE_VALUES[cell.type];
      if (cell.color === perspective) myMat += val;
      else oppMat += val;
    }
  }

  return myMat - oppMat;
}

/**
 * Evaluates a signed tactical threat score on `chess` from `perspective`'s point of view
 * based on legal capture Material Value Differences and defended/undefended status.
 * Negative when the opponent has profitable/undefended captures against `perspective` (hanging pieces);
 * positive when `perspective` threatens the opponent's pieces.
 */
export function evaluateCaptureThreatScore(chess: Chess, perspective: Color): number {
  const turnColor = chess.turn();
  const isPerspectiveToMove = turnColor === perspective;
  const defenderColor: Color = turnColor === 'w' ? 'b' : 'w';
  const legalMoves = chess.moves({ verbose: true });

  // Deduplicate by target square (keep the most damaging capture per threatened piece)
  const threatBySquare = new Map<Square, number>();

  for (const mv of legalMoves) {
    if (!mv.captured) continue;
    const targetVal = PIECE_VALUES[mv.captured];
    const attackerVal = PIECE_VALUES[mv.piece];
    const isDefended = !mv.flags.includes('e') && chess.isAttacked(mv.to, defenderColor);

    // Undefended piece loses full target value; defended piece loses only positive MVD (target - attacker)
    const captureMvd = !isDefended ? targetVal : Math.max(0, targetVal - attackerVal);
    if (captureMvd <= 0) continue;

    // Ignore minor 1-pawn tension for heavy hanging penalties; punish undefended pieces (>= 3.0) strongly
    const weightedThreat =
      targetVal < 2.5
        ? captureMvd * 0.18
        : !isDefended
          ? captureMvd * 1.15
          : captureMvd * 0.85;
    const prev = threatBySquare.get(mv.to) ?? 0;
    if (weightedThreat > prev) {
      threatBySquare.set(mv.to, weightedThreat);
    }
  }

  if (threatBySquare.size === 0) return 0;

  const sortedThreats = Array.from(threatBySquare.values()).sort((a, b) => b - a);
  const primaryThreat = sortedThreats[0];
  // Account for double-attacks / forks on a second threatened square
  const secondaryThreat = sortedThreats.length > 1 ? sortedThreats[1] * 0.3 : 0;
  const rawScore = primaryThreat + secondaryThreat;

  return isPerspectiveToMove ? rawScore : -rawScore;
}

/**
 * Computes immediate shaping reward when transitioning from featuresBefore -> featuresAfter
 */
export function computeStepReward(
  featuresBefore: number[],
  featuresAfter: number[],
  chessAfter: Chess,
  moverColor: Color,
  perspective: Color
): number {
  const sign = moverColor === perspective ? 1 : -1;
  if (chessAfter.isCheckmate()) {
    return sign * 10.0;
  }
  if (chessAfter.isDraw() || chessAfter.isStalemate()) {
    return -0.25;
  }

  // Material Value Difference (both step delta and unclipped board MVD awareness)
  const matDelta = featuresAfter[0] - featuresBefore[0];
  const mvdAfter = computeMaterialValueDifference(chessAfter, perspective);
  const mvdSignal = Math.max(-0.8, Math.min(0.8, mvdAfter * 0.025));

  // Positional progress deltas
  const centerDelta = featuresAfter[1] - featuresBefore[1];
  const devDelta = featuresAfter[2] - featuresBefore[2];
  const safetyDelta = featuresAfter[3] - featuresBefore[3];
  const mobilityDelta = featuresAfter[4] - featuresBefore[4];
  const pstDelta = featuresAfter[8] - featuresBefore[8];

  // Nuanced hanging-piece penalty: heavily penalizes leaving pieces (>=3.0) undefended,
  // without drowning routine pawn tension in negative rewards on every move.
  const threatScore = evaluateCaptureThreatScore(chessAfter, perspective);
  const threatTerm =
    threatScore < 0
      ? -Math.min(2.6, Math.abs(threatScore) * 0.24)
      : Math.min(0.6, threatScore * 0.08);

  const checkSignal = featuresAfter[7] * 0.15;

  const reward =
    matDelta * 5.5 +
    mvdSignal +
    centerDelta * 0.45 +
    devDelta * 0.35 +
    safetyDelta * 0.35 +
    mobilityDelta * 0.2 +
    pstDelta * 0.35 +
    threatTerm +
    checkSignal -
    0.002;

  return Math.max(-10, Math.min(10, reward));
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function clampWeight(w: number): number {
  return clamp(w, -4.0, 4.0);
}

interface QSizeTracker {
  count: number;
}

/**
 * Performs a stabilized TD(0) update for Q-Table + L2-regularized Value & Policy weights
 */
function applyTDUpdate(
  memory: RLMemoryState,
  t: ReplayTransition,
  maxNextQ: number,
  frozenValueWeights: number[],
  weightMultiplier = 1.0,
  qSizeTracker?: QSizeTracker,
  cloneModifiedRow = false
): number {
  const { alpha, gamma } = memory.hyperparams;
  const effectiveAlpha = alpha * weightMultiplier;
  const existingRow = memory.qTable[t.stateKey];
  const currentQ = existingRow?.[t.moveUci] ?? 0;

  const targetQ = clamp(t.reward + (t.done ? 0 : gamma * maxNextQ), -12, 12);
  const tdErrorQ = clamp(targetQ - currentQ, -4, 4);

  if (!existingRow) {
    const currentCount = qSizeTracker ? qSizeTracker.count : Object.keys(memory.qTable).length;
    if (currentCount >= MAX_Q_STATES) {
      for (const oldestKey in memory.qTable) {
        delete memory.qTable[oldestKey];
        if (qSizeTracker) qSizeTracker.count = Math.max(0, qSizeTracker.count - 1);
        break;
      }
    }
    memory.qTable[t.stateKey] = {};
    if (qSizeTracker) qSizeTracker.count += 1;
  } else {
    // LRU touch: move updated state to the back of insertion order so frequent states are retained
    delete memory.qTable[t.stateKey];
    memory.qTable[t.stateKey] = cloneModifiedRow ? { ...existingRow } : existingRow;
  }

  const nextQ = clamp(currentQ + effectiveAlpha * tdErrorQ, -12, 12);
  memory.qTable[t.stateKey][t.moveUci] = Math.round(nextQ * 10000) / 10000;

  // Stabilized semi-gradient Value & Policy update using frozen target weights + L2 decay
  const netLr = effectiveAlpha * 0.055;
  const weightDecay = 0.996;

  const vBefore = dot(memory.valueWeights, t.featuresBefore);
  const vAfterFrozen = dot(frozenValueWeights, t.featuresAfter);
  const targetV = clamp(t.reward + (t.done ? 0 : gamma * vAfterFrozen), -8, 8);
  const tdErrorV = clamp(targetV - vBefore, -2.5, 2.5);

  const deltaFeatures = FEATURE_NAMES_IT.map(
    (_, idx) => (t.featuresAfter[idx] ?? 0) - (t.featuresBefore[idx] ?? 0)
  );
  const predPolicy = dot(memory.policyWeights, deltaFeatures);
  const policyAdv = clamp(t.reward + 0.3 * tdErrorV - predPolicy, -2.0, 2.0);
  const terminalValErr = t.done ? clamp(t.reward * 0.25 - dot(memory.valueWeights, t.featuresAfter), -2.0, 2.0) : 0;

  for (let i = 0; i < FEATURE_NAMES_IT.length; i++) {
    const fb = t.featuresBefore[i] ?? 0;
    const fa = t.featuresAfter[i] ?? 0;
    memory.valueWeights[i] = clampWeight(
      memory.valueWeights[i] * weightDecay +
        netLr * tdErrorV * fb +
        (t.done ? netLr * terminalValErr * fa : 0)
    );
    memory.policyWeights[i] = clampWeight(
      memory.policyWeights[i] * weightDecay + netLr * policyAdv * deltaFeatures[i]
    );
  }

  return tdErrorQ;
}

/**
 * Estimates max_a' Q(s', a') from stored Q-table + frozen value weights
 */
function estimateMaxNextQ(
  memory: RLMemoryState,
  nextStateKey: string,
  featuresAfter: number[],
  frozenValueWeights: number[]
): number {
  const nextQMap = memory.qTable[nextStateKey];
  const baseV = clamp(dot(frozenValueWeights, featuresAfter), -6, 6);
  if (!nextQMap) return baseV;
  const vals = Object.values(nextQMap);
  if (vals.length === 0) return baseV;
  // nextStateKey is the opponent's turn, so their max Q(s', a') must be negated (Negamax)
  const oppMaxQ = Math.max(...vals);
  return -oppMaxQ * 0.5 + baseV * 0.5;
}

/**
 * Records a transition in the Replay Buffer and runs Experience Replay mini-batch updates.
 */
export function recordTransitionAndLearn(
  memory: RLMemoryState,
  params: {
    stateKey: string;
    moveSan: string;
    moveUci: string;
    reward: number;
    nextStateKey: string;
    done: boolean;
    source: 'human' | 'bot' | 'selfplay' | 'dataset';
    featuresBefore: number[];
    featuresAfter: number[];
    replayBatchSize?: number;
    mutateInPlace?: boolean;
    qSizeTracker?: QSizeTracker;
  }
): { updatedMemory: RLMemoryState; tdError: number } {
  const inPlace = Boolean(params.mutateInPlace);
  const nextMemory: RLMemoryState = inPlace
    ? memory
    : {
        ...memory,
        qTable: { ...memory.qTable },
        valueWeights: [...memory.valueWeights],
        policyWeights: [...memory.policyWeights],
        replayBuffer: [...memory.replayBuffer],
      };

  const tracker = params.qSizeTracker ?? { count: Object.keys(nextMemory.qTable).length };

  // Snapshot frozen target weights for this replay batch to prevent bootstrapping divergence
  const frozenValueWeights = [...memory.valueWeights];

  const maxNextQ = estimateMaxNextQ(
    nextMemory,
    params.nextStateKey,
    params.featuresAfter,
    frozenValueWeights
  );
  const isImitationSource = params.source === 'human' || params.source === 'dataset';
  const multiplier =
    isImitationSource && params.reward > 0 ? nextMemory.hyperparams.imitationWeight : 1.0;

  const {
    replayBatchSize,
    mutateInPlace: _mutateInPlace,
    qSizeTracker: _qSizeTracker,
    ...transitionData
  } = params;
  const draftTransition: ReplayTransition = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...transitionData,
    tdError: 0,
    timestamp: Date.now(),
  };

  const tdError = applyTDUpdate(
    nextMemory,
    draftTransition,
    maxNextQ,
    frozenValueWeights,
    multiplier,
    tracker,
    !inPlace
  );
  draftTransition.tdError = tdError;

  nextMemory.replayBuffer.push(draftTransition);
  if (nextMemory.replayBuffer.length > MAX_REPLAY_BUFFER) {
    nextMemory.replayBuffer = nextMemory.replayBuffer.slice(-MAX_REPLAY_BUFFER);
  }

  if (params.source === 'human' && params.reward > 0.05) {
    nextMemory.userImitationCount += 1;
  }

  // Experience Replay mini-batch (bounded batch size = 6 by default for smooth convergence)
  const requestedBatch = replayBatchSize ?? 6;
  const batchSize = Math.min(requestedBatch, nextMemory.replayBuffer.length);
  for (let b = 0; b < batchSize; b++) {
    const idx = Math.floor(Math.random() * nextMemory.replayBuffer.length);
    const sample = nextMemory.replayBuffer[idx];
    const sampleMaxNext = estimateMaxNextQ(
      nextMemory,
      sample.nextStateKey,
      sample.featuresAfter,
      frozenValueWeights
    );
    const sampleIsImitation = sample.source === 'human' || sample.source === 'dataset';
    const sampleMult =
      sampleIsImitation && sample.reward > 0
        ? nextMemory.hyperparams.imitationWeight * 0.6
        : 0.4;
    applyTDUpdate(nextMemory, sample, sampleMaxNext, frozenValueWeights, sampleMult, tracker, !inPlace);
  }

  return { updatedMemory: nextMemory, tdError };
}

/**
 * Runs one Self-Play game episode (defaults to 2-ply Alpha-Beta + Quiescence in fast mode)
 */
export function runSelfPlayEpisode(
  memory: RLMemoryState,
  maxPlies = 68,
  depthOverride: 1 | 2 = 2
): { updatedMemory: RLMemoryState; metric: EpisodeMetric } {
  let working: RLMemoryState = {
    ...memory,
    qTable: cloneQTableShallow(memory.qTable),
    valueWeights: [...memory.valueWeights],
    policyWeights: [...memory.policyWeights],
    replayBuffer: [...memory.replayBuffer],
    metrics: [...memory.metrics],
    hyperparams: { ...memory.hyperparams },
  };
  const qSizeTracker: QSizeTracker = { count: Object.keys(working.qTable).length };

  const chess = new Chess();
  const stateCounts: Record<string, number> = { [getStateKey(chess.fen())]: 1 };
  let plies = 0;
  let totalReward = 0;
  let tdSum = 0;
  let tdCount = 0;

  while (!chess.isGameOver() && plies < maxPlies) {
    const moverColor = chess.turn();
    const stateKey = getStateKey(chess.fen());
    const featuresBefore = extractBoardFeatures(chess, moverColor);

    const decision = selectRLMove(chess, working, depthOverride, depthOverride > 1, stateCounts);
    if (!decision) break;

    chess.move(decision.moveSan);
    plies += 1;

    const nextStateKey = getStateKey(chess.fen());
    stateCounts[nextStateKey] = (stateCounts[nextStateKey] ?? 0) + 1;
    const featuresAfter = extractBoardFeatures(chess, moverColor);
    const done = chess.isGameOver() || plies >= maxPlies;

    let reward = computeStepReward(featuresBefore, featuresAfter, chess, moverColor, moverColor);
    if (plies >= maxPlies && !chess.isGameOver()) {
      // Adjudicate by material/positional advantage at ply cap
      reward += featuresAfter[0] * 3.0;
    }

    const res = recordTransitionAndLearn(working, {
      stateKey,
      moveSan: decision.moveSan,
      moveUci: decision.moveUci,
      reward,
      nextStateKey,
      done,
      source: 'selfplay',
      featuresBefore,
      featuresAfter,
      mutateInPlace: true,
      qSizeTracker,
    });

    working = res.updatedMemory;
    totalReward += reward;
    tdSum += Math.abs(res.tdError);
    tdCount += 1;
  }

  let winner: EpisodeMetric['winner'] = 'draw';
  if (chess.isCheckmate()) {
    winner = chess.turn() === 'b' ? 'selfplay-w' : 'selfplay-b';
  }

  // Decay epsilon after each episode
  working.hyperparams.epsilon = Math.max(
    working.hyperparams.epsilonMin,
    working.hyperparams.epsilon * working.hyperparams.epsilonDecay
  );

  const nextEpisodeNum =
    (working.metrics[working.metrics.length - 1]?.episode ?? working.metrics.length) + 1;

  const metric: EpisodeMetric = {
    episode: nextEpisodeNum,
    totalReward: Number(totalReward.toFixed(2)),
    epsilon: Number(working.hyperparams.epsilon.toFixed(3)),
    winner,
    avgTdError: tdCount > 0 ? Number((tdSum / tdCount).toFixed(3)) : 0,
    plies,
    userImitationHits: working.userImitationCount,
  };

  working.metrics = [...working.metrics.slice(-199), metric];
  return { updatedMemory: working, metric };
}

export interface PgnTrainingReport {
  updatedMemory: RLMemoryState;
  gamesTrained: number;
  pliesLearned: number;
  failedGames: number;
  events: string[];
}

/**
 * Trains Q-Table, Value Weights, Policy Weights, and Replay Buffer from multi-game PGN text
 * using Imitation + Outcome-Shaped TD(0) Reinforcement Learning.
 */
export function trainFromPgnDataset(
  memory: RLMemoryState,
  pgnText: string,
  options?: { maxGames?: number }
): PgnTrainingReport {
  const maxGames = options?.maxGames ?? 60;
  const rawGames = parseMultiGamePgn(pgnText).slice(0, maxGames);

  let working: RLMemoryState = {
    ...memory,
    qTable: cloneQTableShallow(memory.qTable),
    valueWeights: [...memory.valueWeights],
    policyWeights: [...memory.policyWeights],
    replayBuffer: [...memory.replayBuffer],
    metrics: [...memory.metrics],
    hyperparams: { ...memory.hyperparams },
  };
  const qSizeTracker: QSizeTracker = { count: Object.keys(working.qTable).length };

  let gamesTrained = 0;
  let pliesLearned = 0;
  let failedGames = 0;
  const events: string[] = [];

  for (const rawGame of rawGames) {
    const parsed = new Chess();
    let loaded = false;
    try {
      parsed.loadPgn(rawGame);
      loaded = true;
    } catch {
      try {
        // Fallback: strip comments/annotations that some PGN exports include
        const sanitized = rawGame
          .replace(/\{[^}]*\}/g, ' ')
          .replace(/\$\d+/g, ' ');
        parsed.loadPgn(sanitized);
        loaded = true;
      } catch {
        loaded = false;
      }
    }

    const moves = loaded ? parsed.history({ verbose: true }) : [];
    if (!loaded || moves.length === 0) {
      failedGames += 1;
      continue;
    }

    const headers = parsed.header();
    const resultHeader = headers.Result;
    const winningColor: Color | null =
      resultHeader === '1-0' ? 'w' : resultHeader === '0-1' ? 'b' : null;
    if (headers.Event && events.length < 6) {
      events.push(headers.Event);
    }

    const replayBoard = new Chess();
    let totalReward = 0;
    let tdSum = 0;
    let tdCount = 0;

    for (let i = 0; i < moves.length; i++) {
      const mv = moves[i];
      const moverColor = replayBoard.turn();
      const stateKey = getStateKey(replayBoard.fen());
      const featuresBefore = extractBoardFeatures(replayBoard, moverColor);

      const played = replayBoard.move(mv.san);
      if (!played) break;

      const nextStateKey = getStateKey(replayBoard.fen());
      const featuresAfter = extractBoardFeatures(replayBoard, moverColor);
      const isFinalPly = i === moves.length - 1;
      const done = replayBoard.isGameOver() || isFinalPly;

      let reward = computeStepReward(featuresBefore, featuresAfter, replayBoard, moverColor, moverColor);
      if (winningColor) {
        const pliesRemaining = moves.length - 1 - i;
        const discountedWin = Math.pow(working.hyperparams.gamma, Math.floor(pliesRemaining / 2));
        if (moverColor === winningColor) {
          reward += 0.14 + 0.35 * discountedWin;
          if (isFinalPly && !replayBoard.isCheckmate()) {
            reward += 3.0;
          }
        } else {
          reward -= 0.05 + 0.2 * discountedWin;
          if (isFinalPly && !replayBoard.isCheckmate()) {
            reward -= 2.5;
          }
        }
      }

      const res = recordTransitionAndLearn(working, {
        stateKey,
        moveSan: played.san,
        moveUci: toUci(played),
        reward,
        nextStateKey,
        done,
        source: 'dataset',
        featuresBefore,
        featuresAfter,
        replayBatchSize: isFinalPly ? 10 : 0,
        mutateInPlace: true,
        qSizeTracker,
      });

      working = res.updatedMemory;
      pliesLearned += 1;
      totalReward += reward;
      tdSum += Math.abs(res.tdError);
      tdCount += 1;
    }

    gamesTrained += 1;
    working.datasetGamesTrained = (working.datasetGamesTrained ?? 0) + 1;

    // Gently lower epsilon after well-played dataset games so the agent exploits fundamentals
    if (working.hyperparams.epsilon > 0.16) {
      working.hyperparams.epsilon = Math.max(
        Math.max(working.hyperparams.epsilonMin, 0.16),
        working.hyperparams.epsilon * 0.97
      );
    }

    const winner: EpisodeMetric['winner'] =
      winningColor === 'w' ? 'selfplay-w' : winningColor === 'b' ? 'selfplay-b' : 'draw';

    const nextEpisodeNum =
      (working.metrics[working.metrics.length - 1]?.episode ?? working.metrics.length) + 1;

    const metric: EpisodeMetric = {
      episode: nextEpisodeNum,
      totalReward: Number(totalReward.toFixed(2)),
      epsilon: Number(working.hyperparams.epsilon.toFixed(3)),
      winner,
      avgTdError: tdCount > 0 ? Number((tdSum / tdCount).toFixed(3)) : 0,
      plies: moves.length,
      userImitationHits: working.userImitationCount,
    };

    working.metrics = [...working.metrics.slice(-199), metric];
  }

  return {
    updatedMemory: working,
    gamesTrained,
    pliesLearned,
    failedGames,
    events,
  };
}

/**
 * Trains the RL memory on the built-in curated ~1000 ELO solid chess dataset (16 complete games).
 */
export function trainOnCuratedDataset(memory: RLMemoryState): PgnTrainingReport {
  return trainFromPgnDataset(memory, CURATED_1000_ELO_PGN_DATASET, { maxGames: 32 });
}

