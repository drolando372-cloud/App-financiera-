import React, { useRef, useState } from 'react';
import { Download, Upload, ShieldAlert, GitBranch, Terminal, RotateCcw } from 'lucide-react';
import { BackupEnvelope, FinanceState, ThemeId } from '../types/finance';
import {
  createBackupJson,
  isRunningInAndroidBridge,
  parseAndVerifyBackup,
} from '../engine/storage';

interface BackupTermuxViewProps {
  state: FinanceState;
  onChangeTheme: (theme: ThemeId) => void;
  onRestoreState: (newState: FinanceState) => void;
  onResetZero: () => void;
  onLoadDemo: () => void;
}

const THEMES: Array<{ id: ThemeId; label: string; desc: string }> = [
  { id: 'verde', label: 'Esmeralda Oscuro', desc: 'Moderno y descansado' },
  { id: 'azul', label: 'Azul Noche', desc: 'Tonos fríos de neobank' },
  { id: 'rojo', label: 'Claro Día', desc: 'Ideal bajo luz del sol' },
  { id: 'monocromo', label: 'Grafito Sobrio', desc: 'Minimalista en blanco y negro' },
];

export const BackupTermuxView: React.FC<BackupTermuxViewProps> = ({
  state,
  onChangeTheme,
  onRestoreState,
  onResetZero,
  onLoadDemo,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pendingEnvelope, setPendingEnvelope] = useState<BackupEnvelope | null>(null);
  const [confirmZero, setConfirmZero] = useState(false);

  const inAndroid = isRunningInAndroidBridge();

  React.useEffect(() => {
    window.__onAndroidBackupLoaded = async (jsonContent: string) => {
      const res = await parseAndVerifyBackup(jsonContent);
      if (!res.ok) {
        setStatusMsg({ ok: false, text: res.error });
        setPendingEnvelope(null);
      } else {
        setPendingEnvelope(res.envelope);
        setStatusMsg({ ok: true, text: 'Copia verificada. Revisa el resumen y confirma abajo.' });
      }
    };
    window.__onAndroidBackupResult = (ok: boolean, message: string) => {
      setStatusMsg({ ok, text: message });
    };
    return () => {
      delete window.__onAndroidBackupLoaded;
      delete window.__onAndroidBackupResult;
    };
  }, []);

  const handleExport = async () => {
    try {
      const jsonStr = await createBackupJson(state);
      const filename = `ControlFinanciero_Copia_${new Date().toISOString().slice(0, 10)}.json`;

      if (inAndroid && window.AndroidBridge?.exportBackup) {
        window.AndroidBridge.exportBackup(filename, jsonStr);
        return;
      }

      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg({ ok: true, text: `Copia de seguridad guardada (${filename}).` });
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: `No se pudo exportar: ${err instanceof Error ? err.message : 'Error'}`,
      });
    }
  };

  const handleImportClick = () => {
    setStatusMsg(null);
    if (inAndroid && window.AndroidBridge?.requestImportBackup) {
      window.AndroidBridge.requestImportBackup();
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = await parseAndVerifyBackup(text);
      if (!res.ok) {
        setStatusMsg({ ok: false, text: res.error });
        setPendingEnvelope(null);
        return;
      }
      setPendingEnvelope(res.envelope);
      setStatusMsg({
        ok: true,
        text: 'Archivo verificado correctamente. Presiona "Restaurar ahora" para aplicarlo.',
      });
    } catch {
      setStatusMsg({ ok: false, text: 'No se pudo leer el archivo seleccionado.' });
    }
  };

  const confirmRestore = () => {
    if (!pendingEnvelope) return;
    onRestoreState(pendingEnvelope.payload);
    setPendingEnvelope(null);
    setStatusMsg({ ok: true, text: 'Tus datos fueron restaurados correctamente.' });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Respaldos, Estilo Visual y APK en GitHub</h2>
        <p className="text-xs text-[var(--cf-text-muted)]">
          Guarda copias de tus finanzas, cambia el tema visual y compila tu APK automáticamente en GitHub
        </p>
      </div>

      {/* Backup & Restore */}
      <section className="cf-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Copia de seguridad de tus datos</h3>
            <p className="text-xs text-[var(--cf-text-muted)]">
              Tus datos quedan guardados en este dispositivo. Antes de instalar una actualización de la APK, guarda una
              copia por si Android pide reinstalar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="cf-btn-primary min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              Guardar copia
            </button>
            <button
              type="button"
              onClick={handleImportClick}
              className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
            >
              <Upload className="w-4 h-4" />
              Cargar copia
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>

        {statusMsg && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border ${
              statusMsg.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {pendingEnvelope && (
          <div className="cf-surface-elevated rounded-xl p-4 space-y-3">
            <p className="text-xs font-semibold text-amber-300">
              Copia lista del {new Date(pendingEnvelope.exportedAt).toLocaleString('es-CO')}
            </p>
            <p className="text-xs text-[var(--cf-text-muted)] font-mono-num">
              Productos: {pendingEnvelope.payload.products.length} · Movimientos: {pendingEnvelope.payload.movements.length} ·
              Deudas: {pendingEnvelope.payload.debts.length}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={confirmRestore}
                className="cf-btn-primary min-h-[40px] px-4 rounded-xl text-xs font-semibold"
              >
                Restaurar ahora
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingEnvelope(null);
                  setStatusMsg({ ok: true, text: 'Cancelado. Tus datos actuales no cambiaron.' });
                }}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Theme Selector */}
      <section className="cf-surface rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-semibold">Estilo visual de la aplicación</h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTheme(t.id)}
              className={`p-3.5 rounded-xl border text-left transition-colors ${
                state.theme === t.id
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent-soft)]'
                  : 'border-[var(--cf-border)] hover:bg-white/[0.02]'
              }`}
            >
              <p className="text-sm font-semibold">{t.label}</p>
              <p className="text-xs text-[var(--cf-text-muted)] mt-0.5">{t.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* GitHub Actions APK Guide */}
      <section className="cf-surface rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-[var(--cf-accent)]" />
          <h3 className="text-sm font-semibold">Compilar APK automático en GitHub</h3>
        </div>
        <p className="text-xs text-[var(--cf-text-muted)] leading-relaxed">
          Ya quedó configurado el flujo automático en <code className="font-mono-num">.github/workflows/build-apk.yml</code>.
          Solo conecta y sube este proyecto a tu repositorio de GitHub:
        </p>
        <ol className="list-decimal list-inside text-xs text-[var(--cf-text-muted)] space-y-1.5">
          <li>Usa el botón de GitHub en el chat para subir el proyecto a tu cuenta.</li>
          <li>Abre la pestaña <strong>Actions</strong> en tu repositorio de GitHub y entra al flujo <strong>Compilar APK Android</strong>.</li>
          <li>En ~2 minutos podrás descargar el archivo <strong>PesoClaro-APK</strong> directamente en tu Android e instalarlo.</li>
        </ol>
        <div className="pt-2 border-t border-[var(--cf-border)] flex items-center gap-2 text-[11px] text-[var(--cf-text-muted)]">
          <Terminal className="w-3.5 h-3.5 shrink-0" />
          <span>También conservamos el script <code className="font-mono-num">android-termux/build.sh</code> por si algún día quieres compilarlo sin internet en Termux.</span>
        </div>
      </section>

      {/* Reset / Demo */}
      <section className="cf-surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold">Empezar desde cero</h3>
            <p className="text-xs text-[var(--cf-text-muted)]">
              Borra los datos de prueba y deja tus cuentas listas en $0 para anotar tus saldos reales.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onLoadDemo}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--cf-border-strong)] text-xs font-medium hover:bg-white/5 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Cargar ejemplo
          </button>
          {!confirmZero ? (
            <button
              type="button"
              onClick={() => setConfirmZero(true)}
              className="min-h-[42px] px-4 rounded-xl border border-rose-500/40 text-rose-300 text-xs font-medium hover:bg-rose-500/10"
            >
              Poner todo en $0
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetZero();
                  setConfirmZero(false);
                  setStatusMsg({ ok: true, text: 'Listo: tus cuentas quedaron en $0 para empezar.' });
                }}
                className="min-h-[42px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
              >
                Sí, reiniciar en $0
              </button>
              <button
                type="button"
                onClick={() => setConfirmZero(false)}
                className="min-h-[42px] px-3 rounded-xl border border-[var(--cf-border-strong)] text-xs"
              >
                No
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
