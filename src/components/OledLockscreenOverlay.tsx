import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  Clock,
  Lock,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Unlock,
} from 'lucide-react';
import { ExerciseUnit } from '../types/workout';
import { formatClock } from '../utils/format';

interface OledLockscreenOverlayProps {
  workoutName: string;
  phase: 'work' | 'rest';
  restKind: 'between_sets' | 'between_exercises';
  elapsedSec: number;
  completedSetsCount: number;
  totalSetsCount: number;
  wakeLockActive: boolean;

  // Current work state
  exerciseTitle: string;
  setIndex: number;
  setsCount: number;
  targetValue: number;
  weightKg?: number;
  unit: ExerciseUnit;
  actualValue: number;
  onChangeActualValue: (next: number) => void;
  onValidateSet: () => void;

  // Hold state (when unit === 'seconds')
  holdRunning: boolean;
  holdRemainingSec: number;
  onToggleHold: () => void;
  onResetHold: () => void;

  // Rest state
  restRemainingSec: number;
  restTotalSec: number;
  nextPreview: {
    name: string;
    setNumber: number;
    totalSets: number;
    target: number;
    unit: ExerciseUnit;
  };
  onAdjustRest: (deltaSec: number) => void;
  onSkipRest: () => void;

  onCloseOled: () => void;
}

function formatLiveTime(d: Date): string {
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatLiveDate(d: Date): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(d);
}

