import React, { useMemo, useState } from 'react';
import { Check, Copy, Layers } from 'lucide-react';
import { WINDOWS_GUIDE_STEPS } from '../data/windowsProjectGuide';
import { TENSOR_CHANNEL_LABELS, encodeBoardTensor12x8x8 } from '../rl/chessRlEngine';

interface WindowsGuideViewProps {
  currentFen: string;
  activeStepIndex: number;
  onChangeStep: (index: number) => void;
}

const ARCH_NODES = [
  {
    id: 'ui',
    title: 'ChessMainWindow (PySide6)',
    role: 'Main Thread GUI',
    desc: 'Disegna la griglia 8×8 su Windows, cattura i clic dell’utente e aggiorna etichette e barra di stato. Non esegue mai calcoli PyTorch bloccanti.',
    targetStep: 0,
  },
  {
    id: 'worker',
    title: 'BotMoveWorker / SelfPlayWorker',
    role: 'QThread Asincrono',
    desc: 'Riceve il FEN, invoca l’agente RL in background ed emette segnali Qt (move_ready, progress) verso la finestra principale.',
    targetStep: 4,
  },
  {
    id: 'env',
    title: 'chess_env.py (python-chess)',
    role: 'Regole & Tensori 12×8×8',
    desc: 'Valida mosse legali, arrocco, en passant e converte la scacchiera in tensori PyTorch (12, 8, 8) calcolando la ricompensa.',
    targetStep: 1,
  },
  {
    id: 'agent',
    title: 'ChessRLNet + Q-Table (PyTorch)',
    role: 'Modello Policy/Value',
    desc: 'Combina memoria esatta delle posizioni note (qtable.json) con la rete neurale convoluzionale V(s) per valutare le mosse legali.',
    targetStep: 2,
  },
  {
    id: 'replay',
    title: 'PrioritizedReplayBuffer',
    role: 'Memoria su Disco (.pkl / .pt)',
    desc: 'Salva le esperienze (s, a, r, s’, done) assegnando priorità 2.5× alle tue mosse vincenti e le ricampiona nei mini-batch.',
    targetStep: 3,
  },
];

