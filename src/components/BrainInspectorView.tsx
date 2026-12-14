import React, { useMemo, useRef, useState } from 'react';
import { Color } from 'chess.js';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileText,
  Share2,
  Square as StopSquare,
  Upload,
  X,
} from 'lucide-react';
import {
  FEATURE_NAMES_IT,
  MAX_Q_STATES,
  MAX_REPLAY_BUFFER,
  RLMemoryState,
  normalizeMemoryState,
} from '../rl/chessRlEngine';
import { QValueHeatmapBoard } from './QValueHeatmapBoard';

interface BrainInspectorViewProps {
  fen: string;
  humanColor: Color;
  memory: RLMemoryState;
  isTrainingPgn?: boolean;
  isSelfPlaying?: boolean;
  pgnTrainProgress?: { current: number; total: number } | null;
  pgnTrainStatus?: { text: string; isError?: boolean } | null;
  onTrainCuratedDataset?: () => void;
  onTrainCustomPgn?: (pgnText: string, maxGames?: number) => void;
  onStopTraining?: () => void;
  onImportMemory: (imported: RLMemoryState) => void;
}

interface CapacitorFilesystemPlugin {
  writeFile(options: {
    path: string;
    data: string;
    directory?: string;
    encoding?: string;
    recursive?: boolean;
  }): Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share(options: {
    title?: string;
    text?: string;
    url?: string;
    dialogTitle?: string;
  }): Promise<{ activityType?: string }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Filesystem?: CapacitorFilesystemPlugin;
    Share?: CapacitorSharePlugin;
  };
}

