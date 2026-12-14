import {
  RLMemoryState,
  normalizeMemoryState,
  runSelfPlayEpisode,
  trainFromPgnDataset,
} from '../rl/chessRlEngine';
import { parseMultiGamePgn } from '../rl/pgnDataset';

export interface SelfPlayStartMessage {
  type: 'start';
  memory: RLMemoryState;
  episodes: number;
  depth: 1 | 2;
}

export interface PgnTrainStartMessage {
  type: 'train-pgn';
  memory: RLMemoryState;
  pgnText: string;
  maxGames?: number;
}

export interface SelfPlayStopMessage {
  type: 'stop';
}

export type SelfPlayWorkerInMessage =
  | SelfPlayStartMessage
  | PgnTrainStartMessage
  | SelfPlayStopMessage;

export interface PgnDoneSummary {
  gamesTrained: number;
  pliesLearned: number;
  failedGames: number;
}

export type SelfPlayWorkerOutMessage =
  | { type: 'progress'; current: number; total: number; memory: RLMemoryState }
  | { type: 'done'; memory: RLMemoryState; pgnSummary?: PgnDoneSummary }
  | { type: 'error'; message: string };

let stopRequested = false;

self.onmessage = (event: MessageEvent<SelfPlayWorkerInMessage>) => {
  const msg = event.data;
  if (msg.type === 'stop') {
    stopRequested = true;
    return;
  }

  if (msg.type === 'start') {
    stopRequested = false;
    let working = normalizeMemoryState(msg.memory);
    const total = Math.max(1, msg.episodes);
    const depth = msg.depth;
    let current = 0;

    const runNext = () => {
      try {
        if (stopRequested || current >= total) {
          const doneMsg: SelfPlayWorkerOutMessage = { type: 'done', memory: working };
          self.postMessage(doneMsg);
          return;
        }

        const res = runSelfPlayEpisode(working, 68, depth);
        working = res.updatedMemory;
        current += 1;

        const progMsg: SelfPlayWorkerOutMessage = {
          type: 'progress',
          current,
          total,
          memory: working,
        };
        self.postMessage(progMsg);

        if (stopRequested || current >= total) {
          const doneMsg: SelfPlayWorkerOutMessage = { type: 'done', memory: working };
          self.postMessage(doneMsg);
        } else {
          // Yield to event loop so 'stop' messages are processed immediately
          setTimeout(runNext, 0);
        }
      } catch (err) {
        const errMsg: SelfPlayWorkerOutMessage = {
          type: 'error',
          message: err instanceof Error ? err.message : 'Errore nel worker Self-Play',
        };
        self.postMessage(errMsg);
      }
    };

    runNext();
    return;
  }

  if (msg.type === 'train-pgn') {
    stopRequested = false;
    let working = normalizeMemoryState(msg.memory);
    const games = parseMultiGamePgn(msg.pgnText).slice(0, msg.maxGames ?? 60);
    const total = games.length;

    if (total === 0) {
      self.postMessage({
        type: 'done',
        memory: working,
        pgnSummary: { gamesTrained: 0, pliesLearned: 0, failedGames: 0 },
      } satisfies SelfPlayWorkerOutMessage);
      return;
    }

    let current = 0;
    let gamesTrained = 0;
    let pliesLearned = 0;
    let failedGames = 0;

    const runNextGame = () => {
      try {
        if (stopRequested || current >= total) {
          self.postMessage({
            type: 'done',
            memory: working,
            pgnSummary: { gamesTrained, pliesLearned, failedGames },
          } satisfies SelfPlayWorkerOutMessage);
          return;
        }

        const report = trainFromPgnDataset(working, games[current], { maxGames: 1 });
        working = report.updatedMemory;
        gamesTrained += report.gamesTrained;
        pliesLearned += report.pliesLearned;
        failedGames += report.failedGames;
        current += 1;

        self.postMessage({
          type: 'progress',
          current,
          total,
          memory: working,
        } satisfies SelfPlayWorkerOutMessage);

        if (stopRequested || current >= total) {
          self.postMessage({
            type: 'done',
            memory: working,
            pgnSummary: { gamesTrained, pliesLearned, failedGames },
          } satisfies SelfPlayWorkerOutMessage);
        } else {
          setTimeout(runNextGame, 0);
        }
      } catch (err) {
        self.postMessage({
          type: 'error',
          message: err instanceof Error ? err.message : 'Errore durante il training PGN',
        } satisfies SelfPlayWorkerOutMessage);
      }
    };

    runNextGame();
  }
};