export const WindowsGuideView: React.FC<WindowsGuideViewProps> = ({
  currentFen,
  activeStepIndex,
  onChangeStep,
}) => {
  const step = WINDOWS_GUIDE_STEPS[activeStepIndex] ?? WINDOWS_GUIDE_STEPS[0];
  const [selectedChannel, setSelectedChannel] = useState(0);
  const [selectedArchNode, setSelectedArchNode] = useState(ARCH_NODES[0].id);
  const [copied, setCopied] = useState(false);

  const tensor12x8x8 = useMemo(() => encodeBoardTensor12x8x8(currentFen), [currentFen]);
  const activePlane = tensor12x8x8[selectedChannel] ?? tensor12x8x8[0];
  const activeChannelMeta = TENSOR_CHANNEL_LABELS[selectedChannel] ?? TENSOR_CHANNEL_LABELS[0];
  const activeArch = ARCH_NODES.find((n) => n.id === selectedArchNode) ?? ARCH_NODES[0];

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(step.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Curriculum Stepper */}
      <aside className="lg:col-span-4 bg-[#131C2E] border border-slate-800 rounded-xl p-4 space-y-2">
        <div className="pb-3 border-b border-slate-800">
          <h1 className="text-lg font-bold text-slate-100">Guida Architettura Windows</h1>
          <p className="text-xs text-slate-400 mt-1">
            6 tappe progressive per costruire e capire l’app desktop in Python, PyTorch e PySide6.
          </p>
        </div>

        <nav className="space-y-1.5 pt-1" aria-label="Tappe guida Windows">
          {WINDOWS_GUIDE_STEPS.map((item, idx) => {
            const isActive = idx === activeStepIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeStep(idx)}
                className={`w-full text-left p-3 rounded-lg border transition-colors ${
                  isActive
                    ? 'bg-amber-500/12 border-amber-500/50 text-slate-100'
                    : 'bg-slate-900/40 border-slate-800/70 text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className={isActive ? 'text-amber-300 font-semibold' : 'text-slate-500'}>
                    Tappa {item.number}
                  </span>
                  <span className="text-slate-500 truncate max-w-[160px]">{item.fileName}</span>
                </div>
                <div className="text-sm font-semibold mt-1">{item.title}</div>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Deep Explanation + Interactive Widgets + Annotated Code */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <div className="text-xs font-mono text-amber-300">
                Tappa {step.number} · {step.fileName}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-100 mt-1">{step.title}</h2>
              <p className="text-sm text-slate-300 mt-1">{step.subtitle}</p>
            </div>
          </div>

          {/* Goal & Theory Points */}
          <div className="mt-4 space-y-3">
            <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-800 text-xs text-slate-200 leading-relaxed">
              <span className="font-semibold text-amber-300">Obiettivo: </span>
              {step.goal}
            </div>

            <ul className="space-y-2 text-sm text-slate-300 leading-relaxed">
              {step.theoryPoints.map((pt, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs text-sky-400 mt-1 shrink-0">0{i + 1}.</span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Interactive Architecture Widget (Step 1) */}
          {step.showArchitectureWidget && (
            <div className="mt-6 p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-100">
                  Mappa Interattiva dei Moduli Windows (clicca un blocco)
                </h3>
                <span className="text-xs font-mono text-slate-400">PySide6 + PyTorch</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {ARCH_NODES.map((node) => {
                  const active = node.id === selectedArchNode;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setSelectedArchNode(node.id)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-sky-500/15 border-sky-400 text-slate-100'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="text-[11px] font-mono text-sky-300">{node.role}</div>
                      <div className="text-xs font-semibold mt-1">{node.title}</div>
                    </button>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-lg bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-100">{activeArch.title}</div>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{activeArch.desc}</p>
                </div>
                {activeArch.targetStep !== activeStepIndex && (
                  <button
                    type="button"
                    onClick={() => onChangeStep(activeArch.targetStep)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 text-amber-300 hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    Vai al codice
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Interactive 12x8x8 Tensor Visualizer (Step 2) */}
          {step.showTensorWidget && (
            <div className="mt-6 p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Visualizzatore Live Tensore PyTorch (12 × 8 × 8)
                  </h3>
                </div>
                <span className="text-xs font-mono text-slate-400">
                  Sincronizzato con la tua scacchiera attuale
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {TENSOR_CHANNEL_LABELS.map((ch) => (
                  <button
                    key={ch.channel}
                    type="button"
                    onClick={() => setSelectedChannel(ch.channel)}
                    className={`px-2.5 py-1.5 text-xs font-mono rounded-md border transition-colors whitespace-nowrap ${
                      selectedChannel === ch.channel
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    [{ch.channel}] {ch.code} · {ch.name}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-3">
                  <div className="text-xs font-mono text-sky-300 mb-2">
                    tensor[{activeChannelMeta.channel}, :, :] — {activeChannelMeta.name}
                  </div>
                  <div className="grid grid-cols-8 gap-1 max-w-[260px]">
                    {activePlane.map((row, rIdx) =>
                      row.map((val, cIdx) => (
                        <div
                          key={`${rIdx}-${cIdx}`}
                          className={`aspect-square flex items-center justify-center rounded text-xs font-mono tabular-nums ${
                            val === 1
                              ? 'bg-amber-500 text-slate-950 font-bold'
                              : 'bg-slate-900 text-slate-600'
                          }`}
                        >
                          {val}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
                  <p>
                    Stai osservando il canale <span className="font-mono text-amber-300">{activeChannelMeta.channel}</span> ({activeChannelMeta.name}) generato in tempo reale dalla posizione FEN della tua Arena.
                  </p>
                  <p>
                    Ogni cella <span className="font-mono text-amber-300">1</span> indica la presenza di quel pezzo; tutte le altre sono <span className="font-mono text-slate-400">0</span>. Impilando tutti e 12 i piani ottieni il tensore <span className="font-mono text-sky-300">shape=(12, 8, 8)</span> pronto per <span className="font-mono">nn.Conv2d(12, 32, 3)</span> in PyTorch.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Annotations */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-3">
            {step.annotations.map((ann) => (
              <div key={ann.title} className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-amber-300">{ann.title}</h4>
                  <span className="text-[11px] font-mono text-slate-500">{ann.lines}</span>
                </div>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{ann.explanation}</p>
              </div>
            ))}
          </div>

          {/* Code Block */}
          <div className="mt-5 rounded-xl overflow-hidden border border-slate-800 bg-[#080D17]">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900/90 border-b border-slate-800">
              <span className="text-xs font-mono text-slate-300">{step.fileName}</span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiato' : 'Copia codice'}</span>
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed max-h-[420px]">
              <code>{step.code}</code>
            </pre>
          </div>
        </div>

        {/* Next / Previous Navigation */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={activeStepIndex === 0}
            onClick={() => onChangeStep(Math.max(0, activeStepIndex - 1))}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 transition-colors"
          >
            ← Tappa Precedente
          </button>
          <button
            type="button"
            disabled={activeStepIndex === WINDOWS_GUIDE_STEPS.length - 1}
            onClick={() => onChangeStep(Math.min(WINDOWS_GUIDE_STEPS.length - 1, activeStepIndex + 1))}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-40 transition-colors"
          >
            Prossima Tappa →
          </button>
        </div>
      </div>
    </div>
  );
};
