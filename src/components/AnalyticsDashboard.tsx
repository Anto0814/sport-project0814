import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CalendarCheck2,
  Clock,
  Dumbbell,
  Flame,
  Footprints,
  Gauge,
  Heart,
  Layers,
  Mountain,
  PauseCircle,
  Route,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  Exercise,
  PlannedWorkout,
  WorkoutProgram,
  WorkoutSessionLog,
  WorkoutTemplate,
} from '../types/workout';
import {
  AnalyticsDisciplineFilter,
  AnalyticsPeriod,
  buildActivityHeatmap,
  computeConsistencyMetrics,
  computeDisciplineBreakdown,
  computeGlobalKpis,
  computeOutdoorAnalytics,
  computeScheduleAdherence,
  computeStreetAnalytics,
  filterLogsByPeriodAndDiscipline,
  formatShortDayMonth,
} from '../utils/analytics';
import { DISCIPLINE_META, formatClock, formatDuration, formatPace, formatSpeed } from '../utils/format';
import {
  ActivityHeatmap,
  DisciplineDonutChart,
  LineChartPoint,
  LineTrendChart,
  MuscleBalanceRadar,
  WeeklyVolumeBarChart,
} from './analytics/Charts';
import { SessionAnalyzer } from './analytics/SessionAnalyzer';

interface AnalyticsDashboardProps {
  history: WorkoutSessionLog[];
  workouts: WorkoutTemplate[];
  exerciseMap: Map<string, Exercise>;
  plannedWorkouts: PlannedWorkout[];
  programs: WorkoutProgram[];
  focusedSessionId?: string | null;
  focusRequestTick?: number;
  onSaveWorkout: (workout: WorkoutTemplate) => void;
}

const PERIOD_OPTIONS: { id: AnalyticsPeriod; label: string }[] = [
  { id: '7d', label: '7j' },
  { id: '30d', label: '30j' },
  { id: '90d', label: '3 mois' },
  { id: '1y', label: '1 an' },
  { id: 'all', label: 'Tout' },
];

