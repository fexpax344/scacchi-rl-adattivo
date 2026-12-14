import React, { useState } from 'react';
import JSZip from 'jszip';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Smartphone,
  Terminal,
  WifiOff,
} from 'lucide-react';
import { WINDOWS_PROJECT_FILES } from '../data/windowsProjectGuide';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

const CAPACITOR_CONFIG = `{
  "appId": "com.scacchirl.offline",
  "appName": "Scacchi RL Lab",
  "webDir": "dist",
  "bundledWebRuntime": false,
  "android": {
    "allowMixedContent": false,
    "backgroundColor": "#0B111E"
  }
}`;

const GITHUB_WORKFLOW_YML = `name: Build Android APK
on:
  push:
    branches: [ main, master ]
  workflow_dispatch:
permissions:
  contents: write
jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - run: |
          npm install --legacy-peer-deps
          npm install --legacy-peer-deps @capacitor/core@6.2.0 @capacitor/cli@6.2.0 @capacitor/android@6.2.0
          npm run build
          if [ ! -d "android" ]; then npx cap add android; fi
          npx cap sync android
      - working-directory: android
        run: |
          chmod +x gradlew
          ./gradlew assembleDebug
      - env:
          GH_TOKEN: \${{ github.token }}
        run: |
          cp android/app/build/outputs/apk/debug/app-debug.apk ScacchiRL-offline.apk
          gh release create "apk-v1.0.\${{ github.run_number }}.\${{ github.run_attempt }}" ScacchiRL-offline.apk --title "Scacchi RL APK #\${{ github.run_number }}"`;

const CAPACITOR_COMMANDS = `# OPZIONE A (Senza PC/Android Studio):
# Il progetto include già .github/workflows/build-apk.yml e capacitor.config.json!
# Ti basta caricare il progetto su GitHub (es. con "Export to GitHub" o git push):
# GitHub Actions compilerà l'APK nel cloud e lo pubblicherà nella scheda "Releases"
# pronto da scaricare direttamente dal browser del telefono.

# OPZIONE B (Compilazione locale sul tuo PC):
npm install --legacy-peer-deps
npm install --legacy-peer-deps @capacitor/core@6.2.0 @capacitor/cli@6.2.0 @capacitor/android@6.2.0
npm run build
npx cap add android
npx cap sync android
npx cap open android`;

