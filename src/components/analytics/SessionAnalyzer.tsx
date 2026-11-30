import { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Footprints,
  Gauge,
  Heart,
  Layers,
  Minus,
  Mountain,
  PauseCircle,
  Plus,
  Route,
  SearchCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Exercise,
  WorkoutExercise,
  WorkoutSessionLog,
  WorkoutTemplate,
} from '../../types/workout';
import {
  analyzeSingleSession,
  FatigueLevel,
  formatShortDayMonth,
  RecommendationAction,
  resolveLogDiscipline,
  StreetExerciseSessionAnalysis,
} from '../../utils/analytics';
import { toLocalDateStr } from '../../utils/calendar';
import {
  CATEGORY_META,
  DISCIPLINE_META,
  formatDateFr,
  formatDuration,
  formatExerciseTitle,
  formatPace,
  formatSpeed,
  generateId,
  summarizeSets,
} from '../../utils/format';
import { LineChartPoint, LineTrendChart } from './Charts';

interface SessionAnalyzerProps {
  history: WorkoutSessionLog[];
  workouts: WorkoutTemplate[];
  exerciseMap: Map<string, Exercise>;
  selectedSessionId: string | null;
  onSelectSession: (id: string) => void;
  onSaveWorkout: (workout: WorkoutTemplate) => void;
}

const FATIGUE_STYLES: Record<FatigueLevel, string> = {
  progress: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  steady: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  mild: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  moderate: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  high: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  single: 'bg-slate-200/80 text-slate-600 dark:bg-white/10 dark:text-slate-300 border-slate-300/60 dark:border-white/10',
};

