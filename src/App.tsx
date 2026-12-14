import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess, Color, PieceSymbol, Square } from 'chess.js';
import {
  RLDecisionSnapshot,
  RLMemoryState,
  buildStateCountsFromHistory,
  computeStepReward,
  createInitialMemory,
  extractBoardFeatures,
  getStateKey,
  loadMemoryFromStorage,
  recordTransitionAndLearn,
  runSelfPlayEpisode,
  saveMemoryToStorage,
  selectRLMove,
  toUci,
  trainFromPgnDataset,
  updateEloRatings,
} from './rl/chessRlEngine';
import { parseMultiGamePgn, sampleCuratedPgnBatch } from './rl/pgnDataset';
import {
  MIN_PLIES_FOR_ABANDON,
  PlayerProfile,
  adaptiveSearchDepth,
  adjudicateAbandonedGame,
  createInitialPlayerProfile,
  gradeMove,
  loadPlayerProfile,
  recordBotMoveLoss,
  recordGameResult,
  recordHumanMoveLoss,
  savePlayerProfile,
} from './rl/adaptiveLevel';
import { classifyLoss } from './rl/winProbability';
import { ChessArenaView, MoveHistoryEntry } from './components/ChessArenaView';
import { BrainInspectorView } from './components/BrainInspectorView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { soundFx } from './utils/soundFx';
import type { SelfPlayWorkerInMessage, SelfPlayWorkerOutMessage } from './workers/selfPlayWorker';

type ActiveTab = 'arena' | 'brain';

const TAB_LABELS: Record<ActiveTab, string> = {
  arena: 'Arena & Modello',
  brain: 'Ispeziona Cervello',
};

/** Mossa del giocatore da analizzare durante il turno del bot */
interface PendingHumanGrade {
  fenBefore: string;
  uci: string;
  ply: number;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('arena');

  const [fen, setFen] = useState<string>(() => new Chess().fen());
  const [humanColor, setHumanColor] = useState<Color>('w');
  const [lastMoveSquares, setLastMoveSquares] = useState<{ from: Square; to: Square } | null>(null);
  const [moveHistory, setMoveHistory] = useState<MoveHistoryEntry[]>([]);
  const [lastDecision, setLastDecision] = useState<RLDecisionSnapshot | null>(null);

  const [memory, setMemory] = useState<RLMemoryState>(() => loadMemoryFromStorage());
  const memoryRef = useRef<RLMemoryState>(memory);
  const episodeRewardRef = useRef<number>(0);
  const episodeTdSumRef = useRef<number>(0);
  const episodeTdCountRef = useRef<number>(0);
  const botTimerRef = useRef<number | null>(null);
  const selfPlayWorkerRef = useRef<Worker | null>(null);

  const [isBotThinking, setIsBotThinking] = useState(false);
  const [isSelfPlaying, setIsSelfPlaying] = useState(false);
  const [selfPlayProgress, setSelfPlayProgress] = useState<{ current: number; total: number } | null>(null);
  const [isTrainingPgn, setIsTrainingPgn] = useState(false);
  const [pgnTrainProgress, setPgnTrainProgress] = useState<{ current: number; total: number } | null>(null);
  const [pgnTrainStatus, setPgnTrainStatus] = useState<{ text: string; isError?: boolean } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const commitMemory = useCallback((next: RLMemoryState) => {
    memoryRef.current = next;
    setMemory(next);
    saveMemoryToStorage(next);
  }, []);

  // Livello adattivo: profilo del giocatore (salvato a parte, sopravvive al "Reset Cervello")
  const [profile, setProfile] = useState<PlayerProfile>(() => loadPlayerProfile());
  const profileRef = useRef<PlayerProfile>(profile);
  // Una partita "valutata" aggiorna il livello a fine gioco. Non lo è se usi Annulla
  // o se il livello adattivo è stato attivato a partita già iniziata.
  const [gameRated, setGameRatedState] = useState<boolean>(profile.enabled);
  const gameRatedRef = useRef<boolean>(profile.enabled);
  // Valutazione (dal punto di vista del bot) dopo la sua ultima mossa: serve a giudicare le partite abbandonate
  const lastBotEvalRef = useRef<number | null>(null);

  const commitProfile = useCallback((next: PlayerProfile) => {
    profileRef.current = next;
    setProfile(next);
    savePlayerProfile(next);
  }, []);

