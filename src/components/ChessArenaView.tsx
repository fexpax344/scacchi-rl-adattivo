import React, { useMemo, useState } from 'react';
import { Chess, Color, Move, PieceSymbol, Square } from 'chess.js';
import {
  ArrowUpDown,
  BookOpen,
  Cpu,
  Eye,
  EyeOff,
  Play,
  RotateCcw,
  Square as StopSquare,
  Undo2,
  User,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  CandidateMoveEval,
  RLDecisionSnapshot,
  RLMemoryState,
  buildStateCountsFromHistory,
  evaluateLegalMoves,
} from '../rl/chessRlEngine';
import { ChessPieceSvg } from './ChessPieceSvg';
import { AdaptiveLevelPanel } from './AdaptiveLevelPanel';
import { PlayerProfile, botLevelFromTemperature } from '../rl/adaptiveLevel';
import { MoveQuality } from '../rl/winProbability';

export interface MoveHistoryEntry {
  ply: number;
  san: string;
  color: Color;
  reward: number;
  tdError?: number;
  strategy?: 'EXPLOIT' | 'EXPLORE' | 'ADAPTIVE' | 'HUMAN';
  /** Punti di probabilità di vittoria persi rispetto alla mossa migliore (solo col livello adattivo) */
  loss?: number;
  quality?: MoveQuality;
  bestSan?: string;
}

const QUALITY_BADGES: Record<Exclude<MoveQuality, 'ok'>, { symbol: string; label: string; className: string }> = {
  inaccuracy: { symbol: '?!', label: 'Imprecisione', className: 'text-amber-300' },
  mistake: { symbol: '?', label: 'Errore', className: 'text-orange-400' },
  blunder: { symbol: '??', label: 'Errore grave', className: 'text-rose-400' },
};

const STRATEGY_LABELS: Record<NonNullable<MoveHistoryEntry['strategy']>, string> = {
  HUMAN: 'Tu',
  EXPLORE: 'RL Esplora',
  EXPLOIT: 'RL Sfrutta',
  ADAPTIVE: 'RL Adattivo',
};