function SetDropoffChart({ exercise }: { exercise: StreetExerciseSessionAnalysis }) {
  const [activeSetIdx, setActiveSetIdx] = useState<number | null>(null);
  const sets = exercise.sets;
  const suffix = exercise.unit === 'seconds' ? 's' : ' reps';
  const shortSuffix = exercise.unit === 'seconds' ? 's' : '';

  const maxVal = Math.max(
    1,
    ...sets.map((s) => Math.max(s.actual, s.target))
  );

  // SVG coordinates for smooth trend line + dashed target markers + bars
  const svgW = Math.max(260, sets.length * 64);
  const svgH = 152;
  const padL = 16;
  const padR = 16;
  const padT = 24;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const slotW = plotW / Math.max(1, sets.length);
  const barW = Math.min(36, Math.max(18, slotW * 0.54));

  const points = sets.map((s, idx) => {
    const cx = padL + slotW * idx + slotW / 2;
    const barH = Math.max(6, (s.actual / maxVal) * plotH);
    const y = padT + plotH - barH;
    const targetY =
      s.target > 0 ? padT + plotH - Math.max(2, (s.target / maxVal) * plotH) : null;
    return { s, cx, y, barH, targetY };
  });

  const lineD =
    points.length > 1
      ? points
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.cx.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ')
      : '';

  const activeSet =
    activeSetIdx !== null && activeSetIdx < sets.length ? sets[activeSetIdx] : null;

  return (
    <div className="space-y-2.5">
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="h-40 w-full min-w-[240px] overflow-visible"
          role="img"
          aria-label={`Évolution par série pour ${exercise.exerciseName}`}
        >
          {/* Baseline */}
          <line
            x1={padL}
            y1={padT + plotH}
            x2={svgW - padR}
            y2={padT + plotH}
            stroke="currentColor"
            className="text-slate-200 dark:text-white/10"
          />

          {/* Bars + target dashed cap */}
          {points.map((p, idx) => {
            const isSelected = activeSetIdx === idx;
            const dropPct = p.s.dropPctFromFirst;
            let barFill = '#22d3ee'; // cyan default
            if (idx === 0) {
              barFill = '#10b981'; // reference set 1
            } else if (dropPct !== null && dropPct < -30) {
              barFill = '#f43f5e';
            } else if (dropPct !== null && dropPct < -15) {
              barFill = '#f59e0b';
            } else if (dropPct !== null && dropPct >= 0) {
              barFill = '#10b981';
            }

            return (
              <g
                key={p.s.setNumber}
                className="cursor-pointer"
                onMouseEnter={() => setActiveSetIdx(idx)}
                onMouseLeave={() => setActiveSetIdx(null)}
                onClick={() => setActiveSetIdx(isSelected ? null : idx)}
              >
                {/* Bar */}
                <rect
                  x={p.cx - barW / 2}
                  y={p.y}
                  width={barW}
                  height={p.barH}
                  rx="7"
                  fill={barFill}
                  fillOpacity={isSelected ? 0.95 : 0.72}
                />

                {/* Target dashed line across bar width */}
                {p.targetY !== null && (
                  <line
                    x1={p.cx - barW / 2 - 4}
                    y1={p.targetY}
                    x2={p.cx + barW / 2 + 4}
                    y2={p.targetY}
                    stroke="#94a3b8"
                    strokeWidth="1.6"
                    strokeDasharray="3 2"
                  />
                )}

                {/* Value above bar */}
                <text
                  x={p.cx}
                  y={Math.min(p.y, p.targetY ?? p.y) - 7}
                  textAnchor="middle"
                  className="fill-slate-800 text-[11px] font-extrabold tabular-nums dark:fill-slate-100"
                >
                  {p.s.actual}
                  {shortSuffix}
                </text>

                {/* Set label below */}
                <text
                  x={p.cx}
                  y={padT + plotH + 15}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-bold dark:fill-slate-400"
                >
                  S{p.s.setNumber}
                </text>

                {/* Drop-off vs S1 */}
                {idx > 0 && p.s.deltaFromFirst !== 0 && (
                  <text
                    x={p.cx}
                    y={padT + plotH + 27}
                    textAnchor="middle"
                    className={`text-[9px] font-bold tabular-nums ${
                      p.s.deltaFromFirst > 0
                        ? 'fill-emerald-500'
                        : dropPct !== null && dropPct < -30
                          ? 'fill-rose-500'
                          : 'fill-amber-500'
                    }`}
                  >
                    {p.s.deltaFromFirst > 0 ? `+${p.s.deltaFromFirst}` : `${p.s.deltaFromFirst}`}
                  </text>
                )}
              </g>
            );
          })}

          {/* Connecting trend line */}
          {lineD && (
            <path
              d={lineD}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none text-slate-900/50 dark:text-white/75"
            />
          )}
          {points.map((p) => (
            <circle
              key={`dot_${p.s.setNumber}`}
              cx={p.cx}
              cy={p.y}
              r="3.2"
              fill="#070a0f"
              stroke="#ffffff"
              strokeWidth="1.5"
              className="pointer-events-none"
            />
          ))}
        </svg>
      </div>

      {/* Interactive set detail strip or legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/70 px-3 py-2 text-[11px] dark:bg-white/[0.03]">
        {activeSet ? (
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <span className="font-extrabold text-cyan-600 dark:text-cyan-400">
              Série {activeSet.setNumber}
            </span>
            <span>
              Réalisé : <strong>{activeSet.actual}{suffix}</strong>
            </span>
            {activeSet.target > 0 && (
              <span className="text-slate-500">
                Objectif : {activeSet.target}{suffix}
              </span>
            )}
            {activeSet.weightKg > 0 && (
              <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-bold text-amber-600 dark:text-amber-300">
                +{activeSet.weightKg} kg
              </span>
            )}
            {activeSet.dropPctFromFirst !== null && (
              <span
                className={`font-bold ${
                  activeSet.dropPctFromFirst >= 0
                    ? 'text-emerald-500'
                    : activeSet.dropPctFromFirst < -30
                      ? 'text-rose-500'
                      : 'text-amber-500'
                }`}
              >
                ({activeSet.dropPctFromFirst > 0 ? `+${activeSet.dropPctFromFirst}%` : `${activeSet.dropPctFromFirst}%`} vs S1)
              </span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block w-3 border-t-2 border-dashed border-slate-400" />
              Objectif série
            </span>
            <span>
              Moy. <strong>{exercise.avgSetActual}{shortSuffix}</strong> · Min{' '}
              <strong>{exercise.worstSetActual}{shortSuffix}</strong> · Max{' '}
              <strong>{exercise.bestSetActual}{shortSuffix}</strong>
            </span>
          </div>
        )}

        <span className="font-bold tabular-nums text-slate-600 dark:text-slate-300">
          Total : {exercise.totalVolume}{suffix}
        </span>
      </div>
    </div>
  );
}

const REC_BOX_STYLES: Record<RecommendationAction, string> = {
  increase: 'border-emerald-500/30 bg-emerald-500/[0.07]',
  decrease: 'border-amber-500/30 bg-amber-500/[0.07]',
  maintain: 'border-cyan-500/25 bg-cyan-500/[0.06]',
};

const REC_BADGE_STYLES: Record<RecommendationAction, string> = {
  increase: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
  decrease: 'bg-amber-500/20 text-amber-700 dark:text-amber-300',
  maintain: 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300',
};

function findTemplateExerciseIndex(
  template: WorkoutTemplate,
  ex: StreetExerciseSessionAnalysis,
  exerciseMap: Map<string, Exercise>
): number {
  const targetNameLower = ex.exerciseName.trim().toLowerCase();
  const exactIdx = template.exercises.findIndex((item) => {
    const baseName = exerciseMap.get(item.exerciseId)?.name ?? '';
    const fullTitle = formatExerciseTitle(baseName, item.variant).trim().toLowerCase();
    return fullTitle === targetNameLower;
  });
  if (exactIdx !== -1) return exactIdx;
  return template.exercises.findIndex((item) => item.exerciseId === ex.exerciseId);
}

function buildUpdatedWorkoutExercise(
  item: WorkoutExercise,
  setsCount: number,
  targetPerSet: number
): WorkoutExercise {
  const defaultWeight = item.sets[0]?.weightKg;
  const nextSets = Array.from({ length: setsCount }, (_, idx) => {
    const existing = item.sets[idx];
    return {
      id: existing?.id ?? generateId('s'),
      target: targetPerSet,
      weightKg: existing ? existing.weightKg : defaultWeight,
    };
  });
  return { ...item, sets: nextSets };
}

function isPlanMatchingExercise(
  templateItem: WorkoutExercise | null,
  setsCount: number,
  targetPerSet: number
): boolean {
  if (!templateItem || templateItem.sets.length !== setsCount) return false;
  return templateItem.sets.every((s) => s.target === targetPerSet);
}

function ExerciseRecommendationPanel({
  exercise,
  templateExercise,
  templateName,
  onApply,
}: {
  exercise: StreetExerciseSessionAnalysis;
  templateExercise: WorkoutExercise | null;
  templateName: string | null;
  onApply: (setsCount: number, targetPerSet: number) => void;
}) {
  const rec = exercise.recommendation;
  const [customOpen, setCustomOpen] = useState(false);
  const [customSets, setCustomSets] = useState(rec.primary.setsCount);
  const [customTarget, setCustomTarget] = useState(rec.primary.targetPerSet);

  const stepSize = exercise.unit === 'seconds' ? 5 : 1;
  const unitSuffix = exercise.unit === 'seconds' ? 's' : ' reps';

  const primaryApplied = isPlanMatchingExercise(
    templateExercise,
    rec.primary.setsCount,
    rec.primary.targetPerSet
  );
  const altApplied =
    rec.alternative !== null &&
    isPlanMatchingExercise(
      templateExercise,
      rec.alternative.setsCount,
      rec.alternative.targetPerSet
    );
  const customApplied = isPlanMatchingExercise(templateExercise, customSets, customTarget);

  const openCustomEditor = () => {
    setCustomSets(templateExercise?.sets.length ?? rec.primary.setsCount);
    setCustomTarget(templateExercise?.sets[0]?.target ?? rec.primary.targetPerSet);
    setCustomOpen((prev) => !prev);
  };

  return (
    <div className={`space-y-2.5 rounded-xl border p-3.5 ${REC_BOX_STYLES[rec.action]}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Sparkles className="h-3.5 w-3.5 text-cyan-500" />
          Recommandation prochaine séance
        </span>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${REC_BADGE_STYLES[rec.action]}`}>
          {rec.badgeLabel}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">{rec.reason}</p>

      {rec.historyNote && (
        <p className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
          {rec.historyNote}
        </p>
      )}

      {/* Action buttons (clickable if matching template exists, otherwise informational badges) */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {templateExercise ? (
          <>
            <button
              type="button"
              onClick={() => onApply(rec.primary.setsCount, rec.primary.targetPerSet)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                primaryApplied
                  ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300/80 bg-white text-slate-800 hover:border-cyan-400 hover:text-cyan-600 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-100 dark:hover:border-cyan-400'
              }`}
            >
              {primaryApplied && <Check className="h-3.5 w-3.5" />}
              <span>{rec.primary.label}</span>
              <span className="text-[10px] font-semibold opacity-75">
                ({rec.primary.shortDelta})
              </span>
            </button>

            {rec.alternative && (
              <button
                type="button"
                onClick={() =>
                  onApply(rec.alternative!.setsCount, rec.alternative!.targetPerSet)
                }
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  altApplied
                    ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-300/80 bg-white/80 text-slate-700 hover:border-cyan-400 hover:text-cyan-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-cyan-400'
                }`}
              >
                {altApplied && <Check className="h-3.5 w-3.5" />}
                <span>{rec.alternative.label}</span>
                <span className="text-[10px] font-semibold opacity-75">
                  ({rec.alternative.shortDelta})
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={openCustomEditor}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                customOpen
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-200/80 bg-white/60 text-slate-500 hover:text-slate-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              Ressenti / Perso
            </button>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/80 px-3 py-1.5 text-xs font-bold dark:bg-white/[0.06]">
              <span>{rec.primary.label}</span>
              <span className="text-[10px] font-semibold text-slate-500">
                ({rec.primary.shortDelta})
              </span>
            </span>
            {rec.alternative && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/60 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:bg-white/[0.04] dark:text-slate-300">
                <span>ou {rec.alternative.label}</span>
                <span className="text-[10px] opacity-75">({rec.alternative.shortDelta})</span>
              </span>
            )}
          </>
        )}
      </div>

      {/* Inline Custom Adjuster (user's own feeling / ressenti) */}
      {templateExercise && customOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-white/85 p-2.5 dark:border-white/10 dark:bg-[#0d121c]/85">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-slate-500">Séries</span>
              <button
                type="button"
                onClick={() => setCustomSets((s) => Math.max(1, s - 1))}
                className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-white/10 dark:hover:bg-white/10"
                aria-label="Retirer une série"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="w-5 text-center font-bold tabular-nums">{customSets}</span>
              <button
                type="button"
                onClick={() => setCustomSets((s) => Math.min(12, s + 1))}
                className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-white/10 dark:hover:bg-white/10"
                aria-label="Ajouter une série"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-slate-500">
                {exercise.unit === 'seconds' ? 'Durée' : 'Reps'}
              </span>
              <button
                type="button"
                onClick={() => setCustomTarget((t) => Math.max(1, t - stepSize))}
                className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-white/10 dark:hover:bg-white/10"
                aria-label="Réduire la cible"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[36px] text-center font-bold tabular-nums">
                {customTarget}
                {exercise.unit === 'seconds' ? 's' : ''}
              </span>
              <button
                type="button"
                onClick={() => setCustomTarget((t) => Math.min(300, t + stepSize))}
                className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-white/10 dark:hover:bg-white/10"
                aria-label="Augmenter la cible"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onApply(customSets, customTarget);
              setCustomOpen(false);
            }}
            className="btn-primary px-3 py-1.5 text-xs"
          >
            {customApplied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Déjà actif
              </>
            ) : (
              <>Appliquer {customSets} × {customTarget}{unitSuffix}</>
            )}
          </button>
        </div>
      )}

      {/* Current template state indicator */}
      {templateExercise && templateName && (
        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Objectif actuel dans &laquo; {templateName} &raquo; :{' '}
          <strong className="text-slate-700 dark:text-slate-200">
            {summarizeSets(templateExercise.sets, exercise.unit)}
          </strong>
        </div>
      )}
    </div>
  );
}