function DeltaBadge({ deltaPct }: { deltaPct: number | null }) {
  if (deltaPct === null) return null;
  if (deltaPct === 0) {
    return (
      <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
        0%
      </span>
    );
  }
  const positive = deltaPct > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
        positive
          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
          : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
      }`}
    >
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {positive ? `+${deltaPct}%` : `${deltaPct}%`}
    </span>
  );
}

export function AnalyticsDashboard({
  history,
  workouts,
  exerciseMap,
  plannedWorkouts,
  programs,
  focusedSessionId = null,
  focusRequestTick = 0,
  onSaveWorkout,
}: AnalyticsDashboardProps) {
  const [period, setPeriod] = useState<AnalyticsPeriod>('30d');
  const [discipline, setDiscipline] = useState<AnalyticsDisciplineFilter>('all');
  const [donutMode, setDonutMode] = useState<'sessions' | 'duration'>('sessions');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(focusedSessionId);

  useEffect(() => {
    if (focusedSessionId) {
      setSelectedSessionId(focusedSessionId);
      const timer = window.setTimeout(() => {
        const el = document.getElementById('session-deep-analyzer');
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [focusedSessionId, focusRequestTick]);

  // Street controls
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>('');
  const [streetMetric, setStreetMetric] = useState<'bestSet' | 'totalVolume' | 'maxWeightKg'>(
    'bestSet'
  );

  // Outdoor controls
  const [outdoorTab, setOutdoorTab] = useState<'running' | 'rando' | null>(null);
  const [weeklyMetric, setWeeklyMetric] = useState<'distance' | 'elevation'>('distance');
  const [paceMetric, setPaceMetric] = useState<'pace' | 'speed'>('pace');

  // Phase 1 computations
  const { current: periodLogs, previous: prevLogs } = useMemo(
    () => filterLogsByPeriodAndDiscipline(history, period, discipline),
    [history, period, discipline]
  );

  const kpis = useMemo(
    () => computeGlobalKpis(periodLogs, prevLogs, period !== 'all'),
    [periodLogs, prevLogs, period]
  );

  const heatmap = useMemo(
    () => buildActivityHeatmap(history, discipline, 16),
    [history, discipline]
  );

  const consistency = useMemo(
    () => computeConsistencyMetrics(history, periodLogs, discipline),
    [history, periodLogs, discipline]
  );

  const disciplineBreakdown = useMemo(
    () => computeDisciplineBreakdown(periodLogs),
    [periodLogs]
  );

  const adherence = useMemo(
    () => computeScheduleAdherence(history, plannedWorkouts, programs, period, discipline),
    [history, plannedWorkouts, programs, period, discipline]
  );

  // Phase 2 computations (Street Workout)
  const street = useMemo(
    () => computeStreetAnalytics(periodLogs, history, exerciseMap),
    [periodLogs, history, exerciseMap]
  );

  const activeExerciseId = useMemo(() => {
    if (
      selectedExerciseId &&
      street.exerciseOptions.some((o) => o.exerciseId === selectedExerciseId)
    ) {
      return selectedExerciseId;
    }
    return street.exerciseOptions[0]?.exerciseId ?? '';
  }, [selectedExerciseId, street.exerciseOptions]);

  const activeExerciseOption = street.exerciseOptions.find(
    (o) => o.exerciseId === activeExerciseId
  );

  const streetChartPoints: LineChartPoint[] = useMemo(() => {
    const pts = street.progressionByExercise[activeExerciseId] ?? [];
    return pts.map((pt) => ({
      id: pt.logId,
      label: pt.label,
      title: pt.workoutName,
      subtitle: `${pt.targetHitRatePct}% objectif`,
      value:
        streetMetric === 'bestSet'
          ? pt.bestSet
          : streetMetric === 'totalVolume'
            ? pt.totalVolume
            : pt.maxWeightKg,
    }));
  }, [street.progressionByExercise, activeExerciseId, streetMetric]);

  // Phase 3 computations (Running & Rando kept strictly separated)
  const runningData = useMemo(
    () => computeOutdoorAnalytics(periodLogs, history, 'running'),
    [periodLogs, history]
  );

  const randoData = useMemo(
    () => computeOutdoorAnalytics(periodLogs, history, 'rando'),
    [periodLogs, history]
  );

  const effectiveOutdoorDiscipline: 'running' | 'rando' =
    discipline === 'running'
      ? 'running'
      : discipline === 'rando'
        ? 'rando'
        : outdoorTab ??
          (runningData.totalSessions === 0 && randoData.totalSessions > 0 ? 'rando' : 'running');

  const outdoor = effectiveOutdoorDiscipline === 'running' ? runningData : randoData;
  const outdoorAccent = effectiveOutdoorDiscipline === 'running' ? '#10b981' : '#f59e0b';

  const outdoorTrendPoints: LineChartPoint[] = useMemo(
    () =>
      outdoor.paceTrend.map((pt) => ({
        id: pt.logId,
        label: pt.label,
        title: pt.workoutName,
        subtitle: `${pt.distanceKm.toFixed(1)} km${pt.elevationGainM > 0 ? ` · D+ ${pt.elevationGainM}m` : ''}`,
        value: paceMetric === 'pace' ? pt.paceSecPerKm : pt.speedKmh,
        secondaryValue:
          paceMetric === 'pace' ? pt.movingAvgPaceSecPerKm : pt.movingAvgSpeedKmh,
      })),
    [outdoor.paceTrend, paceMetric]
  );

  const hrChartPoints: LineChartPoint[] = useMemo(
    () =>
      outdoor.heartRatePoints.map((pt) => ({
        id: pt.logId,
        label: pt.label,
        title: pt.workoutName,
        subtitle: pt.efficiencyIndex ? `Efficacité ${pt.efficiencyIndex} m/bpm` : undefined,
        value: pt.avgHeartRate ?? 0,
      })),
    [outdoor.heartRatePoints]
  );

  const showStreetSection = discipline === 'all' || discipline === 'street_workout';
  const showOutdoorSection =
    discipline === 'all' || discipline === 'running' || discipline === 'rando';

  if (history.length === 0) {
    return (
      <div className="surface-card border-dashed p-12 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-500">
          <BarChart3 className="h-7 w-7" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold">
          Tes analyses arrivent dès ta première séance
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
          Termine une séance Street Workout, Running ou Rando, ou importe une sortie Strava GPX /
          FIT pour débloquer tes graphiques de progression, records et statistiques.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* ============================================================ */}
      {/* GLOBAL FILTER BAR                                            */}
      {/* ============================================================ */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Discipline Filter */}
        <div className="flex flex-wrap gap-1 rounded-2xl border border-slate-200/90 bg-white p-1 dark:border-white/[0.08] dark:bg-[#0d121c]">
          {(['all', 'street_workout', 'running', 'rando'] as const).map((disc) => (
            <button
              key={disc}
              type="button"
              onClick={() => setDiscipline(disc)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                discipline === disc
                  ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {disc === 'street_workout' && <Dumbbell className="h-3.5 w-3.5" />}
              {disc === 'running' && <Footprints className="h-3.5 w-3.5" />}
              {disc === 'rando' && <Mountain className="h-3.5 w-3.5" />}
              {disc === 'all' ? 'Global' : DISCIPLINE_META[disc].shortLabel}
            </button>
          ))}
        </div>

        {/* Period Filter */}
        <div className="inline-flex self-start rounded-2xl border border-slate-200/90 bg-white p-1 sm:self-auto dark:border-white/[0.08] dark:bg-[#0d121c]">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                period === opt.id
                  ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-950'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ============================================================ */}
      {/* PHASE 1 — VUE GLOBALE & RÉGULARITÉ                           */}
      {/* ============================================================ */}
      <section className="space-y-4">
        {/* Comparative KPIs */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="surface-card p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Séances
              </span>
              <DeltaBadge deltaPct={kpis.sessions.deltaPct} />
            </div>
            <div className="font-display mt-1.5 text-3xl font-bold tabular-nums">
              {kpis.sessions.value}
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-slate-400">
              {consistency.avgSessionsPerActiveWeek} / sem. active
            </div>
          </div>

          <div className="surface-card p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Temps total
              </span>
              <DeltaBadge deltaPct={kpis.durationSec.deltaPct} />
            </div>
            <div className="font-display mt-1.5 text-3xl font-bold tabular-nums">
              {formatDuration(kpis.durationSec.value)}
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-slate-400">
              {consistency.activeDaysInPeriod} jour{consistency.activeDaysInPeriod > 1 ? 's' : ''}{' '}
              actif{consistency.activeDaysInPeriod > 1 ? 's' : ''}
            </div>
          </div>

          <div className="surface-card p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Distance
              </span>
              <DeltaBadge deltaPct={kpis.distanceKm.deltaPct} />
            </div>
            <div className="font-display mt-1.5 text-3xl font-bold tabular-nums text-emerald-500">
              {kpis.distanceKm.value.toFixed(1)}
              <span className="ml-1 text-sm font-semibold text-slate-500">km</span>
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-slate-400">Running &amp; Rando</div>
          </div>

          <div className="surface-card p-4">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Dénivelé D+
              </span>
              <DeltaBadge deltaPct={kpis.elevationGainM.deltaPct} />
            </div>
            <div className="font-display mt-1.5 text-3xl font-bold tabular-nums text-amber-500">
              {Math.round(kpis.elevationGainM.value)}
              <span className="ml-1 text-sm font-semibold text-slate-500">m</span>
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-slate-400">Cumul positif</div>
          </div>

          <div className="surface-card col-span-2 p-4 lg:col-span-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Séries Street
              </span>
              <DeltaBadge deltaPct={kpis.streetSets.deltaPct} />
            </div>
            <div className="font-display mt-1.5 text-3xl font-bold tabular-nums text-cyan-500">
              {kpis.streetSets.value}
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-slate-400">Séries validées</div>
          </div>
        </div>

        {/* Heatmap + Consistency */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.45fr_1fr]">
          <div className="surface-card p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display flex items-center gap-2 text-base font-bold">
                  <Flame className="h-4 w-4 text-cyan-500" />
                  Activité des 16 dernières semaines
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chaque case reflète la discipline dominante et la durée du jour.
                </p>
              </div>
              <div className="flex items-center gap-2 text-right">
                <div className="rounded-xl bg-cyan-500/12 px-3 py-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                    Série active
                  </div>
                  <div className="font-display text-sm font-bold tabular-nums">
                    {consistency.currentWeekStreak} sem.
                  </div>
                </div>
                <div className="rounded-xl bg-slate-100 px-3 py-1.5 dark:bg-white/[0.05]">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Record
                  </div>
                  <div className="font-display text-sm font-bold tabular-nums">
                    {consistency.bestWeekStreak} sem.
                  </div>
                </div>
              </div>
            </div>

            <ActivityHeatmap data={heatmap} />
          </div>

          <div className="grid grid-cols-1 gap-4">
            {/* Weekday distribution */}
            <div className="surface-card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">Rythme par jour de la semaine</h3>
                {consistency.favoriteDayLabel && (
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
                    Jour favori : {consistency.favoriteDayLabel}
                  </span>
                )}
              </div>
              <div className="grid h-24 grid-cols-7 items-end gap-2 pt-2">
                {consistency.weekdayDistribution.map((wd) => (
                  <div key={wd.dayIndex} className="flex h-full flex-col items-center justify-end gap-1">
                    <span className="text-[10px] font-bold tabular-nums text-slate-400">
                      {wd.count > 0 ? wd.count : ''}
                    </span>
                    <div className="flex w-full flex-1 items-end justify-center">
                      <div
                        className={`w-full max-w-[26px] rounded-t-lg transition-all ${
                          wd.count > 0
                            ? 'bg-gradient-to-t from-cyan-500 to-emerald-400'
                            : 'bg-slate-200/70 dark:bg-white/[0.06]'
                        }`}
                        style={{ height: `${wd.count > 0 ? Math.max(14, wd.pct) : 8}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-slate-500">{wd.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Adherence to Calendar / Programs */}
            <div className="surface-card p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display flex items-center gap-2 text-sm font-bold">
                    <CalendarCheck2 className="h-4 w-4 text-emerald-500" />
                    Adhérence au calendrier
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {adherence.plannedCount > 0
                      ? `${adherence.completedCount} séance${adherence.completedCount > 1 ? 's' : ''} réalisée${adherence.completedCount > 1 ? 's' : ''} sur ${adherence.plannedCount} prévue${adherence.plannedCount > 1 ? 's' : ''}`
                      : 'Planifie des séances ou active un programme pour suivre ton assiduité.'}
                  </p>
                </div>
                <div className="font-display text-2xl font-bold tabular-nums text-emerald-500">
                  {adherence.adherencePct !== null ? `${adherence.adherencePct}%` : '—'}
                </div>
              </div>
              {adherence.adherencePct !== null && (
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500"
                    style={{ width: `${Math.min(100, adherence.adherencePct)}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Discipline Breakdown Donut (only useful when viewing Global) */}
        {discipline === 'all' && (
          <div className="surface-card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold">Répartition par discipline</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Équilibre entre Street Workout, Running et Rando sur la période.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200/90 bg-slate-100/70 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
                <button
                  type="button"
                  onClick={() => setDonutMode('sessions')}
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                    donutMode === 'sessions'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Séances
                </button>
                <button
                  type="button"
                  onClick={() => setDonutMode('duration')}
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                    donutMode === 'duration'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Temps
                </button>
              </div>
            </div>

            <DisciplineDonutChart items={disciplineBreakdown} mode={donutMode} />
          </div>
        )}
      </section>

      {/* ============================================================ */}
      {/* PHASE 2 — ANALYSE STREET WORKOUT                             */}
      {/* ============================================================ */}
      {showStreetSection && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-6 dark:border-white/[0.08]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-500">
                <Dumbbell className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold">Analyse Street Workout</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Progression par exercice, volume, équilibre musculaire et records personnels.
                </p>
              </div>
            </div>

            {street.totalSessions > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                {street.totalReps > 0 && (
                  <span className="rounded-xl bg-cyan-500/12 px-3 py-1.5 text-cyan-700 dark:text-cyan-300">
                    {street.totalReps.toLocaleString('fr-FR')} reps
                  </span>
                )}
                {street.totalHoldSec > 0 && (
                  <span className="rounded-xl bg-violet-500/12 px-3 py-1.5 text-violet-700 dark:text-violet-300">
                    {formatDuration(street.totalHoldSec)} gainage/hold
                  </span>
                )}
              </div>
            )}
          </div>

          {street.totalSessions === 0 && street.personalRecords.length === 0 ? (
            <div className="surface-card border-dashed p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Aucune séance Street Workout enregistrée pour le moment. Termine une séance pour voir
              tes courbes de force, ton équilibre Push/Pull et tes records.
            </div>
          ) : (
            <>
              {/* Progression chart + Target Hit Rate */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.55fr_1fr]">
                <div className="surface-card space-y-4 p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-display text-base font-bold">Progression par exercice</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Évolution séance par séance sur la période sélectionnée.
                      </p>
                    </div>

                    {street.exerciseOptions.length > 0 && (
                      <select
                        value={activeExerciseId}
                        onChange={(e) => setSelectedExerciseId(e.target.value)}
                        className="input-field max-w-[230px] py-1.5 text-xs font-bold"
                      >
                        {street.exerciseOptions.map((opt) => (
                          <option key={opt.exerciseId} value={opt.exerciseId}>
                            {opt.name} ({opt.sessionsCount})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Metric toggle */}
                  <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200/90 bg-slate-100/70 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
                    {(
                      [
                        { id: 'bestSet', label: 'Meilleure série' },
                        { id: 'totalVolume', label: 'Volume séance' },
                        { id: 'maxWeightKg', label: 'Lest max (+kg)' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setStreetMetric(m.id)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                          streetMetric === m.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-cyan-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <LineTrendChart
                    points={streetChartPoints}
                    color="#22d3ee"
                    formatValue={(v) => {
                      const rounded = Math.round(v);
                      if (streetMetric === 'maxWeightKg') return `+${rounded} kg`;
                      return activeExerciseOption?.unit === 'seconds'
                        ? `${rounded}s`
                        : `${rounded} reps`;
                    }}
                    emptyLabel="Aucune séance Street Workout sur cette période."
                  />
                </div>

                {/* Muscle Balance + Target Hit Rate */}
                <div className="space-y-4">
                  <div className="surface-card p-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display flex items-center gap-2 text-sm font-bold">
                          <Target className="h-4 w-4 text-cyan-500" />
                          Objectif vs Réalisé
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {street.setsWithTarget > 0
                            ? `${street.setsMetTarget} / ${street.setsWithTarget} séries à 100 % ou plus de l'objectif`
                            : 'Aucune série avec objectif sur la période.'}
                        </p>
                      </div>
                      <div className="font-display text-2xl font-bold tabular-nums text-cyan-500">
                        {street.overallTargetHitRatePct !== null
                          ? `${street.overallTargetHitRatePct}%`
                          : '—'}
                      </div>
                    </div>
                    {street.overallTargetHitRatePct !== null && (
                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.07]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                          style={{ width: `${Math.min(100, street.overallTargetHitRatePct)}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="surface-card space-y-3 p-5">
                    <div>
                      <h3 className="font-display text-sm font-bold">Équilibre musculaire</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Répartition des séries validées par famille.
                      </p>
                    </div>
                    <MuscleBalanceRadar items={street.muscleBalance} />
                    {street.pushPullInsight && (
                      <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/8 px-3.5 py-2.5 text-xs font-medium text-cyan-800 dark:text-cyan-200">
                        {street.pushPullInsight}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Personal Records (All-time) */}
              {street.personalRecords.length > 0 && (
                <div className="surface-card p-5">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display flex items-center gap-2 text-base font-bold">
                        <Trophy className="h-4 w-4 text-amber-500" />
                        Records Personnels (PRs — Tout historique)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Tes meilleures performances enregistrées sur chaque exercice.
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-600 dark:text-amber-300">
                      {street.personalRecords.length} exo
                      {street.personalRecords.length > 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {street.personalRecords.map((pr) => (
                      <div
                        key={pr.exerciseId}
                        className="surface-inset flex flex-col justify-between gap-2.5 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-display text-sm font-bold">{pr.exerciseName}</span>
                          {pr.isRecentPr && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                              <Sparkles className="h-2.5 w-2.5" />
                              PR récent
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-xl bg-white/80 p-2 dark:bg-white/[0.04]">
                            <div className="text-[10px] font-bold uppercase text-slate-400">
                              Max série
                            </div>
                            <div className="font-display mt-0.5 text-sm font-bold text-cyan-600 tabular-nums dark:text-cyan-400">
                              {pr.bestSingleSet}
                              {pr.unit === 'seconds' ? 's' : ''}
                            </div>
                            <div className="text-[9px] text-slate-400">
                              {formatShortDayMonth(pr.bestSingleSetDate)}
                            </div>
                          </div>

                          <div className="rounded-xl bg-white/80 p-2 dark:bg-white/[0.04]">
                            <div className="text-[10px] font-bold uppercase text-slate-400">
                              Volume
                            </div>
                            <div className="font-display mt-0.5 text-sm font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                              {pr.bestSessionVolume}
                              {pr.unit === 'seconds' ? 's' : ''}
                            </div>
                            <div className="text-[9px] text-slate-400">
                              {formatShortDayMonth(pr.bestSessionVolumeDate)}
                            </div>
                          </div>

                          <div className="rounded-xl bg-white/80 p-2 dark:bg-white/[0.04]">
                            <div className="text-[10px] font-bold uppercase text-slate-400">
                              Lest max
                            </div>
                            <div className="font-display mt-0.5 text-sm font-bold text-amber-600 tabular-nums dark:text-amber-400">
                              {pr.maxWeightKg > 0 ? `+${pr.maxWeightKg}kg` : '—'}
                            </div>
                            <div className="text-[9px] text-slate-400">
                              {pr.maxWeightDate ? formatShortDayMonth(pr.maxWeightDate) : 'PDC'}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* ============================================================ */}
      {/* PHASE 3 — ANALYSE RUNNING & RANDO                            */}
      {/* ============================================================ */}
      {showOutdoorSection && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 border-t border-slate-200/80 pt-6 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.08]">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  effectiveOutdoorDiscipline === 'rando'
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-emerald-500/15 text-emerald-500'
                }`}
              >
                {effectiveOutdoorDiscipline === 'rando' ? (
                  <Mountain className="h-5 w-5" />
                ) : (
                  <Footprints className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="font-display text-xl font-bold">
                  Analyse {effectiveOutdoorDiscipline === 'rando' ? 'Rando' : 'Running'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Volume hebdo, tendance d&apos;allure, records GPS, splits et fréquence cardiaque.
                </p>
              </div>
            </div>

            {discipline === 'all' && (
              <div className="inline-flex self-start rounded-2xl border border-slate-200/90 bg-white p-1 sm:self-auto dark:border-white/[0.08] dark:bg-[#0d121c]">
                <button
                  type="button"
                  onClick={() => setOutdoorTab('running')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                    effectiveOutdoorDiscipline === 'running'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Footprints className="h-3.5 w-3.5" />
                  Running ({runningData.totalSessions})
                </button>
                <button
                  type="button"
                  onClick={() => setOutdoorTab('rando')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                    effectiveOutdoorDiscipline === 'rando'
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Mountain className="h-3.5 w-3.5" />
                  Rando ({randoData.totalSessions})
                </button>
              </div>
            )}
          </div>

          {outdoor.totalSessions === 0 && !outdoor.records.longestDistance ? (
            <div className="surface-card border-dashed p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Aucune sortie {effectiveOutdoorDiscipline === 'rando' ? 'Rando / Marche' : 'Running'}{' '}
              enregistrée pour le moment. Importe un fichier Strava GPX / FIT ou lance le chrono
              pour débloquer ces graphiques.
            </div>
          ) : (
            <>
              {/* Outdoor Period Summary Mini KPIs */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="surface-inset p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <Route className="h-3.5 w-3.5 text-emerald-500" />
                    Distance
                  </div>
                  <div className="font-display mt-1 text-xl font-bold tabular-nums">
                    {outdoor.totalDistanceKm.toFixed(1)}{' '}
                    <span className="text-xs font-semibold text-slate-500">km</span>
                  </div>
                </div>

                <div className="surface-inset p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <Activity className="h-3.5 w-3.5 text-cyan-500" />
                    Allure moy.
                  </div>
                  <div className="font-display mt-1 text-xl font-bold tabular-nums text-cyan-600 dark:text-cyan-400">
                    {outdoor.avgMovingPaceSecPerKm > 0
                      ? formatPace(outdoor.avgMovingPaceSecPerKm).replace(' /km', '')
                      : '—'}
                    {outdoor.avgMovingPaceSecPerKm > 0 && (
                      <span className="ml-1 text-xs font-semibold text-slate-500">/km</span>
                    )}
                  </div>
                </div>

                <div className="surface-inset p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <Gauge className="h-3.5 w-3.5 text-violet-500" />
                    Vitesse moy.
                  </div>
                  <div className="font-display mt-1 text-xl font-bold tabular-nums">
                    {outdoor.avgMovingSpeedKmh > 0 ? outdoor.avgMovingSpeedKmh.toFixed(1) : '—'}
                    {outdoor.avgMovingSpeedKmh > 0 && (
                      <span className="ml-1 text-xs font-semibold text-slate-500">km/h</span>
                    )}
                  </div>
                </div>

                <div className="surface-inset p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <Mountain className="h-3.5 w-3.5 text-amber-500" />
                    Dénivelé D+
                  </div>
                  <div className="font-display mt-1 text-xl font-bold tabular-nums text-amber-500">
                    {outdoor.totalElevationGainM}{' '}
                    <span className="text-xs font-semibold text-slate-500">m</span>
                  </div>
                </div>
              </div>

              {/* Weekly Volume + Pace/Speed Trend */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="surface-card space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold">Volume hebdomadaire</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Kilomètres et dénivelé positif semaine par semaine.
                      </p>
                    </div>
                    <div className="inline-flex rounded-xl border border-slate-200/90 bg-slate-100/70 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
                      <button
                        type="button"
                        onClick={() => setWeeklyMetric('distance')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                          weeklyMetric === 'distance'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Km
                      </button>
                      <button
                        type="button"
                        onClick={() => setWeeklyMetric('elevation')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                          weeklyMetric === 'elevation'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-amber-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        D+ (m)
                      </button>
                    </div>
                  </div>

                  <WeeklyVolumeBarChart
                    buckets={outdoor.weeklyBuckets}
                    metric={weeklyMetric}
                    accentColor={weeklyMetric === 'elevation' ? '#f59e0b' : outdoorAccent}
                  />
                </div>

                <div className="surface-card space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold">
                        Tendance d&apos;allure &amp; vitesse
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Courbe en pointillés : moyenne glissante (3 sorties).
                      </p>
                    </div>
                    <div className="inline-flex rounded-xl border border-slate-200/90 bg-slate-100/70 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.04]">
                      <button
                        type="button"
                        onClick={() => setPaceMetric('pace')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                          paceMetric === 'pace'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-cyan-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Allure (/km)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaceMetric('speed')}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                          paceMetric === 'speed'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Vitesse (km/h)
                      </button>
                    </div>
                  </div>

                  <LineTrendChart
                    points={outdoorTrendPoints}
                    color={outdoorAccent}
                    secondaryColor="#22d3ee"
                    secondaryLabel="Moy. glissante"
                    invertY={paceMetric === 'pace'}
                    formatValue={(v) =>
                      paceMetric === 'pace'
                        ? formatPace(v).replace(' /km', '')
                        : `${v.toFixed(1)} km/h`
                    }
                    emptyLabel="Enregistre ou importe une sortie sur cette période pour suivre ton allure."
                  />
                </div>
              </div>

              {/* Records + Best Distance Estimates */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
                <div className="surface-card space-y-4 p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display flex items-center gap-2 text-base font-bold">
                      <Trophy className="h-4 w-4 text-amber-500" />
                      Records {effectiveOutdoorDiscipline === 'rando' ? 'Rando' : 'Running'}
                    </h3>
                    <span className="text-[11px] font-semibold text-slate-400">Tout historique</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {outdoor.records.longestDistance && (
                      <div className="surface-inset p-3">
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          Plus longue
                        </div>
                        <div className="font-display mt-1 text-lg font-bold text-emerald-500 tabular-nums">
                          {outdoor.records.longestDistance.km.toFixed(2)} km
                        </div>
                        <div className="truncate text-[10px] text-slate-500">
                          {formatShortDayMonth(outdoor.records.longestDistance.dateStr)} ·{' '}
                          {outdoor.records.longestDistance.workoutName}
                        </div>
                      </div>
                    )}

                    {outdoor.records.longestDuration && (
                      <div className="surface-inset p-3">
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          Durée record
                        </div>
                        <div className="font-display mt-1 text-lg font-bold text-cyan-500 tabular-nums">
                          {formatDuration(outdoor.records.longestDuration.durationSec)}
                        </div>
                        <div className="truncate text-[10px] text-slate-500">
                          {formatShortDayMonth(outdoor.records.longestDuration.dateStr)}
                        </div>
                      </div>
                    )}

                    {outdoor.records.biggestElevation && (
                      <div className="surface-inset p-3">
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          Plus gros D+
                        </div>
                        <div className="font-display mt-1 text-lg font-bold text-amber-500 tabular-nums">
                          +{outdoor.records.biggestElevation.gainM} m
                        </div>
                        <div className="truncate text-[10px] text-slate-500">
                          {formatShortDayMonth(outdoor.records.biggestElevation.dateStr)}
                        </div>
                      </div>
                    )}

                    {outdoor.records.fastestSplitKm && (
                      <div className="surface-inset p-3">
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          Km le + rapide
                        </div>
                        <div className="font-display mt-1 text-lg font-bold text-rose-500 tabular-nums">
                          {formatPace(outdoor.records.fastestSplitKm.paceSecPerKm).replace(
                            ' /km',
                            ''
                          )}
                        </div>
                        <div className="truncate text-[10px] text-slate-500">
                          {formatShortDayMonth(outdoor.records.fastestSplitKm.dateStr)}
                        </div>
                      </div>
                    )}

                    {outdoor.records.maxSpeed && (
                      <div className="surface-inset p-3">
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          Vitesse max
                        </div>
                        <div className="font-display mt-1 text-lg font-bold text-violet-500 tabular-nums">
                          {formatSpeed(outdoor.records.maxSpeed.kmh)}
                        </div>
                        <div className="truncate text-[10px] text-slate-500">
                          {formatShortDayMonth(outdoor.records.maxSpeed.dateStr)}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Estimated Best Distances */}
                  {outdoor.records.bestDistances.length > 0 && (
                    <div className="border-t border-slate-100 pt-3.5 dark:border-white/[0.06]">
                      <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <Award className="h-3.5 w-3.5 text-cyan-500" />
                        Meilleurs chronos estimés (splits)
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {outdoor.records.bestDistances.map((bd) => (
                          <div
                            key={bd.targetKm}
                            className="rounded-xl border border-slate-200/80 bg-white/70 p-2.5 text-center dark:border-white/[0.07] dark:bg-white/[0.03]"
                          >
                            <div className="text-[11px] font-extrabold text-cyan-600 dark:text-cyan-400">
                              {bd.label}
                            </div>
                            <div className="font-display mt-0.5 text-base font-bold tabular-nums">
                              {formatClock(bd.bestTimeSec)}
                            </div>
                            <div className="text-[10px] font-medium text-slate-400">
                              {formatPace(bd.paceSecPerKm)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Split Strategy + Active/Pause Ratio */}
                <div className="space-y-4">
                  <div className="surface-card space-y-3 p-5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display flex items-center gap-2 text-sm font-bold">
                        <Layers className="h-4 w-4 text-cyan-500" />
                        Gestion d&apos;allure (Splits)
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-400">
                        {outdoor.splitStrategy.analyzedCount} sortie
                        {outdoor.splitStrategy.analyzedCount > 1 ? 's' : ''}
                      </span>
                    </div>

                    {outdoor.splitStrategy.analyzedCount === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Importe des fichiers GPX / FIT d&apos;au moins 2 km pour analyser ta
                        régularité d&apos;allure (Negative Split vs dérive).
                      </p>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        {[
                          {
                            label: 'Negative Split (2e moitié plus rapide)',
                            count: outdoor.splitStrategy.negativeSplitCount,
                            barClass: 'bg-emerald-400',
                          },
                          {
                            label: 'Allure régulière (±2 %)',
                            count: outdoor.splitStrategy.evenSplitCount,
                            barClass: 'bg-cyan-400',
                          },
                          {
                            label: 'Ralentissement en fin de sortie',
                            count: outdoor.splitStrategy.positiveSplitCount,
                            barClass: 'bg-amber-400',
                          },
                        ].map((row) => {
                          const pct = Math.round(
                            (row.count / outdoor.splitStrategy.analyzedCount) * 100
                          );
                          return (
                            <div key={row.label} className="space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-slate-600 dark:text-slate-300">
                                  {row.label}
                                </span>
                                <span className="font-bold tabular-nums">
                                  {row.count} ({pct}%)
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.06]">
                                <div
                                  className={`h-full rounded-full ${row.barClass}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="surface-card space-y-3 p-5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display flex items-center gap-2 text-sm font-bold">
                        <PauseCircle className="h-4 w-4 text-amber-500" />
                        Temps actif vs Pauses
                      </h3>
                      <span className="font-display text-lg font-bold tabular-nums text-emerald-500">
                        {outdoor.activeRatioPct}% actif
                      </span>
                    </div>

                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.06]">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                        style={{ width: `${outdoor.activeRatioPct}%` }}
                      />
                      <div
                        className="h-full bg-amber-400/80"
                        style={{ width: `${100 - outdoor.activeRatioPct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-emerald-500" />
                        En mouvement : <strong>{formatDuration(outdoor.totalMovingSec)}</strong>
                      </span>
                      <span>
                        Arrêts : <strong>{formatDuration(outdoor.totalStoppedSec)}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Heart Rate & Aerobic Efficiency Panel */}
              {outdoor.heartRatePoints.length > 0 && (
                <div className="surface-card space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display flex items-center gap-2 text-base font-bold">
                        <Heart className="h-4 w-4 text-rose-500" />
                        Fréquence cardiaque &amp; Efficacité aérobie
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Issu des capteurs cardio présents dans tes fichiers FIT / GPX.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-bold">
                      {outdoor.avgHeartRate && (
                        <span className="rounded-xl bg-rose-500/15 px-3 py-1.5 text-rose-600 dark:text-rose-300">
                          FC moy. {outdoor.avgHeartRate} bpm
                        </span>
                      )}
                      {outdoor.maxHeartRate && (
                        <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                          Pic {outdoor.maxHeartRate} bpm
                        </span>
                      )}
                    </div>
                  </div>

                  <LineTrendChart
                    points={hrChartPoints}
                    color="#f43f5e"
                    formatValue={(v) => `${Math.round(v)} bpm`}
                  />
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* ============================================================ */}
      {/* SINGLE-SESSION DEEP ANALYSIS                                 */}
      {/* ============================================================ */}
      <SessionAnalyzer
        history={history}
        workouts={workouts}
        exerciseMap={exerciseMap}
        selectedSessionId={selectedSessionId}
        onSelectSession={setSelectedSessionId}
        onSaveWorkout={onSaveWorkout}
      />
    </div>
  );
}