interface ChessArenaViewProps {
  fen: string;
  humanColor: Color;
  isBotThinking: boolean;
  isSelfPlaying: boolean;
  selfPlayProgress: { current: number; total: number } | null;
  pgnTrainProgress?: { current: number; total: number } | null;
  pgnTrainStatus?: { text: string; isError?: boolean } | null;
  lastMoveSquares: { from: Square; to: Square } | null;
  lastDecision: RLDecisionSnapshot | null;
  moveHistory: MoveHistoryEntry[];
  memory: RLMemoryState;
  profile: PlayerProfile;
  gameRated: boolean;
  onToggleAdaptive: () => void;
  onResetProfile: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onHumanMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  onNewGame: () => void;
  onUndoMove: () => void;
  onFlipBoard: () => void;
  onUpdateHyperparam: (key: keyof RLMemoryState['hyperparams'], value: number) => void;
  onRunSelfPlay: (episodes: number) => void;
  onStopSelfPlay?: () => void;
  onTrainCuratedDataset?: () => void;
  onResetBrain: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export const ChessArenaView: React.FC<ChessArenaViewProps> = ({
  fen,
  humanColor,
  isBotThinking,
  isSelfPlaying,
  selfPlayProgress,
  pgnTrainProgress,
  pgnTrainStatus,
  lastMoveSquares,
  lastDecision,
  moveHistory,
  memory,
  profile,
  gameRated,
  onToggleAdaptive,
  onResetProfile,
  soundEnabled,
  onToggleSound,
  onHumanMove,
  onNewGame,
  onUndoMove,
  onFlipBoard,
  onUpdateHyperparam,
  onRunSelfPlay,
  onStopSelfPlay,
  onTrainCuratedDataset,
  onResetBrain,
}) => {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [showPolicyOverlay, setShowPolicyOverlay] = useState(true);
  const [confirmResetBrain, setConfirmResetBrain] = useState(false);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const board = useMemo(() => chess.board(), [chess]);
  const isHumanTurn = chess.turn() === humanColor && !chess.isGameOver() && !isBotThinking && !isSelfPlaying;

  const legalMovesForSelected = useMemo<Move[]>(() => {
    if (!selectedSquare || !isHumanTurn) return [];
    return chess.moves({ square: selectedSquare, verbose: true });
  }, [chess, selectedSquare, isHumanTurn]);

  const legalTargetMap = useMemo(() => {
    const map = new Map<Square, Move[]>();
    for (const mv of legalMovesForSelected) {
      const list = map.get(mv.to) ?? [];
      list.push(mv);
      map.set(mv.to, list);
    }
    return map;
  }, [legalMovesForSelected]);

  // Live RL policy evaluation (1-ply instant) for legal square overlays
  const liveEval = useMemo(() => {
    if (!showPolicyOverlay || chess.isGameOver()) return null;
    const stateCounts = buildStateCountsFromHistory(moveHistory.map((m) => m.san));
    return evaluateLegalMoves(chess, memory, chess.turn(), 1, false, stateCounts);
  }, [chess, memory, showPolicyOverlay, moveHistory]);

  const overlayByTarget = useMemo(() => {
    const map = new Map<Square, CandidateMoveEval>();
    if (!liveEval || !selectedSquare) return map;
    for (const cand of liveEval.candidates) {
      if (cand.from === selectedSquare) {
        const prev = map.get(cand.to);
        if (!prev || cand.qValue > prev.qValue) {
          map.set(cand.to, cand);
        }
      }
    }
    return map;
  }, [liveEval, selectedSquare]);

  const liveEvalBounds = useMemo(() => {
    if (!liveEval || liveEval.candidates.length === 0) {
      return { bestQ: 0, spread: 0 };
    }
    const qs = liveEval.candidates.map((c) => c.qValue);
    const bestQ = Math.max(...qs);
    const worstQ = Math.min(...qs);
    return { bestQ, spread: bestQ - worstQ };
  }, [liveEval]);

  const getQBadgeTone = (qValue: number): 'good' | 'bad' | 'neutral' => {
    if (liveEvalBounds.spread < 0.02) return 'neutral';
    const gapFromBest = liveEvalBounds.bestQ - qValue;
    if (gapFromBest <= 0.06) return 'good';
    if (gapFromBest >= 0.25) return 'bad';
    return 'neutral';
  };

  const handleSquareClick = (sq: Square) => {
    if (!isHumanTurn) return;

    if (selectedSquare && legalTargetMap.has(sq)) {
      const candidates = legalTargetMap.get(sq)!;
      const needsPromotion = candidates.some((m) => m.promotion);
      if (needsPromotion) {
        setPendingPromotion({ from: selectedSquare, to: sq });
        return;
      }
      setSelectedSquare(null);
      onHumanMove(selectedSquare, sq);
      return;
    }

    const piece = chess.get(sq);
    if (piece && piece.color === humanColor) {
      setSelectedSquare(sq === selectedSquare ? null : sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const displayRanks = humanColor === 'w' ? RANKS : [...RANKS].reverse();
  const displayFiles = humanColor === 'w' ? FILES : [...FILES].reverse();

  const gameResultBanner = useMemo(() => {
    if (!chess.isGameOver()) return null;
    if (chess.isCheckmate()) {
      const winnerColor = chess.turn() === 'w' ? 'b' : 'w';
      const userWon = winnerColor === humanColor;
      return {
        title: userWon ? 'Scacco Matto — Hai Vinto!' : 'Scacco Matto — Vince il Modello RL',
        detail: userWon
          ? 'Le tue mosse vincenti sono state salvate nel Replay Buffer con priorità alta: alla prossima partita il modello le ricorderà.'
          : 'L’agente ha convertito la posizione e consolidato i pesi Q-Learning con ricompensa terminale +10.',
      };
    }
    return {
      title: chess.isStalemate() ? 'Patta per Stallo' : 'Partita Patta',
      detail: 'Il modello ha registrato la sequenza nel Replay Buffer con leggera penalità (-0.25) per incentivare giochi più incisivi.',
    };
  }, [chess, humanColor]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left/Center Stage: Tournament Chessboard + Status Strip */}
      <div className="xl:col-span-7 flex flex-col gap-4">
        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4 sm:p-5">
          {/* Clean unboxed metadata header (zero-pill rule) */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold text-slate-100">
                {chess.isGameOver()
                  ? 'Partita conclusa'
                  : isSelfPlaying
                  ? 'Allenamento Self-Play in corso'
                  : isBotThinking
                  ? 'Il modello RL sta valutando le mosse...'
                  : chess.turn() === humanColor
                  ? `Tocca a te (${humanColor === 'w' ? 'Bianco' : 'Nero'})`
                  : 'Turno del modello RL'}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {chess.inCheck() ? 'Scacco al Re · ' : ''}
                Episodi: {memory.metrics.length} · ε={memory.hyperparams.epsilon.toFixed(2)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPolicyOverlay((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showPolicyOverlay
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                    : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:text-white'
                }`}
                title="Mostra sulle case legali quanto il modello RL valuta ciascuna mossa del pezzo selezionato"
              >
                {showPolicyOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>Stima RL sulle Case</span>
              </button>

              <button
                type="button"
                onClick={onToggleSound}
                className="p-2 rounded-lg border border-slate-700 bg-slate-900/60 text-slate-300 hover:text-white transition-colors"
                title={soundEnabled ? 'Disattiva audio' : 'Attiva audio'}
                aria-label={soundEnabled ? 'Disattiva audio' : 'Attiva audio'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* ELO Rating Matchup Strip (Human vs AI) */}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <div
              className={`rounded-lg border px-3 py-2 bg-slate-900/75 transition-colors ${
                !chess.isGameOver() && chess.turn() === humanColor && !isSelfPlaying
                  ? 'border-amber-500/50'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    Tu ({humanColor === 'w' ? 'Bianco' : 'Nero'})
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                  {memory.humanWins}V · {memory.draws}P
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-base font-bold text-amber-300">
                  ELO {memory.humanElo ?? 1200}
                </span>
                {memory.lastEloDelta && (
                  <span
                    className={`text-xs font-semibold ${
                      memory.lastEloDelta.human > 0
                        ? 'text-emerald-400'
                        : memory.lastEloDelta.human < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {memory.lastEloDelta.human >= 0 ? '+' : ''}
                    {memory.lastEloDelta.human}
                  </span>
                )}
              </div>
            </div>

            <div
              className={`rounded-lg border px-3 py-2 bg-slate-900/75 transition-colors ${
                !chess.isGameOver() && (chess.turn() !== humanColor || isBotThinking) && !isSelfPlaying
                  ? 'border-sky-500/50'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Cpu className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    Modello RL ({humanColor === 'w' ? 'Nero' : 'Bianco'})
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                  {memory.botWins}V · {memory.draws}P
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-base font-bold text-sky-300">
                  ELO {memory.botElo ?? 1200}
                </span>
                {memory.lastEloDelta && (
                  <span
                    className={`text-xs font-semibold ${
                      memory.lastEloDelta.bot > 0
                        ? 'text-emerald-400'
                        : memory.lastEloDelta.bot < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {memory.lastEloDelta.bot >= 0 ? '+' : ''}
                    {memory.lastEloDelta.bot}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Chessboard Container */}
          <div className="mt-4 flex justify-center">
            <div className="relative w-full max-w-[540px] aspect-square select-none rounded-lg overflow-hidden border border-slate-700 shadow-lg">
              <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                {displayRanks.map((rankChar, rIdx) =>
                  displayFiles.map((fileChar, fIdx) => {
                    const sq = `${fileChar}${rankChar}` as Square;
                    const actualRow = 8 - Number(rankChar);
                    const actualCol = FILES.indexOf(fileChar);
                    const cell = board[actualRow]?.[actualCol] ?? null;
                    const isLight = (actualRow + actualCol) % 2 === 0;
                    const isSelected = selectedSquare === sq;
                    const isLastMove =
                      lastMoveSquares?.from === sq || lastMoveSquares?.to === sq;
                    const isLegalTarget = legalTargetMap.has(sq);
                    const isCheckKing =
                      chess.inCheck() && cell?.type === 'k' && cell.color === chess.turn();
                    const candEval = overlayByTarget.get(sq);

                    let bgClass = isLight ? 'bg-[#EAE2D1]' : 'bg-[#5C7A67]';
                    if (isLastMove) {
                      bgClass = isLight ? 'bg-[#F3D998]' : 'bg-[#8E8A47]';
                    }
                    if (isSelected) {
                      bgClass = 'bg-[#F59E0B]';
                    }
                    if (isCheckKing) {
                      bgClass = 'bg-rose-600';
                    }

                    return (
                      <button
                        key={sq}
                        type="button"
                        onClick={() => handleSquareClick(sq)}
                        className={`relative flex items-center justify-center transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-amber-400 ${bgClass}`}
                        aria-label={`Casa ${sq}${cell ? ` con pezzo ${cell.color === 'w' ? 'bianco' : 'nero'} ${cell.type}` : ''}`}
                      >
                        {/* Algebraic Rank/File labels on outer edges */}
                        {fIdx === 0 && (
                          <span
                            className={`absolute top-0.5 left-1 text-[10px] font-mono font-semibold leading-none ${
                              isLight ? 'text-[#4B6354]' : 'text-[#EAE2D1]/85'
                            }`}
                          >
                            {rankChar}
                          </span>
                        )}
                        {rIdx === 7 && (
                          <span
                            className={`absolute bottom-0.5 right-1 text-[10px] font-mono font-semibold leading-none ${
                              isLight ? 'text-[#4B6354]' : 'text-[#EAE2D1]/85'
                            }`}
                          >
                            {fileChar}
                          </span>
                        )}

                        {/* Legal move indicator */}
                        {isLegalTarget && !cell && (
                          <span className="w-3.5 h-3.5 rounded-full bg-slate-900/35 pointer-events-none" />
                        )}
                        {isLegalTarget && cell && (
                          <span className="absolute inset-1 rounded-full border-[3px] border-slate-900/45 pointer-events-none" />
                        )}

                        {/* Optional RL Q-value badge on legal target */}
                        {candEval && (() => {
                          const tone = getQBadgeTone(candEval.qValue);
                          return (
                            <span
                              className={`absolute top-0.5 right-0.5 px-1 py-0.2 rounded bg-slate-950/85 text-[9px] font-mono tabular-nums pointer-events-none ${
                                tone === 'good'
                                  ? 'text-emerald-300'
                                  : tone === 'bad'
                                  ? 'text-rose-300'
                                  : 'text-slate-200'
                              }`}
                            >
                              {candEval.qValue >= 0 ? '+' : ''}
                              {candEval.qValue.toFixed(2)}
                            </span>
                          );
                        })()}

                        {/* Chess piece SVG */}
                        {cell && (
                          <ChessPieceSvg
                            type={cell.type}
                            color={cell.color}
                            className="w-[82%] h-[82%] drop-shadow-sm transition-transform duration-150"
                          />
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Promotion Choice Overlay */}
              {pendingPromotion && (
                <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center p-4 z-20">
                  <div className="bg-[#131C2E] border border-slate-700 rounded-xl p-4 flex flex-col items-center gap-3">
                    <p className="text-sm font-semibold text-slate-100">Scegli promozione pedone</p>
                    <div className="flex items-center gap-2">
                      {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((promo) => (
                        <button
                          key={promo}
                          type="button"
                          onClick={() => {
                            const { from, to } = pendingPromotion;
                            setPendingPromotion(null);
                            setSelectedSquare(null);
                            onHumanMove(from, to, promo);
                          }}
                          className="p-2.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-500 transition-colors"
                        >
                          <ChessPieceSvg type={promo} color={humanColor} className="w-10 h-10" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Clear Legend for Square Q-Value Overlays */}
          {showPolicyOverlay && isHumanTurn && (
            <div className="mt-3 px-3 py-2.5 rounded-lg bg-slate-900/75 border border-slate-800 text-xs text-slate-300 space-y-1.5">
              {selectedSquare && overlayByTarget.size > 0 ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong className="text-amber-300">Pezzo su {selectedSquare}:</strong>{' '}
                      <span className="font-mono text-sky-300">Q(s,a)</span> stima il valore totale della posizione dopo la mossa (attuale{' '}
                      <span className="font-mono text-slate-200">
                        V={liveEval && liveEval.stateValueEstimate >= 0 ? '+' : ''}
                        {liveEval ? liveEval.stateValueEstimate.toFixed(2) : '0.00'}
                      </span>
                      ): se sei sotto di materiale resta negativo, ma il <span className="text-emerald-300">verde</span> evidenzia comunque le mosse migliori dalla posizione attuale.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1 font-mono tabular-nums text-[11px]">
                    {Array.from(overlayByTarget.values())
                      .sort((a, b) => b.qValue - a.qValue)
                      .slice(0, 4)
                      .map((c) => {
                        const tone = getQBadgeTone(c.qValue);
                        return (
                          <span key={c.uci} className="text-slate-200">
                            {c.san}:{' '}
                            <span
                              className={
                                tone === 'good'
                                  ? 'text-emerald-400'
                                  : tone === 'bad'
                                  ? 'text-rose-400'
                                  : 'text-slate-300'
                              }
                            >
                              {c.qValue >= 0 ? '+' : ''}
                              {c.qValue.toFixed(2)}
                            </span>{' '}
                            <span className="text-slate-500">({Math.round(c.policyProb * 100)}%)</span>
                          </span>
                        );
                      })}
                  </div>
                </>
              ) : (
                <span>
                  <strong className="text-sky-300">Stima RL attiva:</strong> clicca un tuo pezzo per vedere sulle case di destinazione <span className="font-mono">Q(s,a)</span> (valutazione complessiva attesa dopo la mossa: in svantaggio di materiale i numeri restano negativi, mentre il verde indica le mosse migliori disponibili).
                </span>
              )}
            </div>
          )}

          {/* Board Action Bar */}
          <div className="mt-4 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onNewGame}
                disabled={isSelfPlaying}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Nuova Partita</span>
              </button>
              <button
                type="button"
                onClick={onUndoMove}
                disabled={moveHistory.length < 2 || isBotThinking || isSelfPlaying || chess.isGameOver()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Annulla Turno</span>
              </button>
              <button
                type="button"
                onClick={onFlipBoard}
                disabled={isBotThinking || isSelfPlaying}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>Cambia Lato</span>
              </button>
            </div>
          </div>

          {gameResultBanner && (
            <div className="mt-4 p-4 rounded-lg bg-slate-900/90 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-amber-300">{gameResultBanner.title}</h3>
                <p className="text-xs text-slate-300 mt-1">{gameResultBanner.detail}</p>
                {memory.lastEloDelta && (
                  <p className="text-xs font-mono tabular-nums text-slate-200 mt-1.5">
                    Aggiornamento ELO: Tu {memory.humanElo ?? 1200} (
                    {memory.lastEloDelta.human >= 0 ? '+' : ''}
                    {memory.lastEloDelta.human}) · Modello RL {memory.botElo ?? 1200} (
                    {memory.lastEloDelta.bot >= 0 ? '+' : ''}
                    {memory.lastEloDelta.bot})
                  </p>
                )}
                {profile.enabled && (
                  <p className="text-xs text-emerald-300 mt-1.5">
                    Livello adattivo: nella prossima partita il bot gioca a livello{' '}
                    {botLevelFromTemperature(profile.temperature)}/10.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onNewGame}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
              >
                Gioca Ancora
              </button>
            </div>
          )}
        </div>

        {/* Live Move History & Reward Trace */}
        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-100">Cronologia Mosse & Ricompense (r)</h3>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {moveHistory.length} semimosse
            </span>
          </div>
          {moveHistory.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              Muovi un pezzo sulla scacchiera per iniziare: ogni tua mossa positiva viene registrata nel Replay Buffer per insegnare al bot.
            </p>
          ) : (
            <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
              {moveHistory.map((item) => {
                const badge = item.quality && item.quality !== 'ok' ? QUALITY_BADGES[item.quality] : null;
                const lossTitle =
                  typeof item.loss === 'number'
                    ? `${badge ? `${badge.label}: ` : ''}−${item.loss.toFixed(1)} punti di probabilità di vittoria${
                        item.bestSan && item.bestSan !== item.san ? ` · migliore: ${item.bestSan}` : ''
                      }`
                    : undefined;
                return (
                <div
                  key={`${item.ply}-${item.san}`}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-900/70 border border-slate-800/80 text-xs font-mono tabular-nums"
                >
                  <div className="flex items-center gap-2" title={lossTitle}>
                    <span className="text-slate-500">{item.ply}.</span>
                    <span className="font-semibold text-slate-100">
                      {item.san}
                      {badge && <span className={`ml-0.5 ${badge.className}`}>{badge.symbol}</span>}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {STRATEGY_LABELS[item.strategy ?? 'EXPLOIT']}
                    </span>
                  </div>
                  <span
                    className={
                      item.reward >= 0.05
                        ? 'text-emerald-400'
                        : item.reward <= -0.1
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }
                  >
                    r={item.reward >= 0 ? '+' : ''}
                    {item.reward.toFixed(2)}
                  </span>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Stage: RL Control & Live Thought Inspector */}
      <div className="xl:col-span-5 flex flex-col gap-4">
        <AdaptiveLevelPanel
          profile={profile}
          gameRated={gameRated}
          gameInProgress={moveHistory.length > 0 && !chess.isGameOver()}
          onToggle={onToggleAdaptive}
          onResetProfile={onResetProfile}
        />
        {/* Live RL Decision Inspector */}
        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-400" />
              <h2 className="text-base font-semibold text-slate-100">Cosa Sta Valutando il Modello</h2>
            </div>
            {lastDecision && (
              <span className="text-xs font-mono tabular-nums text-slate-300">
                {lastDecision.strategy === 'EXPLOIT'
                  ? 'Sfruttamento (Max Q)'
                  : lastDecision.strategy === 'ADAPTIVE'
                  ? `Livello adattivo (T=${(lastDecision.adaptiveTemperature ?? 0).toFixed(1)})`
                  : 'Esplorazione (ε)'}
              </span>
            )}
          </div>

          {!lastDecision ? (
            <div className="py-4 text-xs text-slate-400 leading-relaxed">
              Gioca la tua prima mossa: qui vedrai in tempo reale le migliori mosse candidate valutate dall’agente RL, i loro valori <span className="font-mono text-slate-200">Q(s,a)</span>, la probabilità <span className="font-mono text-slate-200">π(a|s)</span> e l’errore TD <span className="font-mono text-slate-200">δ</span>.
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="text-slate-400">Scelta Bot</div>
                  <div className="font-mono text-sm font-semibold text-amber-300 mt-0.5 tabular-nums">
                    {lastDecision.moveSan}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="text-slate-400">Stima V(s)</div>
                  <div className="font-mono text-sm font-semibold text-slate-100 mt-0.5 tabular-nums">
                    {lastDecision.stateValueEstimate >= 0 ? '+' : ''}
                    {lastDecision.stateValueEstimate.toFixed(3)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="text-slate-400">TD-Error δ</div>
                  <div className="font-mono text-sm font-semibold text-sky-300 mt-0.5 tabular-nums">
                    {typeof lastDecision.tdError === 'number'
                      ? `${lastDecision.tdError >= 0 ? '+' : ''}${lastDecision.tdError.toFixed(3)}`
                      : '—'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="text-slate-400">Alpha-Beta</div>
                  <div className="font-mono text-sm font-semibold text-emerald-300 mt-0.5 tabular-nums">
                    {lastDecision.searchDepthUsed ?? 1}p · {lastDecision.nodesEvaluated ?? 0}n
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span>Top Mosse Candidate & Policy π(a|s)</span>
                  <span className="font-mono tabular-nums">Q(s,a) = Mem + αβ(V) + π</span>
                </div>
                <div className="space-y-2">
                  {lastDecision.candidates.slice(0, 6).map((cand) => {
                    const pctExact = cand.policyProb * 100;
                    const pctLabel = pctExact >= 10 ? pctExact.toFixed(0) : pctExact.toFixed(1);
                    const isChosen = cand.uci === lastDecision.moveUci;
                    return (
                      <div key={cand.uci} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <div className="flex items-center gap-2">
                            <span className={`font-semibold ${isChosen ? 'text-amber-300' : 'text-slate-200'}`}>
                              {cand.san}
                            </span>
                            {isChosen && <span className="text-[11px] text-amber-400">· scelta</span>}
                          </div>
                          <div className="flex items-center gap-3 text-slate-300">
                            <span>Q={cand.qValue >= 0 ? '+' : ''}{cand.qValue.toFixed(2)}</span>
                            <span className="text-sky-300 w-11 text-right">{pctLabel}%</span>
                          </div>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${
                              isChosen ? 'bg-amber-400' : 'bg-sky-500/75'
                            }`}
                            style={{ width: `${Math.max(4, pctExact)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {lastDecision.candidates.every((c) => Math.abs(c.qValue) < 1e-4) && (
                  <p className="text-[11px] text-slate-400 mt-2.5 leading-relaxed">
                    Pesi a 0 (nessuna partita in memoria): tutte le mosse legali partono con probabilità identica (100% / mosse legali) finché non giochi o avvii il Self-Play.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Self-Play Accelerated Trainer */}
        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-emerald-400" />
              <h2 className="text-base font-semibold text-slate-100">Addestramento Self-Play</h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              Buffer: {memory.replayBuffer.length} · Imitazioni tue: {memory.userImitationCount}
            </span>
          </div>

          <p className="text-xs text-slate-300 mt-3 leading-relaxed">
            Il modello gioca Bianco contro Nero in un <span className="text-emerald-300 font-medium">Web Worker</span> separato usando <span className="text-emerald-300 font-medium">Alpha-Beta a 2 mosse + Quiescence</span>, senza bloccare l’interfaccia.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onRunSelfPlay(10)}
              disabled={isSelfPlaying || isBotThinking}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>+10 Partite</span>
            </button>
            <button
              type="button"
              onClick={() => onRunSelfPlay(50)}
              disabled={isSelfPlaying || isBotThinking}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>+50 Partite</span>
            </button>
            {onTrainCuratedDataset && (
              <button
                type="button"
                onClick={onTrainCuratedDataset}
                disabled={isSelfPlaying || isBotThinking}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 border border-sky-500/40 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                title="Estrae 16 partite casuali (~1000 ELO) da un archivio di 36 partite solide per insegnare aperture, arrocchi e finali"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Dataset ~1000 ELO (16/36)</span>
              </button>
            )}
            {isSelfPlaying && onStopSelfPlay && (
              <button
                type="button"
                onClick={onStopSelfPlay}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 transition-colors whitespace-nowrap shrink-0"
              >
                <StopSquare className="w-3 h-3 fill-current" />
                <span>Ferma</span>
              </button>
            )}

            {!confirmResetBrain ? (
              <button
                type="button"
                onClick={() => setConfirmResetBrain(true)}
                disabled={isSelfPlaying}
                className="ml-auto px-3 py-2 text-xs font-medium rounded-lg text-rose-300 hover:bg-rose-500/10 border border-rose-500/30 transition-colors whitespace-nowrap shrink-0"
              >
                Reset Cervello
              </button>
            ) : (
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetBrain(false);
                    onResetBrain();
                  }}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded bg-rose-600 text-white hover:bg-rose-500 whitespace-nowrap"
                >
                  Conferma Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetBrain(false)}
                  className="px-2.5 py-1.5 text-xs rounded bg-slate-800 text-slate-300 hover:text-white whitespace-nowrap"
                >
                  Annulla
                </button>
              </div>
            )}
          </div>

          {selfPlayProgress && (
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-emerald-300">
                <span>Self-Play Alpha-Beta (2p) in background...</span>
                <span>
                  {selfPlayProgress.current} / {selfPlayProgress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{
                    width: `${Math.round((selfPlayProgress.current / selfPlayProgress.total) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {pgnTrainProgress && (
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-sky-300">
                <span>Apprendimento da Dataset PGN...</span>
                <span>
                  {pgnTrainProgress.current} / {pgnTrainProgress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all duration-150"
                  style={{
                    width: `${Math.round((pgnTrainProgress.current / pgnTrainProgress.total) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {pgnTrainStatus && !pgnTrainProgress && (
            <div
              className={`mt-3 p-2.5 rounded-lg border text-xs ${
                pgnTrainStatus.isError
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                  : 'bg-sky-500/10 border-sky-500/35 text-sky-200'
              }`}
            >
              {pgnTrainStatus.text}
            </div>
          )}
        </div>

        {/* Hyperparameters Sliders */}
        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
            <h2 className="text-base font-semibold text-slate-100">Iperparametri del Modello RL</h2>
            <span className="text-xs font-mono text-slate-400">Live Tuning</span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1.5">
                <span className="text-slate-300 font-medium">
                  Ricerca Minimax Alpha-Beta (guidata da RL)
                </span>
                <span className="font-mono tabular-nums text-emerald-300">
                  {(memory.hyperparams.searchDepth ?? 2) === 1
                    ? '1 mossa (RL puro)'
                    : `${memory.hyperparams.searchDepth ?? 2} mosse`}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-900 rounded-lg border border-slate-800">
                {(
                  [
                    { depth: 1, label: '1 · RL Puro' },
                    { depth: 2, label: '2 · Tattica' },
                    { depth: 3, label: '3 · Profonda' },
                  ] as const
                ).map((opt) => {
                  const active = (memory.hyperparams.searchDepth ?? 2) === opt.depth;
                  return (
                    <button
                      key={opt.depth}
                      type="button"
                      onClick={() => onUpdateHyperparam('searchDepth', opt.depth)}
                      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="slider-epsilon" className="text-slate-300 font-medium">
                  Esplorazione (ε-greedy)
                </label>
                <span className="font-mono tabular-nums text-amber-300">
                  {(memory.hyperparams.epsilon * 100).toFixed(0)}% casuale
                </span>
              </div>
              <input
                id="slider-epsilon"
                type="range"
                min="0.02"
                max="1.0"
                step="0.02"
                value={memory.hyperparams.epsilon}
                onChange={(e) => onUpdateHyperparam('epsilon', parseFloat(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="slider-alpha" className="text-slate-300 font-medium">
                  Learning Rate (α)
                </label>
                <span className="font-mono tabular-nums text-sky-300">
                  {memory.hyperparams.alpha.toFixed(2)}
                </span>
              </div>
              <input
                id="slider-alpha"
                type="range"
                min="0.02"
                max="0.5"
                step="0.02"
                value={memory.hyperparams.alpha}
                onChange={(e) => onUpdateHyperparam('alpha', parseFloat(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="slider-gamma" className="text-slate-300 font-medium">
                  Sconto Futuro (γ Bellman)
                </label>
                <span className="font-mono tabular-nums text-sky-300">
                  {memory.hyperparams.gamma.toFixed(2)}
                </span>
              </div>
              <input
                id="slider-gamma"
                type="range"
                min="0.5"
                max="0.99"
                step="0.01"
                value={memory.hyperparams.gamma}
                onChange={(e) => onUpdateHyperparam('gamma', parseFloat(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="slider-imitation" className="text-slate-300 font-medium">
                  Peso Imitazione Tue Mosse
                </label>
                <span className="font-mono tabular-nums text-emerald-300">
                  {memory.hyperparams.imitationWeight.toFixed(2)}×
                </span>
              </div>
              <input
                id="slider-imitation"
                type="range"
                min="1.0"
                max="3.0"
                step="0.05"
                value={memory.hyperparams.imitationWeight}
                onChange={(e) => onUpdateHyperparam('imitationWeight', parseFloat(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
