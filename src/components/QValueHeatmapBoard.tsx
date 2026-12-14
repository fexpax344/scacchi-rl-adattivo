import React, { useEffect, useMemo, useState } from 'react';
import { Chess, Color, Square } from 'chess.js';
import { RotateCw, Target, X } from 'lucide-react';
import {
  CandidateMoveEval,
  FEATURE_NAMES_IT,
  RLMemoryState,
  evaluateLegalMoves,
} from '../rl/chessRlEngine';
import { ChessPieceSvg } from './ChessPieceSvg';

interface QValueHeatmapBoardProps {
  fen: string;
  humanColor: Color;
  memory: RLMemoryState;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

function squareToGridCoords(sq: Square, flipped: boolean): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rankIdx = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function getHeatmapBackground(q: number, bestQ: number, spread: number): string {
  if (spread < 0.02) {
    return 'rgba(148, 163, 184, 0.22)';
  }
  const gapFromBest = bestQ - q;
  if (gapFromBest <= 0.12) {
    const closeness = 1 - gapFromBest / 0.12;
    const alpha = 0.24 + closeness * 0.42;
    return `rgba(16, 185, 129, ${alpha.toFixed(3)})`;
  }
  if (gapFromBest >= 0.45) {
    const severity = Math.min(1, (gapFromBest - 0.45) / Math.max(0.8, spread));
    const alpha = 0.24 + severity * 0.46;
    return `rgba(244, 63, 94, ${alpha.toFixed(3)})`;
  }
  return 'rgba(148, 163, 184, 0.18)';
}

export const QValueHeatmapBoard: React.FC<QValueHeatmapBoardProps> = ({
  fen,
  humanColor,
  memory,
}) => {
  const [flipped, setFlipped] = useState(humanColor === 'b');
  const [depthMode, setDepthMode] = useState<'auto' | 1 | 2 | 3>('auto');
  const [selectedPieceSq, setSelectedPieceSq] = useState<Square | null>(null);
  const [selectedMoveUci, setSelectedMoveUci] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPieceSq(null);
    setSelectedMoveUci(null);
  }, [fen]);

  const effectiveDepth: 1 | 2 | 3 =
    depthMode === 'auto' ? memory.hyperparams.searchDepth ?? 2 : depthMode;

  const evaluation = useMemo(() => {
    const chess = new Chess(fen);
    const turn = chess.turn();
    const isGameOver = chess.isGameOver();
    const board = chess.board();
    const evalRes = isGameOver
      ? { candidates: [], stateValueEstimate: 0, nodesEvaluated: 0, depthUsed: effectiveDepth }
      : evaluateLegalMoves(chess, memory, turn, effectiveDepth);

    return {
      turn,
      isGameOver,
      board,
      ...evalRes,
    };
  }, [fen, memory, effectiveDepth]);

  const filteredCandidates = useMemo(() => {
    if (!selectedPieceSq) return evaluation.candidates;
    return evaluation.candidates.filter((c) => c.from === selectedPieceSq);
  }, [evaluation.candidates, selectedPieceSq]);

  const topOverallUci = evaluation.candidates[0]?.uci ?? null;

  const activeCandidate: CandidateMoveEval | null = useMemo(() => {
    if (filteredCandidates.length === 0) return null;
    if (selectedMoveUci) {
      const found = filteredCandidates.find((c) => c.uci === selectedMoveUci);
      if (found) return found;
    }
    return filteredCandidates[0];
  }, [filteredCandidates, selectedMoveUci]);

  // Best Q per destination square for the heatmap grid
  const squareHeatmap = useMemo(() => {
    const map = new Map<Square, { best: CandidateMoveEval; count: number }>();
    for (const cand of filteredCandidates) {
      const existing = map.get(cand.to);
      if (!existing) {
        map.set(cand.to, { best: cand, count: 1 });
      } else {
        existing.count += 1;
        if (cand.qValue > existing.best.qValue) {
          existing.best = cand;
        }
      }
    }
    return map;
  }, [filteredCandidates]);

  // Squares that have at least one legal move origin
  const movableOriginSquares = useMemo(() => {
    const set = new Set<Square>();
    for (const c of evaluation.candidates) set.add(c.from);
    return set;
  }, [evaluation.candidates]);

  const { minQ, maxQ, spread, allZero } = useMemo(() => {
    if (filteredCandidates.length === 0) {
      return { minQ: 0, maxQ: 0, spread: 0, allZero: true };
    }
    let minVal = Infinity;
    let maxVal = -Infinity;
    let maxAbs = 0;
    for (const c of filteredCandidates) {
      if (c.qValue < minVal) minVal = c.qValue;
      if (c.qValue > maxVal) maxVal = c.qValue;
      const abs = Math.abs(c.qValue);
      if (abs > maxAbs) maxAbs = abs;
    }
    return {
      minQ: minVal,
      maxQ: maxVal,
      spread: maxVal - minVal,
      allZero: maxAbs < 1e-4,
    };
  }, [filteredCandidates]);

  const featureDrivers = useMemo(() => {
    if (!activeCandidate) return [];
    return FEATURE_NAMES_IT.map((name, idx) => {
      const weight = memory.valueWeights[idx] ?? 0;
      const featureVal = activeCandidate.featuresAfter[idx] ?? 0;
      const contribution = weight * featureVal;
      return { name, weight, featureVal, contribution };
    }).sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  }, [activeCandidate, memory.valueWeights]);

  const displayRanks = flipped ? [...RANKS].reverse() : [...RANKS];
  const displayFiles = flipped ? [...FILES].reverse() : [...FILES];

  const handleSquareClick = (sq: Square) => {
    if (movableOriginSquares.has(sq)) {
      if (selectedPieceSq === sq) {
        setSelectedPieceSq(null);
      } else {
        setSelectedPieceSq(sq);
        const firstForPiece = evaluation.candidates.find((c) => c.from === sq);
        if (firstForPiece) setSelectedMoveUci(firstForPiece.uci);
      }
      return;
    }

    const heat = squareHeatmap.get(sq);
    if (heat) {
      setSelectedMoveUci(heat.best.uci);
    }
  };

  const arrowCoords = activeCandidate
    ? {
        from: squareToGridCoords(activeCandidate.from, flipped),
        to: squareToGridCoords(activeCandidate.to, flipped),
        isBestOverall: activeCandidate.uci === topOverallUci,
      }
    : null;

  return (
    <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-5 space-y-5">
      {/* Section Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
        <div>
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Heatmap Q-Value sulla Scacchiera (Stato Attuale)
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Visualizza quanto vale ogni casa di destinazione secondo Q-Table, ricerca Alpha-Beta e pesi appresi. Clicca un pezzo o una mossa per ispezionarne i motivi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-900 rounded-lg border border-slate-800 text-xs">
            {(
              [
                { id: 'auto', label: `Auto (${memory.hyperparams.searchDepth}p)` },
                { id: 1, label: '1p' },
                { id: 2, label: '2p' },
                { id: 3, label: '3p' },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => setDepthMode(opt.id)}
                className={`px-2.5 py-1 rounded-md font-mono transition-colors whitespace-nowrap shrink-0 ${
                  depthMode === opt.id
                    ? 'bg-amber-500/20 text-amber-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {selectedPieceSq && (
            <button
              type="button"
              onClick={() => setSelectedPieceSq(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/40 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Filtro: {selectedPieceSq}</span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Capovolgi</span>
          </button>
        </div>
      </div>

      {/* Main 12-Col Grid: Heatmap Board + Decision Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: 8x8 Q-Value Heatmap Board */}
        <div className="lg:col-span-6 space-y-3">
          <div className="relative w-full max-w-[480px] mx-auto aspect-square rounded-xl overflow-hidden border-2 border-slate-800 shadow-2xl select-none">
            <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
              {displayRanks.map((rank) =>
                displayFiles.map((file) => {
                  const sq = `${file}${rank}` as Square;
                  const fileIndex = FILES.indexOf(file);
                  const rankIndex = RANKS.indexOf(rank);
                  const isLight = (fileIndex + rankIndex) % 2 === 0;

                  const boardRow = 8 - Number(rank);
                  const boardCol = fileIndex;
                  const piece = evaluation.board[boardRow]?.[boardCol] ?? null;

                  const heat = squareHeatmap.get(sq);
                  const isOriginSelected = selectedPieceSq === sq;
                  const isActiveFrom = activeCandidate?.from === sq;
                  const isActiveTo = activeCandidate?.to === sq;
                  const isBestDestination =
                    heat !== undefined && heat.best.uci === topOverallUci;
                  const canSelectPiece = movableOriginSquares.has(sq);

                  return (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => handleSquareClick(sq)}
                      className={`relative flex items-center justify-center transition-colors focus:outline-none ${
                        isLight ? 'bg-[#E6DEC8]' : 'bg-[#7A906E]'
                      } ${canSelectPiece || heat ? 'cursor-pointer' : 'cursor-default'} ${
                        isOriginSelected
                          ? 'ring-2 ring-inset ring-sky-400'
                          : isBestDestination
                          ? 'ring-2 ring-inset ring-amber-400'
                          : isActiveTo || isActiveFrom
                          ? 'ring-2 ring-inset ring-sky-300'
                          : ''
                      }`}
                      title={
                        heat
                          ? `${heat.best.san}: Q=${heat.best.qValue.toFixed(3)} (${(heat.best.policyProb * 100).toFixed(1)}%)`
                          : sq
                      }
                    >
                      {/* Heatmap Color Overlay */}
                      {heat && (
                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            backgroundColor: getHeatmapBackground(heat.best.qValue, maxQ, spread),
                          }}
                        />
                      )}

                      {/* Highlight for active inspected move origin/dest */}
                      {(isActiveFrom || isActiveTo) && (
                        <div
                          className={`absolute inset-0 pointer-events-none ${
                            activeCandidate?.uci === topOverallUci
                              ? 'bg-amber-400/20'
                              : 'bg-sky-400/20'
                          }`}
                        />
                      )}

                      {/* Coordinate labels on edge squares */}
                      {file === displayFiles[0] && (
                        <span
                          className={`absolute top-0.5 left-1 text-[9px] font-mono font-bold pointer-events-none ${
                            isLight ? 'text-slate-700/80' : 'text-slate-100/80'
                          }`}
                        >
                          {rank}
                        </span>
                      )}
                      {rank === displayRanks[7] && (
                        <span
                          className={`absolute bottom-0.5 left-1 text-[9px] font-mono font-bold pointer-events-none ${
                            isLight ? 'text-slate-700/80' : 'text-slate-100/80'
                          }`}
                        >
                          {file}
                        </span>
                      )}

                      {/* Piece SVG */}
                      {piece && (
                        <ChessPieceSvg
                          type={piece.type}
                          color={piece.color}
                          className="relative z-10 w-[76%] h-[76%] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]"
                        />
                      )}

                      {/* Q-value Badge on candidate destination square */}
                      {heat && (
                        <span
                          className={`absolute bottom-0.5 right-0.5 z-20 px-1 py-0.2 rounded text-[9px] sm:text-[10px] font-mono font-bold tabular-nums leading-tight shadow ${
                            heat.best.uci === topOverallUci
                              ? 'bg-amber-400 text-slate-950'
                              : spread >= 0.02 && maxQ - heat.best.qValue <= 0.12
                              ? 'bg-slate-950/85 text-emerald-300 border border-emerald-500/40'
                              : spread >= 0.02 && maxQ - heat.best.qValue >= 0.45
                              ? 'bg-slate-950/85 text-rose-300 border border-rose-500/40'
                              : 'bg-slate-950/80 text-slate-200 border border-slate-600/50'
                          }`}
                        >
                          {heat.best.qValue >= 0 ? '+' : ''}
                          {heat.best.qValue.toFixed(2)}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {/* SVG Move Arrow Overlay */}
            {arrowCoords && (
              <svg
                viewBox="0 0 800 800"
                className="absolute inset-0 w-full h-full pointer-events-none z-20"
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="heatmap-arrow-best"
                    markerWidth="4.5"
                    markerHeight="4.5"
                    refX="2.8"
                    refY="2.25"
                    orient="auto"
                  >
                    <polygon points="0 0, 4.5 2.25, 0 4.5" fill="#F59E0B" />
                  </marker>
                  <marker
                    id="heatmap-arrow-inspect"
                    markerWidth="4.5"
                    markerHeight="4.5"
                    refX="2.8"
                    refY="2.25"
                    orient="auto"
                  >
                    <polygon points="0 0, 4.5 2.25, 0 4.5" fill="#38BDF8" />
                  </marker>
                </defs>
                <line
                  x1={arrowCoords.from.x}
                  y1={arrowCoords.from.y}
                  x2={arrowCoords.to.x}
                  y2={arrowCoords.to.y}
                  stroke={arrowCoords.isBestOverall ? '#F59E0B' : '#38BDF8'}
                  strokeWidth="12"
                  strokeOpacity="0.82"
                  strokeLinecap="round"
                  markerEnd={
                    arrowCoords.isBestOverall
                      ? 'url(#heatmap-arrow-best)'
                      : 'url(#heatmap-arrow-inspect)'
                  }
                />
              </svg>
            )}
          </div>

          {/* Dynamic Heatmap Color Legend */}
          <div className="max-w-[480px] mx-auto bg-[#080D17] border border-slate-800 rounded-lg px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-300">
              <span className="text-rose-300">Min: {minQ.toFixed(2)}</span>
              <span className="text-slate-400">Scala Q(s,a)</span>
              <span className="text-emerald-300">Max: {maxQ >= 0 ? '+' : ''}{maxQ.toFixed(2)}</span>
            </div>
            <div
              className="h-2 rounded-full w-full"
              style={{
                background:
                  'linear-gradient(90deg, rgba(244,63,94,0.85) 0%, rgba(148,163,184,0.45) 50%, rgba(16,185,129,0.9) 100%)',
              }}
            />
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Sconsigliata</span>
              <span className="text-amber-300 font-medium">Bordo oro = miglior mossa</span>
              <span>Ottimale</span>
            </div>
          </div>
        </div>

        {/* Right: Why the Bot Chooses These Moves */}
        <div className="lg:col-span-6 space-y-4">
          {/* Position Metadata Strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-[#080D17] border border-slate-800">
              <div className="text-[11px] text-slate-400">Turno Attuale</div>
              <div className="text-sm font-semibold text-slate-100 mt-0.5">
                {evaluation.turn === 'w' ? 'Bianco' : 'Nero'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#080D17] border border-slate-800">
              <div className="text-[11px] text-slate-400">Valore Stato V(s)</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-amber-300 mt-0.5">
                {evaluation.stateValueEstimate >= 0 ? '+' : ''}
                {evaluation.stateValueEstimate.toFixed(3)}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#080D17] border border-slate-800">
              <div className="text-[11px] text-slate-400">Ricerca αβ</div>
              <div className="text-sm font-mono font-semibold tabular-nums text-emerald-300 mt-0.5">
                {evaluation.depthUsed}p · {evaluation.nodesEvaluated} nodi
              </div>
            </div>
          </div>

          {evaluation.isGameOver ? (
            <div className="p-4 rounded-lg bg-slate-900/70 border border-slate-800 text-xs text-slate-300">
              La partita attuale è terminata: avvia una nuova partita nell’Arena per ispezionare nuove mosse legali.
            </div>
          ) : (
            <>
              {/* Active Move Formula Breakdown */}
              {activeCandidate && (
                <div className="p-4 rounded-xl bg-[#080D17] border border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">Mossa ispezionata:</span>
                      <span className="font-mono text-base font-bold text-amber-300">
                        {activeCandidate.san}
                      </span>
                      {activeCandidate.uci === topOverallUci && (
                        <span className="text-[11px] font-semibold text-emerald-300">
                          · #1 consigliata
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-xs tabular-nums text-sky-300">
                      π = {(activeCandidate.policyProb * 100).toFixed(1)}% · Q ={' '}
                      {activeCandidate.qValue >= 0 ? '+' : ''}
                      {activeCandidate.qValue.toFixed(3)}
                    </div>
                  </div>

                  {/* Additive Q Components */}
                  {(() => {
                    const qMemWeight = evaluation.depthUsed > 1 ? 0.25 : 0.4;
                    const qMemContrib = qMemWeight * activeCandidate.qTableMemory;
                    const policyPart =
                      activeCandidate.qValue - qMemContrib - activeCandidate.valueAfter;
                    return (
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
                          <div className="text-[11px] text-slate-400">
                            Q-Table ({Math.round(qMemWeight * 100)}%)
                          </div>
                          <div className="font-mono font-semibold tabular-nums text-slate-100 mt-0.5">
                            {qMemContrib >= 0 ? '+' : ''}
                            {qMemContrib.toFixed(3)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Valore αβ(V)</div>
                          <div className="font-mono font-semibold tabular-nums text-emerald-300 mt-0.5">
                            {activeCandidate.valueAfter >= 0 ? '+' : ''}
                            {activeCandidate.valueAfter.toFixed(3)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
                          <div className="text-[11px] text-slate-400">Spinta Policy π</div>
                          <div className="font-mono font-semibold tabular-nums text-sky-300 mt-0.5">
                            {policyPart >= 0 ? '+' : ''}
                            {policyPart.toFixed(3)}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Top Feature Drivers */}
                  <div>
                    <div className="text-[11px] text-slate-400 mb-2">
                      Fattori principali nella posizione risultante (w_V · φ(s’)):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {featureDrivers.slice(0, 4).map((drv) => (
                        <div
                          key={drv.name}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-900/70 border border-slate-800/80 text-xs"
                        >
                          <span className="text-slate-300 truncate pr-2">{drv.name}</span>
                          <span
                            className={`font-mono tabular-nums shrink-0 ${
                              drv.contribution > 0.005
                                ? 'text-emerald-400'
                                : drv.contribution < -0.005
                                ? 'text-rose-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {drv.contribution >= 0 ? '+' : ''}
                            {drv.contribution.toFixed(3)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Clickable Ranked Move List */}
              <div className="bg-[#080D17] border border-slate-800 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">
                    {selectedPieceSq
                      ? `Mosse legali da ${selectedPieceSq}`
                      : 'Classifica Mosse Candidate (clicca per vedere la freccia)'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {filteredCandidates.length} mosse
                  </span>
                </div>

                {allZero && (
                  <p className="text-[11px] text-amber-300/90 leading-relaxed">
                    I pesi RL sono ancora a 0.000: tutte le mosse non di matto hanno Q = 0.00. Gioca una partita o esegui Self-Play per colorare la heatmap.
                  </p>
                )}

                <div className="max-h-60 overflow-y-auto pr-1 space-y-1.5">
                  {filteredCandidates.slice(0, 12).map((cand, idx) => {
                    const isSelected = activeCandidate?.uci === cand.uci;
                    const pctExact = cand.policyProb * 100;
                    const pctLabel = pctExact >= 10 ? pctExact.toFixed(0) : pctExact.toFixed(1);
                    return (
                      <button
                        key={cand.uci}
                        type="button"
                        onClick={() => setSelectedMoveUci(cand.uci)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs border transition-colors ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-500/50 text-slate-100'
                            : 'bg-slate-900/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 font-mono tabular-nums">
                          <span className="text-slate-500 w-5 text-left">#{idx + 1}</span>
                          <span className="font-bold text-amber-300">{cand.san}</span>
                          <span className="text-[11px] text-slate-400">
                            ({cand.from}→{cand.to})
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono tabular-nums">
                          <span
                            className={
                              cand.qValue >= 0.005
                                ? 'text-emerald-300'
                                : cand.qValue <= -0.005
                                ? 'text-rose-300'
                                : 'text-slate-300'
                            }
                          >
                            Q={cand.qValue >= 0 ? '+' : ''}
                            {cand.qValue.toFixed(2)}
                          </span>
                          <span className="text-sky-300 w-11 text-right">{pctLabel}%</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