export function OledLockscreenOverlay({
  workoutName,
  phase,
  restKind,
  elapsedSec,
  completedSetsCount,
  totalSetsCount,
  wakeLockActive,
  exerciseTitle,
  setIndex,
  setsCount,
  targetValue,
  weightKg,
  unit,
  actualValue,
  onChangeActualValue,
  onValidateSet,
  holdRunning,
  holdRemainingSec,
  onToggleHold,
  onResetHold,
  restRemainingSec,
  restTotalSec,
  nextPreview,
  onAdjustRest,
  onSkipRest,
  onCloseOled,
}: OledLockscreenOverlayProps) {
  const [now, setNow] = useState(() => new Date());
  const [pocketLocked, setPocketLocked] = useState(false);
  const [unlockProgress, setUnlockProgress] = useState(0);
  const unlockIntervalRef = useRef<number | null>(null);
  const unlockStartRef = useRef<number>(0);

  // Live lockscreen clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Lock background body scroll while OLED overlay is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const stopUnlockHold = () => {
    if (unlockIntervalRef.current !== null) {
      window.clearInterval(unlockIntervalRef.current);
      unlockIntervalRef.current = null;
    }
    setUnlockProgress(0);
  };

  useEffect(() => {
    return () => stopUnlockHold();
  }, []);

  const startUnlockHold = () => {
    stopUnlockHold();
    unlockStartRef.current = Date.now();
    const holdDurationMs = 750;
    unlockIntervalRef.current = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - unlockStartRef.current) / holdDurationMs) * 100));
      setUnlockProgress(pct);
      if (pct >= 100) {
        stopUnlockHold();
        setPocketLocked(false);
      }
    }, 25);
  };

  const restPct =
    restTotalSec > 0 ? Math.max(0, Math.min(100, Math.round((restRemainingSec / restTotalSec) * 100))) : 0;
  const deltaVsTarget = actualValue - targetValue;
  const isExerciseRest = restKind === 'between_exercises';

  const content = (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-black px-5 pb-safe pt-safe text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Mode écran séance OLED"
    >
      {/* Top Controls Bar */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          disabled={pocketLocked}
          onClick={onCloseOled}
          className={`inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-bold text-slate-300 transition active:scale-95 ${
            pocketLocked ? 'pointer-events-none opacity-25' : 'hover:bg-white/12 hover:text-white'
          }`}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Vue normale
        </button>

        <button
          type="button"
          onClick={() => {
            if (!pocketLocked) setPocketLocked(true);
          }}
          disabled={pocketLocked}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
            pocketLocked
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              : 'border-white/15 bg-white/[0.06] text-slate-300 hover:bg-white/12 hover:text-white'
          }`}
        >
          {pocketLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          {pocketLocked ? 'Verrouillé' : 'Verrou poche'}
        </button>
      </div>

      {/* Lockscreen Clock & Session Pill */}
      <div className="mt-2 text-center">
        <div className="text-xs font-semibold capitalize tracking-wide text-slate-500">
          {formatLiveDate(now)}
        </div>
        <div className="font-display text-5xl font-bold tracking-tight tabular-nums text-white/95 sm:text-6xl">
          {formatLiveTime(now)}
        </div>
        <div className="mt-2 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1 text-[11px] font-semibold text-slate-400">
          <span
            className={`h-2 w-2 rounded-full ${
              wakeLockActive ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-600'
            }`}
            title={wakeLockActive ? 'Écran maintenu allumé' : 'Veille gérée par le système'}
          />
          <span className="max-w-[140px] truncate text-slate-300">{workoutName}</span>
          <span>·</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="h-3 w-3 text-cyan-400" />
            {formatClock(elapsedSec)}
          </span>
          <span>·</span>
          <span className="tabular-nums text-emerald-400">
            {completedSetsCount}/{totalSetsCount}
          </span>
        </div>
      </div>

      {/* Main Live Focus Card (OLED Black Minimalist) */}
      <div className="my-auto flex flex-col items-center justify-center py-4 text-center">
        {phase === 'rest' ? (
          <div className="w-full max-w-md space-y-5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-widest ${
                isExerciseRest
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {isExerciseRest ? 'Repos entre exercices' : 'Temps de repos'}
            </span>

            <div
              className={`font-display text-8xl font-bold tracking-tight tabular-nums sm:text-9xl ${
                restRemainingSec <= 5
                  ? 'text-amber-400'
                  : isExerciseRest
                    ? 'text-amber-300'
                    : 'text-cyan-300'
              }`}
            >
              {formatClock(restRemainingSec)}
            </div>

            {/* Slim OLED progress bar */}
            <div className="mx-auto h-2 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  isExerciseRest ? 'bg-amber-400' : 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                }`}
                style={{ width: `${restPct}%` }}
              />
            </div>

            {/* Next Up */}
            <div className="mx-auto max-w-sm rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                À suivre
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <span className="truncate font-display text-base font-bold text-white">
                  {nextPreview.name}
                </span>
                <span className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold tabular-nums text-cyan-300">
                  S{nextPreview.setNumber}/{nextPreview.totalSets} · {nextPreview.target}
                  {nextPreview.unit === 'seconds' ? 's' : ' reps'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md space-y-5">
            {/* Exercise Title & Set Indicator */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="rounded-full bg-cyan-500/15 px-3 py-0.5 text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                  Série {setIndex + 1} / {setsCount}
                </span>
                {weightKg ? (
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-extrabold text-amber-300">
                    +{weightKg} kg
                  </span>
                ) : null}
              </div>

              <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {exerciseTitle}
              </h2>

              {/* Minimal Set Dots */}
              <div className="flex items-center justify-center gap-1.5 pt-1">
                {Array.from({ length: setsCount }, (_, idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 rounded-full transition-all ${
                      idx < setIndex
                        ? 'w-5 bg-emerald-400'
                        : idx === setIndex
                          ? 'w-8 bg-cyan-400'
                          : 'w-3 bg-white/15'
                    }`}
                  />
                ))}
              </div>
            </div>

            {unit === 'seconds' ? (
              <div className="space-y-4">
                <div className="font-display text-8xl font-bold tracking-tight tabular-nums text-emerald-300">
                  {formatClock(holdRemainingSec)}
                </div>
                <div className="text-xs font-semibold text-slate-400">
                  Objectif : {targetValue}s · Enregistré :{' '}
                  <strong className="text-white">{actualValue}s</strong>
                </div>

                {!pocketLocked && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onChangeActualValue(Math.max(0, actualValue - 5))}
                      className="rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-bold text-slate-200 active:scale-95"
                    >
                      -5s
                    </button>
                    <button
                      type="button"
                      onClick={onToggleHold}
                      className={`inline-flex items-center gap-2 rounded-2xl px-6 py-3 text-sm font-extrabold text-slate-950 active:scale-95 ${
                        holdRunning ? 'bg-amber-400' : 'bg-cyan-400'
                      }`}
                    >
                      {holdRunning ? (
                        <>
                          <Pause className="h-4 w-4 fill-current" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          Chrono
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onResetHold}
                      className="rounded-2xl border border-white/15 bg-white/[0.06] p-3 text-slate-300 active:scale-95"
                      aria-label="Réinitialiser le chrono"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeActualValue(Math.min(600, actualValue + 5))}
                      className="rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-bold text-slate-200 active:scale-95"
                    >
                      +5s
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-center gap-6">
                  <button
                    type="button"
                    disabled={pocketLocked}
                    onClick={() => onChangeActualValue(Math.max(0, actualValue - 1))}
                    aria-label="Retirer une répétition"
                    className={`flex h-18 w-18 items-center justify-center rounded-3xl border border-white/15 bg-white/[0.07] text-white transition active:scale-90 ${
                      pocketLocked ? 'pointer-events-none opacity-20' : 'hover:bg-white/15'
                    }`}
                  >
                    <Minus className="h-7 w-7 stroke-[2.5]" />
                  </button>

                  <div className="min-w-[110px]">
                    <div className="font-display text-8xl font-bold leading-none tracking-tight tabular-nums text-white">
                      {actualValue}
                    </div>
                    <div className="mt-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-500">
                      répétitions
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={pocketLocked}
                    onClick={() => onChangeActualValue(Math.min(999, actualValue + 1))}
                    aria-label="Ajouter une répétition"
                    className={`flex h-18 w-18 items-center justify-center rounded-3xl border border-white/15 bg-white/[0.07] text-white transition active:scale-90 ${
                      pocketLocked ? 'pointer-events-none opacity-20' : 'hover:bg-white/15'
                    }`}
                  >
                    <Plus className="h-7 w-7 stroke-[2.5]" />
                  </button>
                </div>

                {/* Target delta feedback */}
                <div className="text-xs font-semibold">
                  {deltaVsTarget === 0 ? (
                    <span className="text-slate-400">Objectif : {targetValue} reps</span>
                  ) : deltaVsTarget < 0 ? (
                    <span className="text-amber-400">
                      {deltaVsTarget} vs objectif ({targetValue} reps)
                    </span>
                  ) : (
                    <span className="text-emerald-400">
                      +{deltaVsTarget} au-dessus de l&apos;objectif ({targetValue} reps)
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Thumb Action Area */}
      <div className="mx-auto w-full max-w-md pb-3">
        {pocketLocked ? (
          <button
            type="button"
            onPointerDown={startUnlockHold}
            onPointerUp={stopUnlockHold}
            onPointerLeave={stopUnlockHold}
            onPointerCancel={stopUnlockHold}
            className="relative w-full overflow-hidden rounded-2xl border border-amber-500/35 bg-white/[0.05] py-4.5 text-sm font-bold text-amber-200"
          >
            <div
              className="pointer-events-none absolute inset-y-0 left-0 bg-amber-400/25 transition-[width] duration-75"
              style={{ width: `${unlockProgress}%` }}
            />
            <span className="relative inline-flex items-center justify-center gap-2">
              <Lock className="h-4 w-4" />
              Maintenir pour déverrouiller les boutons
            </span>
          </button>
        ) : phase === 'rest' ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onAdjustRest(-15)}
              className="rounded-2xl border border-white/15 bg-white/[0.07] px-5 py-4.5 text-sm font-extrabold text-slate-200 transition active:scale-95"
            >
              -15s
            </button>
            <button
              type="button"
              onClick={onSkipRest}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 py-4.5 text-base font-extrabold text-slate-950 shadow-lg shadow-cyan-500/20 transition active:scale-95"
            >
              <SkipForward className="h-5 w-5" />
              Passer le repos
            </button>
            <button
              type="button"
              onClick={() => onAdjustRest(15)}
              className="rounded-2xl border border-white/15 bg-white/[0.07] px-5 py-4.5 text-sm font-extrabold text-slate-200 transition active:scale-95"
            >
              +15s
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onValidateSet}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 py-5 text-lg font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 transition active:scale-[0.98]"
          >
            <Check className="h-6 w-6 stroke-[3]" />
            Valider la série {setIndex + 1}
          </button>
        )}
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
