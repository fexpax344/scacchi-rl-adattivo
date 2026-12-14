import React, { useState } from 'react';
import { Gauge } from 'lucide-react';
import {
  PlayerProfile,
  adaptiveSearchDepth,
  botLevelFromTemperature,
  targetBotLoss,
} from '../rl/adaptiveLevel';
import { accuracyFromLoss } from '../rl/winProbability';

interface AdaptiveLevelPanelProps {
  profile: PlayerProfile;
  gameRated: boolean;
  gameInProgress: boolean;
  onToggle: () => void;
  onResetProfile: () => void;
}

export const AdaptiveLevelPanel: React.FC<AdaptiveLevelPanelProps> = ({
  profile,
  gameRated,
  gameInProgress,
  onToggle,
  onResetProfile,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const level = botLevelFromTemperature(profile.temperature);
  const humanAccuracy = profile.humanMovesGraded > 0 ? accuracyFromLoss(profile.humanAvgLoss) : null;
  const botAccuracy = profile.botMovesGraded > 0 ? accuracyFromLoss(profile.botAvgLoss) : null;
  const targetAccuracy = accuracyFromLoss(targetBotLoss(profile));
  const botWins = profile.recentBotScores.filter((s) => s === 1).length;
  const draws = profile.recentBotScores.filter((s) => s === 0.5).length;
  const humanWins = profile.recentBotScores.filter((s) => s === 0).length;

  return (
    <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <Gauge className="w-4 h-4 text-emerald-400" />
          <h2 className="text-base font-semibold text-slate-100">Livello Adattivo</h2>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={profile.enabled}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            profile.enabled
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:text-white'
          }`}
        >
          {profile.enabled ? 'Attivo' : 'Spento'}
        </button>
      </div>

      {!profile.enabled ? (
        <p className="text-xs text-slate-300 mt-3 leading-relaxed">
          Spento: il bot gioca sempre al massimo delle sue possibilità, con un po’ di esplorazione ε.
          Attivalo per farlo giocare alla tua altezza: misura la tua precisione e sbaglia apposta quanto te.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
              <div className="text-slate-400">La tua precisione</div>
              <div className="font-mono text-sm font-semibold text-amber-300 mt-0.5 tabular-nums">
                {humanAccuracy === null ? '—' : `${humanAccuracy.toFixed(0)}%`}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {profile.humanMovesGraded} mosse · errori gravi {Math.round(profile.humanBlunderRate * 100)}%
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
              <div className="text-slate-400">Precisione del bot</div>
              <div className="font-mono text-sm font-semibold text-sky-300 mt-0.5 tabular-nums">
                {botAccuracy === null ? '—' : `${botAccuracy.toFixed(0)}%`}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                obiettivo {targetAccuracy.toFixed(0)}%
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
              <div className="text-slate-400">Livello del bot</div>
              <div className="font-mono text-sm font-semibold text-emerald-300 mt-0.5 tabular-nums">
                {level}/10
              </div>
              <div className="h-1.5 mt-1.5 rounded-full bg-slate-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${level * 10}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                T = {profile.temperature.toFixed(1)} · ricerca {adaptiveSearchDepth(profile)} mosse
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
              <div className="text-slate-400">Ultime partite</div>
              <div className="font-mono text-sm font-semibold text-slate-100 mt-0.5 tabular-nums">
                {profile.recentBotScores.length === 0 ? '—' : `Tu ${humanWins} · ${draws} · Bot ${botWins}`}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {profile.ratedGames} partite valutate
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Dopo ogni tua mossa il motore misura quanta probabilità di vittoria hai perso rispetto alla mossa
            migliore. Il bot sceglie con una temperatura <span className="font-mono">T</span>: più è alta, più
            spesso sbaglia. <span className="font-mono">T</span> si corregge a ogni mossa per avvicinare la sua
            precisione alla tua, e dopo ogni partita il risultato sposta l’obiettivo verso metà vittorie a testa.
          </p>

          {gameInProgress && (
            <p
              className={`text-[11px] px-2.5 py-2 rounded-lg border ${
                gameRated
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-slate-900/70 border-slate-800 text-slate-400'
              }`}
            >
              {gameRated
                ? 'Questa partita conta per l’adattamento. Se la interrompi dopo 10 semimosse conta lo stesso, giudicata dalla posizione.'
                : 'Questa partita non conta per l’adattamento (hai usato Annulla o hai attivato il livello a partita iniziata).'}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500">
              Contro di te il bot ignora ε e la profondità impostate sotto: valgono per il self-play.
            </p>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg text-slate-300 hover:text-white border border-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                Azzera profilo
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetProfile();
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-semibold rounded bg-rose-600 text-white hover:bg-rose-500 whitespace-nowrap"
                >
                  Conferma
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1.5 text-[11px] rounded bg-slate-800 text-slate-300 hover:text-white whitespace-nowrap"
                >
                  Annulla
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