function getCapacitor(): CapacitorGlobal | undefined {
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

function isCapacitorNative(): boolean {
  return Boolean(getCapacitor()?.isNativePlatform?.());
}

export const BrainInspectorView: React.FC<BrainInspectorViewProps> = ({
  fen,
  humanColor,
  memory,
  isTrainingPgn = false,
  isSelfPlaying = false,
  pgnTrainProgress,
  pgnTrainStatus,
  onTrainCuratedDataset,
  onTrainCustomPgn,
  onStopTraining,
  onImportMemory,
}) => {
  const [bufferFilter, setBufferFilter] = useState<'all' | 'human' | 'bot' | 'selfplay' | 'dataset'>('all');
  const [importError, setImportError] = useState<string | null>(null);
  const [exportModalJson, setExportModalJson] = useState<string | null>(null);
  const [exportCopied, setExportCopied] = useState(false);
  const [exportStatusMsg, setExportStatusMsg] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPasteText, setImportPasteText] = useState('');
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [showPgnModal, setShowPgnModal] = useState(false);
  const [pgnPasteText, setPgnPasteText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pgnFileInputRef = useRef<HTMLInputElement>(null);
  const exportTextareaRef = useRef<HTMLTextAreaElement>(null);

  const qStatesCount = useMemo(() => Object.keys(memory.qTable).length, [memory.qTable]);
  const qActionsCount = useMemo(
    () => Object.values(memory.qTable).reduce((acc, row) => acc + Object.keys(row).length, 0),
    [memory.qTable]
  );

  const filteredBuffer = useMemo(() => {
    const reversed = [...memory.replayBuffer].reverse();
    if (bufferFilter === 'all') return reversed.slice(0, 60);
    return reversed.filter((t) => t.source === bufferFilter).slice(0, 60);
  }, [memory.replayBuffer, bufferFilter]);

  const totalEpisodes =
    memory.metrics[memory.metrics.length - 1]?.episode ?? memory.metrics.length;
  const exportFileName = `scacchi-rl-memoria-ep${totalEpisodes}.json`;

  const triggerBrowserDownload = (jsonText: string) => {
    try {
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = exportFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    } catch {
      return false;
    }
  };

  const handleOpenExport = () => {
    const jsonText = JSON.stringify(memory, null, 2);
    setExportCopied(false);
    setExportStatusMsg(null);
    setExportModalJson(jsonText);
    if (!isCapacitorNative()) {
      triggerBrowserDownload(jsonText);
    }
  };

  const handleCopyExportJson = async () => {
    if (!exportModalJson) return;
    try {
      await navigator.clipboard.writeText(exportModalJson);
      setExportCopied(true);
      setExportStatusMsg('Memoria JSON copiata negli appunti.');
      window.setTimeout(() => setExportCopied(false), 2000);
    } catch {
      // Reliable fallback inside Android WebView
      const el = exportTextareaRef.current;
      if (el) {
        el.focus();
        el.select();
        const ok = document.execCommand('copy');
        if (ok) {
          setExportCopied(true);
          setExportStatusMsg('Memoria JSON copiata negli appunti.');
          window.setTimeout(() => setExportCopied(false), 2000);
          return;
        }
      }
      setExportStatusMsg('Seleziona il testo qui sotto e usa Copia manualmente.');
    }
  };

  const handleSaveOnDevice = async () => {
    if (!exportModalJson) return;
    const cap = getCapacitor();
    const fs = cap?.Plugins?.Filesystem;
    const share = cap?.Plugins?.Share;

    if (fs) {
      try {
        await fs.writeFile({
          path: `ScacchiRL/${exportFileName}`,
          data: exportModalJson,
          directory: 'DOCUMENTS',
          encoding: 'utf8',
          recursive: true,
        });
        setExportStatusMsg(`File salvato in Documenti/ScacchiRL/${exportFileName}`);
        return;
      } catch {
        // On some Android versions Documents may require scoped share sheet via Cache
        if (share) {
          try {
            const cached = await fs.writeFile({
              path: exportFileName,
              data: exportModalJson,
              directory: 'CACHE',
              encoding: 'utf8',
            });
            await share.share({
              title: 'Salva Memoria Scacchi RL',
              url: cached.uri,
              dialogTitle: 'Salva o condividi file .json',
            });
            setExportStatusMsg(`Seleziona "Salva in File/Drive" per salvare ${exportFileName}.`);
            return;
          } catch {
            // Fall through to clipboard message
          }
        }
      }
    }

    if (!isCapacitorNative() && triggerBrowserDownload(exportModalJson)) {
      setExportStatusMsg(`Download avviato: ${exportFileName}`);
      return;
    }

    setExportStatusMsg(
      'Salvataggio diretto non supportato in questa build APK: usa "Copia JSON" oppure rigenera l’APK aggiornato da GitHub.'
    );
  };

  const handleShareExportJson = async () => {
    if (!exportModalJson) return;
    const cap = getCapacitor();
    const fs = cap?.Plugins?.Filesystem;
    const share = cap?.Plugins?.Share;

    // 1. Native Android Capacitor Share Sheet with real .json file from CACHE (no storage permissions needed)
    if (fs && share) {
      try {
        const cached = await fs.writeFile({
          path: exportFileName,
          data: exportModalJson,
          directory: 'CACHE',
          encoding: 'utf8',
        });
        await share.share({
          title: `Scacchi RL Memoria (Ep. ${memory.metrics.length})`,
          url: cached.uri,
          dialogTitle: 'Salva o condividi memoria RL (.json)',
        });
        setExportStatusMsg(`File ${exportFileName} pronto per il salvataggio o la condivisione.`);
        return;
      } catch (err) {
        if ((err as Error)?.message?.toLowerCase().includes('cancel')) return;
      }
    }

    // 2. Web Share API (Chrome Android / PWA)
    if (typeof navigator.share === 'function') {
      try {
        const file = new File([exportModalJson], exportFileName, { type: 'application/json' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'Memoria Scacchi RL Lab',
            files: [file],
          });
          setExportStatusMsg('File condiviso o salvato.');
          return;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
      try {
        await navigator.share({
          title: `Scacchi RL Memoria (Ep. ${memory.metrics.length})`,
          text: exportModalJson,
        });
        setExportStatusMsg('Memoria condivisa.');
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    setExportStatusMsg(
      'Plugin di condivisione non presente in questa build APK: usa "Copia JSON" o rigenera l’APK da GitHub.'
    );
  };

  const applyParsedMemory = (rawText: string): boolean => {
    setImportError(null);
    try {
      const parsed = JSON.parse(rawText) as RLMemoryState;
      if (!parsed || !Array.isArray(parsed.valueWeights) || typeof parsed.qTable !== 'object') {
        setImportError('JSON non valido per la memoria RL.');
        return false;
      }
      onImportMemory(normalizeMemoryState(parsed));
      setShowImportModal(false);
      setImportPasteText('');
      setImportSuccessMsg(`Memoria importata (${parsed.metrics?.length ?? 0} episodi).`);
      window.setTimeout(() => setImportSuccessMsg(null), 3000);
      return true;
    } catch {
      setImportError('Impossibile interpretare il testo come JSON valido.');
      return false;
    }
  };

  const readFileTextSafely = async (file: File): Promise<string> => {
    if (typeof file.text === 'function') {
      try {
        return await file.text();
      } catch {
        // Fallback to FileReader for older Android content:// URIs
      }
    }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsText(file);
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await readFileTextSafely(file);
      applyParsedMemory(text);
    } catch {
      setImportError('Impossibile leggere il file JSON selezionato.');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportPgnFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onTrainCustomPgn) return;
    try {
      const text = await readFileTextSafely(file);
      onTrainCustomPgn(text, 60);
    } finally {
      e.target.value = '';
    }
  };

  // Build SVG polyline points for Reward, Moving Average, and Epsilon curve
  const chartData = useMemo(() => {
    const pts = memory.metrics.slice(-80);
    if (pts.length === 0) return null;
    const width = 580;
    const height = 190;
    const padX = 32;
    const padY = 20;
    const rewards = pts.map((p) => p.totalReward);
    const minR = Math.min(-5, ...rewards);
    const maxR = Math.max(5, ...rewards);
    const rangeR = maxR - minR || 1;

    const movingAvgs = pts.map((_, idx) => {
      const start = Math.max(0, idx - 7);
      const slice = pts.slice(start, idx + 1);
      return slice.reduce((acc, item) => acc + item.totalReward, 0) / slice.length;
    });

    const rewardPoints = pts
      .map((p, idx) => {
        const x = padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
        const y = height - padY - ((p.totalReward - minR) / rangeR) * (height - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    const movingAvgPoints = movingAvgs
      .map((avg, idx) => {
        const x = padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
        const y = height - padY - ((avg - minR) / rangeR) * (height - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    const maxEps = Math.max(0.4, ...pts.map((p) => p.epsilon));
    const epsPoints = pts
      .map((p, idx) => {
        const x = padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
        const y = height - padY - (p.epsilon / maxEps) * (height - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    const lastEps = pts[pts.length - 1].epsilon;
    const lastEpsY = height - padY - (lastEps / maxEps) * (height - padY * 2);
    const lastAvg = movingAvgs[movingAvgs.length - 1];
    const recentTd =
      pts.slice(-8).reduce((acc, item) => acc + item.avgTdError, 0) / Math.min(8, pts.length);

    return {
      width,
      height,
      padX,
      padY,
      minR,
      maxR,
      maxEps,
      lastEps,
      lastEpsY,
      lastAvg,
      recentTd,
      rewardPoints,
      movingAvgPoints,
      epsPoints,
      count: pts.length,
    };
  }, [memory.metrics]);

  return (
    <div className="space-y-6">
      {/* Top Action & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Ispettore Memoria & Pesi RL</h1>
          <p className="text-sm text-slate-400 mt-1">
            Osserva come l’Experience Replay Buffer, i pesi delle feature e la Q-Table evolvono episodio dopo episodio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Esporta Memoria JSON</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setImportError(null);
              setShowImportModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importa Memoria</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>

      {importSuccessMsg && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-xs text-emerald-300">
          {importSuccessMsg}
        </div>
      )}

      {importError && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/40 text-xs text-rose-300">
          {importError}
        </div>
      )}

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Episodi Addestrati</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
            {totalEpisodes}
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            Bot {memory.botWins} · Tu {memory.humanWins} · Patte {memory.draws}
          </div>
        </div>

        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Posizioni in Q-Table</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-300 mt-1">
            {qStatesCount.toLocaleString('it-IT')}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {MAX_Q_STATES.toLocaleString('it-IT')}
            </span>
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            {qActionsCount.toLocaleString('it-IT')} coppie (stato, mossa) · LRU
          </div>
        </div>

        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Experience Replay Buffer</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-sky-300 mt-1">
            {memory.replayBuffer.length}
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            Capacità finestra: {MAX_REPLAY_BUFFER} transizioni
          </div>
        </div>

        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Mosse Apprese da Te</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-300 mt-1">
            {memory.userImitationCount}
          </div>
          <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
            Peso imitazione: {memory.hyperparams.imitationWeight.toFixed(2)}×
          </div>
        </div>
      </div>

      {/* Pre-training Dataset PGN (~1000 ELO) Card */}
      <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-sky-400" />
              <h2 className="text-base font-semibold text-slate-100">
                Dataset Partite PGN (Meccaniche ~1000 ELO)
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Pre-addestra Q-Table, Rete Value e Policy pescando a ogni clic <span className="text-slate-200">16 partite casuali da un pool di 36 partite</span> (~1000 ELO), oppure importa un tuo file <span className="font-mono text-slate-300">.pgn</span> da Lichess o Chess.com (max 60 partite per blocco).
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-sky-300 shrink-0">
            Dataset appresi: {memory.datasetGamesTrained ?? 0} partite
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onTrainCuratedDataset && (
            <button
              type="button"
              onClick={onTrainCuratedDataset}
              disabled={isTrainingPgn || isSelfPlaying}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Carica 16 Casuali ~1000 ELO (Pool 36)</span>
            </button>
          )}
          {onTrainCustomPgn && (
            <>
              <button
                type="button"
                onClick={() => pgnFileInputRef.current?.click()}
                disabled={isTrainingPgn || isSelfPlaying}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Carica File .PGN</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPgnModal(true)}
                disabled={isTrainingPgn || isSelfPlaying}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Incolla Testo PGN</span>
              </button>
              <input
                ref={pgnFileInputRef}
                type="file"
                onChange={handleImportPgnFile}
                className="hidden"
              />
            </>
          )}
          {isTrainingPgn && onStopTraining && (
            <button
              type="button"
              onClick={onStopTraining}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 transition-colors whitespace-nowrap shrink-0"
            >
              <StopSquare className="w-3 h-3 fill-current" />
              <span>Ferma</span>
            </button>
          )}
        </div>

        {pgnTrainProgress && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-sky-300">
              <span>Analisi e apprendimento partite PGN in corso...</span>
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
            className={`p-3 rounded-lg border text-xs ${
              pgnTrainStatus.isError
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
            }`}
          >
            {pgnTrainStatus.text}
          </div>
        )}
      </div>

      {/* Interactive Q-Value Heatmap on Current Board State */}
      <QValueHeatmapBoard fen={fen} humanColor={humanColor} memory={memory} />

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Learning Curve SVG */}
        <div className="lg:col-span-7 bg-[#131C2E] border border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-100">
              Curva di Apprendimento (Ricompensa & Decay ε)
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
              <span className="text-emerald-400 font-semibold">— Media Mobile (8 ep.)</span>
              <span className="text-emerald-400/60">— Singolo Episodio</span>
              <span className="text-amber-400">— Epsilon (ε)</span>
            </div>
          </div>

          {!chartData ? (
            <div className="h-48 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg">
              Completa una partita o lancia "+10 Partite" in Self-Play per tracciare la curva di apprendimento.
            </div>
          ) : (
            <div className="space-y-3">
              <svg viewBox={`0 0 ${chartData.width} ${chartData.height}`} className="w-full h-52 overflow-visible">
                {/* Grid lines */}
                {[0.2, 0.5, 0.8].map((ratio) => (
                  <line
                    key={ratio}
                    x1={chartData.padX}
                    x2={chartData.width - chartData.padX}
                    y1={chartData.padY + ratio * (chartData.height - chartData.padY * 2)}
                    y2={chartData.padY + ratio * (chartData.height - chartData.padY * 2)}
                    stroke="#1E293B"
                    strokeDasharray="3 3"
                  />
                ))}
                {/* Raw Episode Reward line (translucent) */}
                <polyline
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="1.4"
                  strokeOpacity="0.38"
                  points={chartData.rewardPoints}
                />
                {/* Moving Average Reward Trend line */}
                <polyline
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={chartData.movingAvgPoints}
                />
                {/* Epsilon line */}
                <polyline
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2"
                  strokeOpacity="0.9"
                  points={chartData.epsPoints}
                />
                {/* Left Axis: Reward */}
                <text x="2" y={chartData.padY + 4} fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono">
                  {chartData.maxR.toFixed(0)}
                </text>
                <text
                  x="2"
                  y={chartData.height - chartData.padY}
                  fill="#94A3B8"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {chartData.minR.toFixed(0)}
                </text>
                {/* Right Axis: Epsilon % */}
                <text
                  x={chartData.width - chartData.padX + 4}
                  y={chartData.padY + 4}
                  fill="#FBBF24"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  {(chartData.maxEps * 100).toFixed(0)}%
                </text>
                <text
                  x={chartData.width - chartData.padX + 4}
                  y={Math.min(chartData.height - chartData.padY, Math.max(chartData.padY + 14, chartData.lastEpsY + 3))}
                  fill="#FBBF24"
                  fontSize="10"
                  fontFamily="JetBrains Mono"
                >
                  ε {(chartData.lastEps * 100).toFixed(0)}%
                </text>
              </svg>

              <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                <div className="p-2 rounded-lg bg-[#080D17] border border-slate-800">
                  <div className="text-[11px] text-slate-400">Media Ricompensa</div>
                  <div className="font-mono font-semibold tabular-nums text-emerald-300 mt-0.5">
                    {chartData.lastAvg >= 0 ? '+' : ''}
                    {chartData.lastAvg.toFixed(2)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#080D17] border border-slate-800">
                  <div className="text-[11px] text-slate-400">TD-Error Medio |δ|</div>
                  <div className="font-mono font-semibold tabular-nums text-sky-300 mt-0.5">
                    {chartData.recentTd.toFixed(3)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#080D17] border border-slate-800">
                  <div className="text-[11px] text-slate-400">Pavimento ε</div>
                  <div className="font-mono font-semibold tabular-nums text-amber-300 mt-0.5">
                    {(chartData.lastEps * 100).toFixed(0)}% (min {(memory.hyperparams.epsilonMin * 100).toFixed(0)}%)
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                In Self-Play il bot affronta se stesso (gioco simmetrico), quindi i singoli episodi oscillano per tattiche ed esplorazione mentre la <span className="text-emerald-300">media mobile</span> mostra il vero andamento. ε si stabilizza al {(memory.hyperparams.epsilonMin * 100).toFixed(0)}% minimo per continuare a provare varianti nuove senza bloccarsi su una sola linea.
              </p>
            </div>
          )}
        </div>

        {/* Learned Feature Weights */}
        <div className="lg:col-span-5 bg-[#131C2E] border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-100">Pesi Appresi dalla Rete Value</h2>
            <span className="text-xs font-mono text-slate-400">w_V · φ(s)</span>
          </div>
          <p className="text-xs text-slate-400 mb-4">
            Partono a 0.000 e convergono con regolarizzazione L2 (range ±4.0): indicano quanto peso dà il bot a ciascun concetto scacchistico.
          </p>
          <div className="space-y-2.5">
            {(() => {
              const maxAbs = Math.max(1.0, ...memory.valueWeights.map((w) => Math.abs(w)));
              return FEATURE_NAMES_IT.map((name, idx) => {
                const val = memory.valueWeights[idx] ?? 0;
                const pct = Math.min(100, (Math.abs(val) / maxAbs) * 100);
                return (
                  <div key={name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{name}</span>
                      <span
                        className={`font-mono tabular-nums ${
                          val > 0.01 ? 'text-emerald-400' : val < -0.01 ? 'text-rose-400' : 'text-slate-500'
                        }`}
                      >
                        {val >= 0 ? '+' : ''}
                        {val.toFixed(3)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          val >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.max(2, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>

      {/* Experience Replay Buffer Table */}
      <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Experience Replay Buffer (Ultime 60 Transizioni)</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ogni riga è una tupla <span className="font-mono text-slate-300">(s, a, r, s’, done)</span> da cui l’agente campiona mini-batch per l’aggiornamento di Bellman.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
            {(
              [
                { id: 'all', label: 'Tutte' },
                { id: 'human', label: 'Tue Mosse' },
                { id: 'bot', label: 'Bot' },
                { id: 'selfplay', label: 'Self-Play' },
                { id: 'dataset', label: 'Dataset PGN' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBufferFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  bufferFilter === tab.id
                    ? 'bg-slate-800 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredBuffer.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg">
            Nessuna transizione registrata per questo filtro. Gioca o esegui Self-Play per popolare il buffer.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-medium">
                  <th className="py-2 pr-3">Fonte</th>
                  <th className="py-2 pr-3">Mossa (a)</th>
                  <th className="py-2 pr-3">Stato (FEN parziale)</th>
                  <th className="py-2 pr-3 text-right">Ricompensa (r)</th>
                  <th className="py-2 pr-3 text-right">TD-Error (δ)</th>
                  <th className="py-2 text-right">Terminale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {filteredBuffer.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-900/50">
                    <td className="py-2 pr-3 font-sans text-slate-300">
                      {t.source === 'human'
                        ? 'Giocatore'
                        : t.source === 'bot'
                        ? 'Bot RL'
                        : t.source === 'dataset'
                        ? 'Dataset PGN'
                        : 'Self-Play'}
                    </td>
                    <td className="py-2 pr-3 font-semibold text-amber-300">{t.moveSan}</td>
                    <td className="py-2 pr-3 text-slate-400 max-w-[260px] truncate" title={t.stateKey}>
                      {t.stateKey}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right ${
                        t.reward >= 0.05 ? 'text-emerald-400' : t.reward <= -0.1 ? 'text-rose-400' : 'text-slate-300'
                      }`}
                    >
                      {t.reward >= 0 ? '+' : ''}
                      {t.reward.toFixed(3)}
                    </td>
                    <td className="py-2 pr-3 text-right text-sky-300">
                      {t.tdError >= 0 ? '+' : ''}
                      {t.tdError.toFixed(3)}
                    </td>
                    <td className="py-2 text-right text-slate-400">{t.done ? 'Sì' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Export Modal (Android APK & Browser compatible) */}
      {exportModalJson && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#131C2E] border border-slate-700 rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">Esporta Memoria RL (JSON)</h3>
                <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                  {memory.metrics.length} episodi · {qStatesCount} stati Q-Table · {memory.replayBuffer.length} transizioni
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportModalJson(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                aria-label="Chiudi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleShareExportJson()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Condividi / Salva su Android</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveOnDevice()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Salva File .json</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyExportJson()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
              >
                {exportCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{exportCopied ? 'Copiato!' : 'Copia JSON'}</span>
              </button>
            </div>

            {exportStatusMsg && (
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                {exportStatusMsg}
              </div>
            )}

            <textarea
              ref={exportTextareaRef}
              readOnly
              value={exportModalJson}
              rows={8}
              className="w-full rounded-lg bg-[#080D17] border border-slate-800 p-3 text-[11px] font-mono text-slate-300 focus:outline-none focus:border-amber-500/60"
            />
          </div>
        </div>
      )}

      {/* Import Modal (File Picker + Paste JSON for Android APK) */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#131C2E] border border-slate-700 rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">Importa Memoria RL</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Carica un file .json salvato oppure incolla il testo JSON copiato in precedenza.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                aria-label="Chiudi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Scegli File .json</span>
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Oppure incolla qui il JSON esportato:
              </label>
              <textarea
                value={importPasteText}
                onChange={(e) => setImportPasteText(e.target.value)}
                placeholder='{"version": 2, "qTable": {...}, "valueWeights": [...]}'
                rows={6}
                className="w-full rounded-lg bg-[#080D17] border border-slate-800 p-3 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-amber-500/60"
              />
            </div>

            {importError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/40 rounded-lg px-3 py-2">
                {importError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg text-slate-300 hover:bg-slate-800"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={!importPasteText.trim()}
                onClick={() => applyParsedMemory(importPasteText)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors"
              >
                Ripristina da JSON
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paste Custom PGN Dataset Modal */}
      {showPgnModal && onTrainCustomPgn && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#131C2E] border border-slate-700 rounded-xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">Incolla Partite PGN</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Incolla una o più partite in formato PGN (es. esportate da Lichess o Chess.com, fino a 60 partite per volta).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPgnModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                aria-label="Chiudi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              value={pgnPasteText}
              onChange={(e) => setPgnPasteText(e.target.value)}
              placeholder={'[Event "Partita 1000 ELO"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ...'}
              rows={8}
              className="w-full rounded-lg bg-[#080D17] border border-slate-800 p-3 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-sky-500/60"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPgnModal(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg text-slate-300 hover:bg-slate-800"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={!pgnPasteText.trim()}
                onClick={() => {
                  const text = pgnPasteText;
                  setShowPgnModal(false);
                  setPgnPasteText('');
                  onTrainCustomPgn(text, 60);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors"
              >
                Addestra su PGN
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