export const ExportProjectView: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState(WINDOWS_PROJECT_FILES[0].fileName);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isZippingCap, setIsZippingCap] = useState(false);
  const [isZippingWin, setIsZippingWin] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const activeFile =
    WINDOWS_PROJECT_FILES.find((f) => f.fileName === selectedFile) ?? WINDOWS_PROJECT_FILES[0];

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleDownloadCapacitorKit = async () => {
    setIsZippingCap(true);
    try {
      const zip = new JSZip();
      zip.file('capacitor.config.json', CAPACITOR_CONFIG);
      zip.file('.github/workflows/build-apk.yml', GITHUB_WORKFLOW_YML);
      zip.file(
        'ISTRUZIONI_APK_ANDROID.txt',
        `SCACCHI RL LAB - GENERAZIONE APK ANDROID 100% OFFLINE\n\n` +
          `1. Carica questo repository su GitHub (inclusa la cartella .github/workflows/build-apk.yml).\n` +
          `2. Vai nella scheda "Actions" del tuo repo GitHub per vedere la compilazione automatica.\n` +
          `3. Al termine (~3 minuti), apri "Releases" dal telefono e scarica ScacchiRL-offline.apk!\n\n` +
          `${CAPACITOR_COMMANDS}\n`
      );
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'capacitor-android-apk-kit.zip';
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsZippingCap(false);
    }
  };

  const handleDownloadWindowsZip = async () => {
    setIsZippingWin(true);
    try {
      const zip = new JSZip();
      const folder = zip.folder('scacchi-rl-windows');
      if (folder) {
        for (const f of WINDOWS_PROJECT_FILES) {
          folder.file(f.fileName, f.content);
        }
        folder.file(
          'README.txt',
          `SCACCHI RL - PROGETTO NATIVO WINDOWS (Python + PyTorch + PySide6)\n\nAvvio rapido in PowerShell:\n1. python -m venv .venv\n2. .\\.venv\\Scripts\\Activate.ps1\n3. pip install -r requirements.txt\n4. python main_window.py\n\nI pesi e il Replay Buffer verranno salvati automaticamente nella cartella memory/.\n`
        );
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'scacchi-rl-windows.zip';
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsZippingWin(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Instant Offline PWA */}
      <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-300">
              <WifiOff className="w-3.5 h-3.5" />
              <span>
                PWA 100% Offline · Stato rete: {isOnline ? 'Connesso (Service Worker attivo)' : 'Offline (Motore locale attivo)'}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-100 mt-1.5">
              Installa Subito su Android Offline o Compila l’APK
            </h1>
            <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
              Il motore scacchistico, la Q-Table, la rete Policy/Value, il Replay Buffer e il Self-Play girano interamente in locale sul tuo dispositivo senza richiedere connessione internet.
            </p>
          </div>

          {isInstalled ? (
            <div className="px-4 py-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs font-semibold text-emerald-300 whitespace-nowrap shrink-0">
              App installata in modalità Standalone
            </div>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Installa PWA Offline</span>
            </button>
          ) : (
            <div className="px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300">
              {isIOS
                ? 'Su Safari iOS: Condividi → Aggiungi a schermata Home'
                : 'Su Android Chrome: Menu (⋮) → Installa app / Aggiungi a schermata Home'}
            </div>
          )}
        </div>
      </div>

      {/* Section 2: Capacitor Android APK Build Guide */}
      <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-amber-300">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Android Nativo (.apk) · ~6 MB</span>
            </div>
            <h2 className="text-xl font-bold text-slate-100 mt-1">
              Genera il File .apk Offline con Capacitor
            </h2>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Impacchetta questa app web in un vero progetto Android Studio per produrre un file <span className="font-mono text-amber-300">.apk</span> installabile su qualsiasi smartphone senza internet.
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadCapacitorKit}
            disabled={isZippingCap}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>{isZippingCap ? 'Preparazione...' : 'Scarica Kit Capacitor (.zip)'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-[#080D17] border border-slate-800 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900/90 border-b border-slate-800">
              <div className="flex items-center gap-2 text-xs font-mono text-emerald-300">
                <Terminal className="w-3.5 h-3.5" />
                <span>Comandi Terminale per generare l’APK</span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('cap-cmd', CAPACITOR_COMMANDS)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                {copiedKey === 'cap-cmd' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'cap-cmd' ? 'Copiato' : 'Copia'}</span>
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
              <code>{CAPACITOR_COMMANDS}</code>
            </pre>
          </div>

          <div className="lg:col-span-5 bg-[#080D17] border border-slate-800 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900/90 border-b border-slate-800">
              <span className="text-xs font-mono text-amber-300">capacitor.config.json</span>
              <button
                type="button"
                onClick={() => handleCopy('cap-cfg', CAPACITOR_CONFIG)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                {copiedKey === 'cap-cfg' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'cap-cfg' ? 'Copiato' : 'Copia'}</span>
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
              <code>{CAPACITOR_CONFIG}</code>
            </pre>
          </div>
        </div>
      </div>

      {/* Section 3: Native Windows Python + PyTorch + PySide6 Project */}
      <div className="bg-[#131C2E] border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h2 className="text-xl font-bold text-slate-100">
              Codice Nativo Desktop Windows (Python + PyTorch + PySide6)
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Tutti i moduli della guida Windows per eseguire ed estendere la rete neurale anche sul tuo PC.
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadWindowsZip}
            disabled={isZippingWin}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 border border-slate-700 hover:bg-slate-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>{isZippingWin ? 'Preparazione...' : 'Scarica Progetto Windows (.zip)'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 space-y-1.5">
            {WINDOWS_PROJECT_FILES.map((file) => {
              const active = file.fileName === activeFile.fileName;
              return (
                <button
                  key={file.fileName}
                  type="button"
                  onClick={() => setSelectedFile(file.fileName)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    active
                      ? 'bg-sky-500/12 border-sky-500/40 text-slate-100'
                      : 'bg-slate-900/40 border-slate-800/70 text-slate-300 hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono text-xs font-semibold">
                    <FileCode2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{file.fileName}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">{file.role}</p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 bg-[#080D17] border border-slate-800 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-slate-900/80 border-b border-slate-800">
              <div>
                <div className="text-xs font-mono font-semibold text-slate-100">
                  {activeFile.fileName}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">{activeFile.role}</div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(activeFile.fileName, activeFile.content)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === activeFile.fileName ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === activeFile.fileName ? 'Copiato' : 'Copia file'}</span>
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto max-h-[460px] leading-relaxed">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