export function SessionAnalyzer({
  history,
  workouts,
  exerciseMap,
  selectedSessionId,
  onSelectSession,
  onSaveWorkout,
}: SessionAnalyzerProps) {
  const [outdoorSplitMetric, setOutdoorSplitMetric] = useState<'pace' | 'speed'>('pace');

  // Sort newest first for picker
  const sortedSessions = useMemo(
    () =>
      [...history].sort(
        (a, b) => new Date(b.finishedAt).getTime() - new Date(a.finishedAt).getTime()
      ),
    [history]
  );

  const selectedIndex = useMemo(() => {
    if (sortedSessions.length === 0) return -1;
    if (selectedSessionId) {
      const idx = sortedSessions.findIndex((s) => s.id === selectedSessionId);
      if (idx !== -1) return idx;
    }
    return 0;
  }, [sortedSessions, selectedSessionId]);

  const selectedLog = selectedIndex >= 0 ? sortedSessions[selectedIndex] : null;

  const analysis = useMemo(() => {
    if (!selectedLog) return null;
    return analyzeSingleSession(selectedLog, history, exerciseMap);
  }, [selectedLog, history, exerciseMap]);

  // Match the workout template in user's library so recommendations can be applied in 1 click
  const matchingTemplate = useMemo(() => {
    if (!selectedLog || resolveLogDiscipline(selectedLog) !== 'street_workout') return null;
    const byId = workouts.find(
      (w) => w.id === selectedLog.workoutId && w.discipline === 'street_workout'
    );
    if (byId) return byId;
    const lowerName = selectedLog.workoutName.trim().toLowerCase();
    return (
      workouts.find(
        (w) =>
          w.discipline === 'street_workout' && w.name.trim().toLowerCase() === lowerName
      ) ?? null
    );
  }, [selectedLog, workouts]);

  const handleApplyExerciseTarget = (
    ex: StreetExerciseSessionAnalysis,
    setsCount: number,
    targetPerSet: number
  ) => {
    if (!matchingTemplate) return;
    const idx = findTemplateExerciseIndex(matchingTemplate, ex, exerciseMap);
    if (idx === -1) return;
    const updatedExercises = matchingTemplate.exercises.map((item, i) =>
      i === idx ? buildUpdatedWorkoutExercise(item, setsCount, targetPerSet) : item
    );
    onSaveWorkout({
      ...matchingTemplate,
      exercises: updatedExercises,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleApplyAllRecommendations = () => {
    if (!matchingTemplate || !analysis || analysis.kind !== 'street_workout') return;
    const updatedExercises = [...matchingTemplate.exercises];
    let changed = false;
    for (const ex of analysis.exercises) {
      if (ex.recommendation.action === 'maintain') continue;
      const idx = findTemplateExerciseIndex(matchingTemplate, ex, exerciseMap);
      if (idx === -1) continue;
      updatedExercises[idx] = buildUpdatedWorkoutExercise(
        updatedExercises[idx],
        ex.recommendation.primary.setsCount,
        ex.recommendation.primary.targetPerSet
      );
      changed = true;
    }
    if (changed) {
      onSaveWorkout({
        ...matchingTemplate,
        exercises: updatedExercises,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const pendingAutoRecsCount = useMemo(() => {
    if (!matchingTemplate || !analysis || analysis.kind !== 'street_workout') return 0;
    return analysis.exercises.filter((ex) => {
      if (ex.recommendation.action === 'maintain') return false;
      const idx = findTemplateExerciseIndex(matchingTemplate, ex, exerciseMap);
      if (idx === -1) return false;
      return !isPlanMatchingExercise(
        matchingTemplate.exercises[idx],
        ex.recommendation.primary.setsCount,
        ex.recommendation.primary.targetPerSet
      );
    }).length;
  }, [matchingTemplate, analysis, exerciseMap]);

  if (!selectedLog || !analysis) return null;

  const disc = resolveLogDiscipline(selectedLog);
  const discMeta = DISCIPLINE_META[disc];

  const canGoNewer = selectedIndex > 0;
  const canGoOlder = selectedIndex < sortedSessions.length - 1;

  // Prepare split chart points for outdoor sessions
  const splitChartPoints: LineChartPoint[] =
    analysis.kind === 'outdoor' && selectedLog.runStats
      ? selectedLog.runStats.splits
          .filter((s) => s.distanceKm >= 0.25 && s.paceSecPerKm > 0)
          .map((s) => ({
            id: `km_${s.kmIndex}`,
            label: s.distanceKm >= 0.95 ? `Km ${s.kmIndex}` : `${s.distanceKm} km`,
            title: s.distanceKm >= 0.95 ? `Kilomètre ${s.kmIndex}` : `Dernier tronçon (${s.distanceKm} km)`,
            subtitle:
              s.elevationDeltaM !== 0
                ? `${s.elevationDeltaM > 0 ? '+' : ''}${s.elevationDeltaM}m déniv.`
                : undefined,
            value: outdoorSplitMetric === 'pace' ? s.paceSecPerKm : s.speedKmh,
          }))
      : [];

  const eleChartPoints: LineChartPoint[] =
    analysis.kind === 'outdoor'
      ? analysis.elevationProfile.map((p, idx) => ({
          id: `ele_${idx}`,
          label: `${p.distKm.toFixed(1)} km`,
          title: `Kilomètre ${p.distKm.toFixed(2)}`,
          value: p.ele,
        }))
      : [];

  return (
    <section
      id="session-deep-analyzer"
      className="space-y-4 border-t border-slate-200/80 pt-6 dark:border-white/[0.08]"
    >
      {/* Header + Session Picker */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-500">
            <SearchCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold">Analyse détaillée d&apos;une séance</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Choisis une séance précise pour examiner la baisse des reps par série ou la dérive
              kilomètre par kilomètre.
            </p>
          </div>
        </div>

        {/* Picker + Prev/Next arrows */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canGoOlder}
            onClick={() => canGoOlder && onSelectSession(sortedSessions[selectedIndex + 1].id)}
            title="Séance précédente (plus ancienne)"
            aria-label="Séance plus ancienne"
            className="btn-secondary p-2 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            value={selectedLog.id}
            onChange={(e) => onSelectSession(e.target.value)}
            className="input-field max-w-[320px] flex-1 py-2 text-xs font-bold"
          >
            {sortedSessions.map((s) => {
              const d = resolveLogDiscipline(s);
              const dateLabel = formatShortDayMonth(toLocalDateStr(new Date(s.finishedAt)));
              const statSuffix =
                s.runStats
                  ? `${s.runStats.distanceKm.toFixed(1)} km`
                  : `${s.totalSetsCompleted} séries`;
              return (
                <option key={s.id} value={s.id}>
                  {dateLabel} · {s.workoutName} ({DISCIPLINE_META[d].shortLabel} · {statSuffix})
                </option>
              );
            })}
          </select>

          <button
            type="button"
            disabled={!canGoNewer}
            onClick={() => canGoNewer && onSelectSession(sortedSessions[selectedIndex - 1].id)}
            title="Séance suivante (plus récente)"
            aria-label="Séance plus récente"
            className="btn-secondary p-2 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Selected Session Banner */}
      <div className="surface-card space-y-5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-white/[0.06]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold sm:text-xl">
                {selectedLog.workoutName}
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${discMeta.badgeClass}`}
              >
                {disc === 'rando' ? (
                  <Mountain className="h-3 w-3" />
                ) : disc === 'running' ? (
                  <Footprints className="h-3 w-3" />
                ) : (
                  <Dumbbell className="h-3 w-3" />
                )}
                {discMeta.label}
              </span>
            </div>
            <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              Effectuée le {formatDateFr(selectedLog.finishedAt)} · Durée{' '}
              <strong>{formatDuration(selectedLog.durationSec)}</strong>
            </p>
          </div>

          {/* Comparison pill */}
          {analysis.kind === 'street_workout' && analysis.previousComparison && (
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/8 px-3 py-2 text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                vs séance du {formatShortDayMonth(analysis.previousComparison.dateStr)}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 font-bold tabular-nums">
                {analysis.totalReps > 0 && (
                  <span
                    className={
                      analysis.previousComparison.repsDelta >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-500'
                    }
                  >
                    {analysis.previousComparison.repsDelta >= 0 ? '+' : ''}
                    {analysis.previousComparison.repsDelta} reps
                  </span>
                )}
                {analysis.totalHoldSec > 0 && (
                  <span
                    className={
                      analysis.previousComparison.holdDeltaSec >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-500'
                    }
                  >
                    {analysis.previousComparison.holdDeltaSec >= 0 ? '+' : ''}
                    {analysis.previousComparison.holdDeltaSec}s
                  </span>
                )}
                {analysis.previousComparison.setsDelta !== 0 && (
                  <span className="text-slate-500">
                    ({analysis.previousComparison.setsDelta > 0 ? '+' : ''}
                    {analysis.previousComparison.setsDelta} séries)
                  </span>
                )}
              </div>
            </div>
          )}

          {analysis.kind === 'outdoor' && analysis.vsDisciplineAvg && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-3 py-2 text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                vs ta moyenne ({analysis.vsDisciplineAvg.otherCount} sorties)
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 font-bold tabular-nums">
                {analysis.vsDisciplineAvg.paceDeltaSecPerKm !== null && (
                  <span
                    className={
                      analysis.vsDisciplineAvg.paceDeltaSecPerKm <= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-500'
                    }
                  >
                    {analysis.vsDisciplineAvg.paceDeltaSecPerKm <= 0
                      ? `${Math.abs(analysis.vsDisciplineAvg.paceDeltaSecPerKm)} s/km plus rapide`
                      : `+${analysis.vsDisciplineAvg.paceDeltaSecPerKm} s/km plus lent`}
                  </span>
                )}
                <span className="text-slate-500">
                  ({analysis.vsDisciplineAvg.distanceDeltaKm >= 0 ? '+' : ''}
                  {analysis.vsDisciplineAvg.distanceDeltaKm.toFixed(1)} km)
                </span>
              </div>
            </div>
          )}
        </div>

        {/* ============================================================ */}
        {/* STREET WORKOUT SINGLE-SESSION ANALYSIS                       */}
        {/* ============================================================ */}
        {analysis.kind === 'street_workout' ? (
          <div className="space-y-5">
            {/* Session KPI Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="surface-inset p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <Layers className="h-3.5 w-3.5 text-cyan-500" />
                  Séries validées
                </div>
                <div className="font-display mt-1 text-xl font-bold tabular-nums">
                  {analysis.totalSets}
                </div>
                <div className="text-[10px] text-slate-400">
                  {analysis.exercises.length} exercice{analysis.exercises.length > 1 ? 's' : ''}
                </div>
              </div>

              <div className="surface-inset p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <Dumbbell className="h-3.5 w-3.5 text-emerald-500" />
                  Volume total
                </div>
                <div className="font-display mt-1 text-xl font-bold tabular-nums">
                  {analysis.totalReps > 0
                    ? `${analysis.totalReps} reps`
                    : formatDuration(analysis.totalHoldSec)}
                </div>
                {analysis.totalReps > 0 && analysis.totalHoldSec > 0 && (
                  <div className="text-[10px] text-slate-400">
                    + {formatDuration(analysis.totalHoldSec)} hold
                  </div>
                )}
                {analysis.totalWeightedVolume > 0 && (
                  <div className="text-[10px] font-semibold text-amber-500">
                    Lest cumulé : {analysis.totalWeightedVolume} kg
                  </div>
                )}
              </div>

              <div className="surface-inset p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <Target className="h-3.5 w-3.5 text-violet-500" />
                  Objectif atteint
                </div>
                <div className="font-display mt-1 text-xl font-bold tabular-nums text-cyan-600 dark:text-cyan-400">
                  {analysis.targetHitRatePct !== null ? `${analysis.targetHitRatePct}%` : '—'}
                </div>
                {analysis.setsWithTarget > 0 && (
                  <div className="text-[10px] text-slate-400">
                    {analysis.setsMetTarget}/{analysis.setsWithTarget} séries ≥ cible
                  </div>
                )}
              </div>

              <div className="surface-inset p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {analysis.avgDropPct !== null && analysis.avgDropPct >= 0 ? (
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5 text-amber-500" />
                  )}
                  Tenue S1 → Fin
                </div>
                <div
                  className={`font-display mt-1 text-xl font-bold tabular-nums ${
                    analysis.avgDropPct === null
                      ? ''
                      : analysis.avgDropPct >= 0
                        ? 'text-emerald-500'
                        : analysis.avgDropPct < -25
                          ? 'text-rose-500'
                          : 'text-amber-500'
                  }`}
                >
                  {analysis.avgDropPct !== null
                    ? `${analysis.avgDropPct > 0 ? '+' : ''}${analysis.avgDropPct}%`
                    : '—'}
                </div>
                <div className="text-[10px] text-slate-400">Variation moy. des séries</div>
              </div>
            </div>

            {/* Exercise-by-exercise Rep Drop-off Cards */}
            {analysis.exercises.length === 0 ? (
              <div className="surface-inset p-6 text-center text-xs text-slate-400">
                Aucune série validée enregistrée sur cette séance.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold uppercase tracking-wider text-slate-500">
                    Évolution par exercice &amp; recommandations d&apos;objectifs
                  </h4>
                  {matchingTemplate && pendingAutoRecsCount >= 2 && (
                    <button
                      type="button"
                      onClick={handleApplyAllRecommendations}
                      className="btn-primary px-3.5 py-1.5 text-xs"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Tout appliquer à &laquo; {matchingTemplate.name} &raquo; ({pendingAutoRecsCount})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  {analysis.exercises.map((ex) => {
                    const catMeta = CATEGORY_META[ex.category];
                    const shortSuffix = ex.unit === 'seconds' ? 's' : '';
                    const tplIdx = matchingTemplate
                      ? findTemplateExerciseIndex(matchingTemplate, ex, exerciseMap)
                      : -1;
                    const tplExercise =
                      matchingTemplate && tplIdx !== -1
                        ? matchingTemplate.exercises[tplIdx]
                        : null;

                    return (
                      <div
                        key={ex.key}
                        className="surface-inset flex flex-col justify-between gap-3 p-4"
                      >
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h5 className="font-display text-base font-bold">
                                  {ex.exerciseName}
                                </h5>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${catMeta.badgeClass}`}
                                >
                                  {catMeta.label}
                                </span>
                                {ex.maxWeightKg > 0 && (
                                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                                    +{ex.maxWeightKg} kg
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {ex.sets.length} série{ex.sets.length > 1 ? 's' : ''} ({ex.shareOfSessionSetsPct}% de la séance)
                                {ex.sets.length >= 2 && (
                                  <>
                                    {' '}
                                    · S1 : <strong>{ex.firstSetActual}{shortSuffix}</strong> → S{ex.sets.length} :{' '}
                                    <strong>{ex.lastSetActual}{shortSuffix}</strong>
                                  </>
                                )}
                              </p>
                            </div>

                            <span
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${FATIGUE_STYLES[ex.fatigueLevel]}`}
                            >
                              {ex.fatigueLabel}
                            </span>
                          </div>

                          <SetDropoffChart exercise={ex} />
                        </div>

                        <ExerciseRecommendationPanel
                          exercise={ex}
                          templateExercise={tplExercise}
                          templateName={matchingTemplate?.name ?? null}
                          onApply={(setsCount, targetPerSet) =>
                            handleApplyExerciseTarget(ex, setsCount, targetPerSet)
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ============================================================ */
          /* RUNNING / RANDO SINGLE-SESSION ANALYSIS                      */
          /* ============================================================ */
          <div className="space-y-5">
            {/* Outdoor KPI Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="surface-inset p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <Route className="h-3.5 w-3.5 text-emerald-500" />
                  Distance
                </div>
                <div className="font-display mt-1 text-xl font-bold tabular-nums">
                  {analysis.distanceKm.toFixed(2)}{' '}
                  <span className="text-xs font-semibold text-slate-500">km</span>
                </div>
              </div>

              <div className="surface-inset p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <Activity className="h-3.5 w-3.5 text-cyan-500" />
                  Allure moy.
                </div>
                <div className="font-display mt-1 text-xl font-bold tabular-nums text-cyan-600 dark:text-cyan-400">
                  {formatPace(analysis.avgMovingPaceSecPerKm).replace(' /km', '')}
                  <span className="ml-1 text-xs font-semibold text-slate-500">/km</span>
                </div>
              </div>

              <div className="surface-inset p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <Gauge className="h-3.5 w-3.5 text-violet-500" />
                  Vitesse moy.
                </div>
                <div className="font-display mt-1 text-xl font-bold tabular-nums">
                  {formatSpeed(analysis.avgMovingSpeedKmh)}
                </div>
              </div>

              <div className="surface-inset p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <Mountain className="h-3.5 w-3.5 text-amber-500" />
                  Dénivelé
                </div>
                <div className="font-display mt-1 text-xl font-bold tabular-nums text-amber-500">
                  +{analysis.elevationGainM} m
                </div>
                {analysis.elevationLossM > 0 && (
                  <div className="text-[10px] text-slate-400">D- {analysis.elevationLossM} m</div>
                )}
              </div>
            </div>

            {/* 1st Half vs 2nd Half Pace Fatigue Analysis */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="surface-inset space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold">
                    1re moitié vs 2e moitié (tenue de rythme)
                  </h4>
                  {analysis.splitPattern !== 'insufficient' && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                        analysis.splitPattern === 'negative'
                          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : analysis.splitPattern === 'even'
                            ? 'border-cyan-500/30 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                            : 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {analysis.splitPattern === 'negative'
                        ? 'Negative Split'
                        : analysis.splitPattern === 'even'
                          ? 'Allure régulière'
                          : 'Dérive de fatigue'}
                    </span>
                  )}
                </div>

                {analysis.firstHalfPaceSecPerKm && analysis.secondHalfPaceSecPerKm ? (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-white/80 p-2.5 dark:bg-white/[0.04]">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        1re moitié
                      </div>
                      <div className="font-display mt-0.5 text-base font-bold tabular-nums">
                        {formatPace(analysis.firstHalfPaceSecPerKm).replace(' /km', '')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/80 p-2.5 dark:bg-white/[0.04]">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        2e moitié
                      </div>
                      <div className="font-display mt-0.5 text-base font-bold tabular-nums">
                        {formatPace(analysis.secondHalfPaceSecPerKm).replace(' /km', '')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/80 p-2.5 dark:bg-white/[0.04]">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Écart</div>
                      <div
                        className={`font-display mt-0.5 text-base font-bold tabular-nums ${
                          (analysis.halfDeltaSecPerKm ?? 0) <= 0
                            ? 'text-emerald-500'
                            : 'text-amber-500'
                        }`}
                      >
                        {(analysis.halfDeltaSecPerKm ?? 0) > 0 ? '+' : ''}
                        {analysis.halfDeltaSecPerKm} s/km
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pas assez de splits kilométriques sur cette sortie pour comparer les deux
                    moitiés.
                  </p>
                )}

                {analysis.fastestSplit && analysis.slowestSplit && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-xs text-slate-500 dark:border-white/[0.06] dark:text-slate-400">
                    <span>
                      Km le + rapide :{' '}
                      <strong className="text-emerald-500">
                        Km {analysis.fastestSplit.kmIndex} ({formatPace(analysis.fastestSplit.paceSecPerKm)})
                      </strong>
                    </span>
                    <span>
                      Km le + lent :{' '}
                      <strong className="text-amber-500">
                        Km {analysis.slowestSplit.kmIndex} ({formatPace(analysis.slowestSplit.paceSecPerKm)})
                      </strong>
                    </span>
                  </div>
                )}
              </div>

              <div className="surface-inset space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-display flex items-center gap-1.5 text-sm font-bold">
                    <PauseCircle className="h-4 w-4 text-amber-500" />
                    Temps actif, pauses &amp; cardio
                  </h4>
                  <span className="font-display text-sm font-bold text-emerald-500">
                    {analysis.activeRatioPct}% actif
                  </span>
                </div>

                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.06]">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                    style={{ width: `${analysis.activeRatioPct}%` }}
                  />
                  <div
                    className="h-full bg-amber-400/80"
                    style={{ width: `${100 - analysis.activeRatioPct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-emerald-500" />
                    Mouvement : <strong>{formatDuration(analysis.movingDurationSec)}</strong>
                  </span>
                  <span>
                    Arrêt : <strong>{formatDuration(analysis.stoppedDurationSec)}</strong>
                  </span>
                </div>

                {analysis.avgHeartRate && (
                  <div className="flex items-center gap-2 border-t border-slate-200/70 pt-2.5 text-xs font-semibold text-rose-600 dark:border-white/[0.06] dark:text-rose-300">
                    <Heart className="h-3.5 w-3.5" />
                    FC moy. {analysis.avgHeartRate} bpm
                    {analysis.maxHeartRate ? ` · Pic ${analysis.maxHeartRate} bpm` : ''}
                  </div>
                )}
              </div>
            </div>

            {/* Km-by-Km Pace Curve */}
            {splitChartPoints.length > 0 && (
              <div className="surface-inset space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-sm font-bold">
                      Évolution kilomètre par kilomètre
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Visualise la baisse ou l&apos;accélération de ton rythme au fil des kilomètres.
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl border border-slate-200/90 bg-white p-0.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
                    <button
                      type="button"
                      onClick={() => setOutdoorSplitMetric('pace')}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                        outdoorSplitMetric === 'pace'
                          ? 'bg-slate-900 text-white dark:bg-slate-800 dark:text-cyan-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Allure (/km)
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutdoorSplitMetric('speed')}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                        outdoorSplitMetric === 'speed'
                          ? 'bg-slate-900 text-white dark:bg-slate-800 dark:text-emerald-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Vitesse (km/h)
                    </button>
                  </div>
                </div>

                <LineTrendChart
                  points={splitChartPoints}
                  color={analysis.discipline === 'rando' ? '#f59e0b' : '#10b981'}
                  invertY={outdoorSplitMetric === 'pace'}
                  formatValue={(v) =>
                    outdoorSplitMetric === 'pace'
                      ? formatPace(v).replace(' /km', '')
                      : `${v.toFixed(1)} km/h`
                  }
                />
              </div>
            )}

            {/* Elevation Profile (if GPS has altitude) */}
            {eleChartPoints.length >= 2 && (
              <div className="surface-inset space-y-3 p-4">
                <div>
                  <h4 className="font-display text-sm font-bold">Profil altimétrique</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Altitude relevée le long du parcours ({analysis.elevationGainM} m D+).
                  </p>
                </div>
                <LineTrendChart
                  points={eleChartPoints}
                  color="#f59e0b"
                  formatValue={(v) => `${Math.round(v)} m`}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