  const setGameRated = useCallback((rated: boolean) => {
    gameRatedRef.current = rated;
    setGameRatedState(rated);
  }, []);

  useEffect(() => {
    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
      }
      if (selfPlayWorkerRef.current) {
        selfPlayWorkerRef.current.terminate();
        selfPlayWorkerRef.current = null;
      }
    };
  }, []);

  const finalizeHumanVsBotEpisode = useCallback(
    (chessAfter: Chess, workingMem: RLMemoryState) => {
      const botColor: Color = humanColor === 'w' ? 'b' : 'w';
      let winner: 'bot' | 'human' | 'draw' = 'draw';
      const next = {
        ...workingMem,
        hyperparams: { ...workingMem.hyperparams },
        metrics: [...workingMem.metrics],
      };

      if (chessAfter.isCheckmate()) {
        const winnerColor = chessAfter.turn() === 'w' ? 'b' : 'w';
        if (winnerColor === botColor) {
          winner = 'bot';
          next.botWins += 1;
        } else {
          winner = 'human';
          next.humanWins += 1;
        }
      } else {
        next.draws += 1;
      }

      if (gameRatedRef.current && profileRef.current.enabled) {
        const botScore = winner === 'bot' ? 1 : winner === 'draw' ? 0.5 : 0;
        commitProfile(recordGameResult(profileRef.current, botScore));
      }
      // Partita finita: "Nuova Partita" non deve contarla una seconda volta come abbandonata
      setGameRated(false);

      const eloUpdate = updateEloRatings(next.humanElo, next.botElo, winner);
      next.humanElo = eloUpdate.humanElo;
      next.botElo = eloUpdate.botElo;
      next.lastEloDelta = {
        human: eloUpdate.deltaHuman,
        bot: eloUpdate.deltaBot,
        result: winner,
      };

      next.hyperparams.epsilon = Math.max(
        next.hyperparams.epsilonMin,
        next.hyperparams.epsilon * next.hyperparams.epsilonDecay
      );

      const nextEpisodeNum =
        (next.metrics[next.metrics.length - 1]?.episode ?? next.metrics.length) + 1;

      next.metrics = [
        ...next.metrics.slice(-199),
        {
          episode: nextEpisodeNum,
          totalReward: Number(episodeRewardRef.current.toFixed(2)),
          epsilon: Number(next.hyperparams.epsilon.toFixed(3)),
          winner,
          avgTdError:
            episodeTdCountRef.current > 0
              ? Number((episodeTdSumRef.current / episodeTdCountRef.current).toFixed(3))
              : 0,
          plies: moveHistory.length + 1,
          userImitationHits: next.userImitationCount,
        },
      ];

      commitMemory(next);
      soundFx.playGameOver();
    },
    [commitMemory, commitProfile, humanColor, moveHistory.length, setGameRated]
  );

  const triggerBotTurn = useCallback(
    (
      currentFen: string,
      currentPly: number,
      historySans: string[],
      humanMoveToGrade?: PendingHumanGrade
    ) => {
      const chess = new Chess(currentFen);
      if (chess.isGameOver()) return;

      setIsBotThinking(true);
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
      }

      botTimerRef.current = window.setTimeout(() => {
        const botColor = chess.turn();
        const stateKey = getStateKey(chess.fen());
        const featuresBefore = extractBoardFeatures(chess, botColor);
        const recentStateCounts = buildStateCountsFromHistory(historySans);

        let nextProfile = profileRef.current;
        const adaptiveOn = nextProfile.enabled;

        // 1) Quanto ha perso il giocatore con la sua ultima mossa?
        if (adaptiveOn && humanMoveToGrade) {
          const grade = gradeMove(
            new Chess(humanMoveToGrade.fenBefore),
            memoryRef.current,
            humanMoveToGrade.uci
          );
          if (grade) {
            nextProfile = recordHumanMoveLoss(nextProfile, grade.loss);
            setMoveHistory((prev) =>
              prev.map((entry) =>
                entry.ply === humanMoveToGrade.ply
                  ? { ...entry, loss: grade.loss, quality: grade.quality, bestSan: grade.bestSan }
                  : entry
              )
            );
          }
        }

        // 2) Il bot sceglie: con il livello adattivo usa la temperatura del profilo al posto di ε
        const decision = selectRLMove(
          chess,
          memoryRef.current,
          adaptiveOn ? adaptiveSearchDepth(nextProfile) : undefined,
          false,
          recentStateCounts,
          adaptiveOn ? { temperature: nextProfile.temperature } : undefined
        );
        if (!decision) {
          if (nextProfile !== profileRef.current) commitProfile(nextProfile);
          setIsBotThinking(false);
          return;
        }

        // 3) La temperatura si corregge in base a quanto ha sbagliato il bot rispetto all'obiettivo
        if (adaptiveOn && typeof decision.moveLoss === 'number') {
          nextProfile = recordBotMoveLoss(nextProfile, decision.moveLoss);
        }
        if (nextProfile !== profileRef.current) commitProfile(nextProfile);
        lastBotEvalRef.current = decision.evalAfter ?? null;
        const botMoveLoss = adaptiveOn ? decision.moveLoss : undefined;

        const playedMove = chess.move(decision.moveSan);
        const nextStateKey = getStateKey(chess.fen());
        const featuresAfter = extractBoardFeatures(chess, botColor);
        const done = chess.isGameOver();
        const reward = computeStepReward(featuresBefore, featuresAfter, chess, botColor, botColor);

        const { updatedMemory, tdError } = recordTransitionAndLearn(memoryRef.current, {
          stateKey,
          moveSan: decision.moveSan,
          moveUci: decision.moveUci,
          reward,
          nextStateKey,
          done,
          source: 'bot',
          featuresBefore,
          featuresAfter,
        });

        episodeRewardRef.current += reward;
        episodeTdSumRef.current += Math.abs(tdError);
        episodeTdCountRef.current += 1;

        setLastDecision({ ...decision, tdError });
        setFen(chess.fen());
        setLastMoveSquares({ from: playedMove.from, to: playedMove.to });
        setMoveHistory((prev) => [
          ...prev,
          {
            ply: currentPly + 1,
            san: playedMove.san,
            color: botColor,
            reward,
            tdError,
            strategy: decision.strategy,
            loss: botMoveLoss,
            quality: typeof botMoveLoss === 'number' ? classifyLoss(botMoveLoss) : undefined,
          },
        ]);

        if (chess.inCheck()) soundFx.playCheck();
        else if (playedMove.captured) soundFx.playCapture();
        else soundFx.playMove();

        commitMemory(updatedMemory);
        setIsBotThinking(false);

        if (done) {
          finalizeHumanVsBotEpisode(chess, updatedMemory);
        }
      }, 420);
    },
    [commitMemory, commitProfile, finalizeHumanVsBotEpisode]
  );

  const handleHumanMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    const chess = new Chess(fen);
    if (chess.turn() !== humanColor || chess.isGameOver()) return;

    const stateKey = getStateKey(chess.fen());
    const featuresBefore = extractBoardFeatures(chess, humanColor);

    const mv = chess.move({ from, to, promotion });
    if (!mv) return;

    const nextStateKey = getStateKey(chess.fen());
    const featuresAfter = extractBoardFeatures(chess, humanColor);
    const done = chess.isGameOver();
    const reward = computeStepReward(featuresBefore, featuresAfter, chess, humanColor, humanColor);

    const { updatedMemory, tdError } = recordTransitionAndLearn(memoryRef.current, {
      stateKey,
      moveSan: mv.san,
      moveUci: toUci(mv),
      reward,
      nextStateKey,
      done,
      source: 'human',
      featuresBefore,
      featuresAfter,
    });

    commitMemory(updatedMemory);

    const nextPly = moveHistory.length + 1;
    setFen(chess.fen());
    setLastMoveSquares({ from: mv.from, to: mv.to });
    setMoveHistory((prev) => [
      ...prev,
      {
        ply: nextPly,
        san: mv.san,
        color: humanColor,
        reward,
        tdError,
        strategy: 'HUMAN',
      },
    ]);

    if (chess.inCheck()) soundFx.playCheck();
    else if (mv.captured) soundFx.playCapture();
    else soundFx.playMove();

    if (done) {
      finalizeHumanVsBotEpisode(chess, updatedMemory);
    } else {
      triggerBotTurn(chess.fen(), nextPly, [...moveHistory.map((m) => m.san), mv.san], {
        fenBefore: fen,
        uci: toUci(mv),
        ply: nextPly,
      });
    }
  };

  const resetBoard = (nextHumanColor: Color = humanColor) => {
    // Una partita valutata interrotta a metà conta lo stesso: la giudica la valutazione del motore,
    // così non si può evitare una sconfitta ricominciando
    if (
      gameRatedRef.current &&
      profileRef.current.enabled &&
      moveHistory.length >= MIN_PLIES_FOR_ABANDON &&
      !new Chess(fen).isGameOver()
    ) {
      const botScore = adjudicateAbandonedGame(lastBotEvalRef.current);
      if (botScore !== null) {
        commitProfile(recordGameResult(profileRef.current, botScore));
      }
    }
    lastBotEvalRef.current = null;
    setGameRated(profileRef.current.enabled);

    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    const fresh = new Chess();
    episodeRewardRef.current = 0;
    episodeTdSumRef.current = 0;
    episodeTdCountRef.current = 0;
    setIsBotThinking(false);
    setFen(fresh.fen());
    setLastMoveSquares(null);
    setMoveHistory([]);
    setLastDecision(null);

    if (nextHumanColor === 'b') {
      triggerBotTurn(fresh.fen(), 0, []);
    }
  };

  const handleUndoMove = () => {
    if (moveHistory.length < 2 || isBotThinking || isSelfPlaying) return;
    if (new Chess(fen).isGameOver()) return;

    // Annullare le mosse falserebbe la misura del tuo livello: questa partita non conta più
    setGameRated(false);

    const undoneEntries = moveHistory.slice(-2);
    for (const entry of undoneEntries) {
      if (entry.strategy !== 'HUMAN') {
        episodeRewardRef.current -= entry.reward;
        if (typeof entry.tdError === 'number' && episodeTdCountRef.current > 0) {
          episodeTdSumRef.current = Math.max(0, episodeTdSumRef.current - Math.abs(entry.tdError));
          episodeTdCountRef.current -= 1;
        }
      }
    }

    const targetMoves = moveHistory.slice(0, -2);
    const fresh = new Chess();
    let lastSquares: { from: Square; to: Square } | null = null;
    for (const m of targetMoves) {
      const played = fresh.move(m.san);
      if (played) {
        lastSquares = { from: played.from, to: played.to };
      }
    }
    setFen(fresh.fen());
    setMoveHistory(targetMoves);
    setLastMoveSquares(lastSquares);
    setLastDecision(null);
  };

  const handleFlipBoard = () => {
    const nextColor: Color = humanColor === 'w' ? 'b' : 'w';
    setHumanColor(nextColor);
    resetBoard(nextColor);
  };

  const handleUpdateHyperparam = (key: keyof RLMemoryState['hyperparams'], value: number) => {
    const next: RLMemoryState = {
      ...memoryRef.current,
      hyperparams: {
        ...memoryRef.current.hyperparams,
        [key]: value,
      },
    };
    commitMemory(next);
  };

  const handleToggleAdaptive = () => {
    const enabled = !profileRef.current.enabled;
    commitProfile({ ...profileRef.current, enabled });
    // Conta per l'adattamento solo se attivato prima della tua prima mossa
    setGameRated(enabled && !moveHistory.some((m) => m.strategy === 'HUMAN'));
  };

  const handleResetProfile = () => {
    const enabled = profileRef.current.enabled;
    commitProfile(createInitialPlayerProfile(enabled));
    setGameRated(enabled && !moveHistory.some((m) => m.strategy === 'HUMAN'));
  };

  const handleStopSelfPlay = () => {
    if (selfPlayWorkerRef.current) {
      const stopMsg: SelfPlayWorkerInMessage = { type: 'stop' };
      selfPlayWorkerRef.current.postMessage(stopMsg);
    }
  };

  const handleRunSelfPlay = (episodes: number) => {
    if (isSelfPlaying || isBotThinking || isTrainingPgn) return;
    setIsSelfPlaying(true);
    setSelfPlayProgress({ current: 0, total: episodes });

    const runFallbackMainThread = () => {
      let completed = 0;
      let working = memoryRef.current;

      const runChunk = () => {
        const res = runSelfPlayEpisode(working, 68, 2);
        working = res.updatedMemory;
        completed += 1;
        commitMemory(working);
        setSelfPlayProgress({ current: completed, total: episodes });

        if (completed < episodes) {
          window.setTimeout(runChunk, 12);
        } else {
          setIsSelfPlaying(false);
          setSelfPlayProgress(null);
        }
      };

      window.setTimeout(runChunk, 10);
    };

    if (typeof Worker === 'undefined') {
      runFallbackMainThread();
      return;
    }

    try {
      const worker = new Worker(new URL('./workers/selfPlayWorker.ts', import.meta.url), {
        type: 'module',
      });
      selfPlayWorkerRef.current = worker;

      worker.onmessage = (event: MessageEvent<SelfPlayWorkerOutMessage>) => {
        const msg = event.data;
        if (msg.type === 'progress') {
          commitMemory(msg.memory);
          setSelfPlayProgress({ current: msg.current, total: msg.total });
        } else if (msg.type === 'done') {
          commitMemory(msg.memory);
          setIsSelfPlaying(false);
          setSelfPlayProgress(null);
          worker.terminate();
          if (selfPlayWorkerRef.current === worker) {
            selfPlayWorkerRef.current = null;
          }
        } else if (msg.type === 'error') {
          setIsSelfPlaying(false);
          setSelfPlayProgress(null);
          worker.terminate();
          if (selfPlayWorkerRef.current === worker) {
            selfPlayWorkerRef.current = null;
          }
        }
      };

      worker.onerror = () => {
        worker.terminate();
        if (selfPlayWorkerRef.current === worker) {
          selfPlayWorkerRef.current = null;
        }
        runFallbackMainThread();
      };

      const startMsg: SelfPlayWorkerInMessage = {
        type: 'start',
        memory: memoryRef.current,
        episodes,
        depth: 2,
      };
      worker.postMessage(startMsg);
    } catch {
      runFallbackMainThread();
    }
  };

  const handleTrainPgnDataset = (pgnText: string, maxGames = 60) => {
    if (isSelfPlaying || isBotThinking || isTrainingPgn) return;
    const games = parseMultiGamePgn(pgnText).slice(0, maxGames);
    if (games.length === 0) {
      setPgnTrainStatus({
        text: 'Nessuna partita PGN valida trovata nel testo o nel file.',
        isError: true,
      });
      return;
    }

    setPgnTrainStatus(null);
    setIsTrainingPgn(true);
    setPgnTrainProgress({ current: 0, total: games.length });

    const runFallbackMainThread = () => {
      let idx = 0;
      let gamesTrained = 0;
      let pliesLearned = 0;
      let failedGames = 0;
      let working = memoryRef.current;

      const stepGame = () => {
        const report = trainFromPgnDataset(working, games[idx], { maxGames: 1 });
        working = report.updatedMemory;
        gamesTrained += report.gamesTrained;
        pliesLearned += report.pliesLearned;
        failedGames += report.failedGames;
        idx += 1;
        commitMemory(working);
        setPgnTrainProgress({ current: idx, total: games.length });

        if (idx < games.length) {
          window.setTimeout(stepGame, 8);
        } else {
          setIsTrainingPgn(false);
          setPgnTrainProgress(null);
          setPgnTrainStatus({
            text:
              gamesTrained > 0
                ? `Dataset appreso: ${gamesTrained} partite (${pliesLearned} semimosse).${
                    failedGames > 0 ? ` ${failedGames} ignorate.` : ''
                  }`
                : 'Nessuna mossa valida trovata nelle partite PGN.',
            isError: gamesTrained === 0,
          });
        }
      };

      window.setTimeout(stepGame, 8);
    };

    if (typeof Worker === 'undefined') {
      runFallbackMainThread();
      return;
    }

    try {
      const worker = new Worker(new URL('./workers/selfPlayWorker.ts', import.meta.url), {
        type: 'module',
      });
      selfPlayWorkerRef.current = worker;

      worker.onmessage = (event: MessageEvent<SelfPlayWorkerOutMessage>) => {
        const msg = event.data;
        if (msg.type === 'progress') {
          commitMemory(msg.memory);
          setPgnTrainProgress({ current: msg.current, total: msg.total });
        } else if (msg.type === 'done') {
          commitMemory(msg.memory);
          setIsTrainingPgn(false);
          setPgnTrainProgress(null);
          const s = msg.pgnSummary;
          if (s) {
            setPgnTrainStatus({
              text:
                s.gamesTrained > 0
                  ? `Dataset appreso: ${s.gamesTrained} partite (${s.pliesLearned} semimosse).${
                      s.failedGames > 0 ? ` ${s.failedGames} ignorate.` : ''
                    }`
                  : 'Nessuna mossa valida trovata nelle partite PGN.',
              isError: s.gamesTrained === 0,
            });
          }
          worker.terminate();
          if (selfPlayWorkerRef.current === worker) {
            selfPlayWorkerRef.current = null;
          }
        } else if (msg.type === 'error') {
          setIsTrainingPgn(false);
          setPgnTrainProgress(null);
          setPgnTrainStatus({ text: msg.message, isError: true });
          worker.terminate();
          if (selfPlayWorkerRef.current === worker) {
            selfPlayWorkerRef.current = null;
          }
        }
      };

      worker.onerror = () => {
        worker.terminate();
        if (selfPlayWorkerRef.current === worker) {
          selfPlayWorkerRef.current = null;
        }
        runFallbackMainThread();
      };

      const startMsg: SelfPlayWorkerInMessage = {
        type: 'train-pgn',
        memory: memoryRef.current,
        pgnText,
        maxGames,
      };
      worker.postMessage(startMsg);
    } catch {
      runFallbackMainThread();
    }
  };

  const handleTrainCuratedDataset = () => {
    handleTrainPgnDataset(sampleCuratedPgnBatch(16), 16);
  };

  const handleResetBrain = () => {
    const fresh = createInitialMemory();
    commitMemory(fresh);
    setLastDecision(null);
    setPgnTrainStatus(null);
  };

  return (
    <div className="min-h-screen bg-[#0B111E] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-800/90 bg-[#0B111E] sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#arena"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('arena');
            }}
            className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            Scacchi RL Lab
          </a>

          {/* Zone 2: 4 single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium" aria-label="Navigazione principale">
            {(Object.keys(TAB_LABELS) as ActiveTab[]).map((tab) => {
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-amber-300 border-amber-400'
                      : 'text-slate-400 border-transparent hover:text-slate-100'
                  }`}
                >
                  {TAB_LABELS[tab]}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary CTA (PWA Install when supported) */}
          <div className="shrink-0">
            <PWAInstallButton />
          </div>
        </div>

        {/* Mobile Secondary Tab Bar */}
        <div className="md:hidden border-t border-slate-800/70 px-4 py-2 flex items-center gap-3 overflow-x-auto">
          {(Object.keys(TAB_LABELS) as ActiveTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                activeTab === tab ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400'
              }`}
            >
              {TAB_LABELS[tab]}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'arena' && (
          <ChessArenaView
            fen={fen}
            humanColor={humanColor}
            isBotThinking={isBotThinking}
            isSelfPlaying={isSelfPlaying || isTrainingPgn}
            selfPlayProgress={selfPlayProgress}
            pgnTrainProgress={pgnTrainProgress}
            pgnTrainStatus={pgnTrainStatus}
            lastMoveSquares={lastMoveSquares}
            lastDecision={lastDecision}
            moveHistory={moveHistory}
            memory={memory}
            profile={profile}
            gameRated={gameRated}
            onToggleAdaptive={handleToggleAdaptive}
            onResetProfile={handleResetProfile}
            soundEnabled={soundEnabled}
            onToggleSound={() => {
              const next = !soundEnabled;
              soundFx.enabled = next;
              setSoundEnabled(next);
            }}
            onHumanMove={handleHumanMove}
            onNewGame={() => resetBoard(humanColor)}
            onUndoMove={handleUndoMove}
            onFlipBoard={handleFlipBoard}
            onUpdateHyperparam={handleUpdateHyperparam}
            onRunSelfPlay={handleRunSelfPlay}
            onStopSelfPlay={handleStopSelfPlay}
            onTrainCuratedDataset={handleTrainCuratedDataset}
            onResetBrain={handleResetBrain}
          />
        )}

        {activeTab === 'brain' && (
          <BrainInspectorView
            fen={fen}
            humanColor={humanColor}
            memory={memory}
            isTrainingPgn={isTrainingPgn}
            isSelfPlaying={isSelfPlaying}
            pgnTrainProgress={pgnTrainProgress}
            pgnTrainStatus={pgnTrainStatus}
            onTrainCuratedDataset={handleTrainCuratedDataset}
            onTrainCustomPgn={handleTrainPgnDataset}
            onStopTraining={handleStopSelfPlay}
            onImportMemory={commitMemory}
          />
        )}
      </main>

      <OfflineIndicator />
    </div>
  );
}
