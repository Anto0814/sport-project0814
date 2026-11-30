import {
  Discipline,
  Exercise,
  PlannedWorkout,
  StreetWorkoutCategory,
  WorkoutProgram,
  WorkoutSessionLog,
} from '../types/workout';
import {
  diffDays,
  getTodayStr,
  getWeekdayMondayFirst,
  parseLocalDate,
  resolveDaySummary,
  toLocalDateStr,
  WEEKDAY_NAMES_SHORT,
} from './calendar';
import { STREET_CATEGORIES } from './format';

export type AnalyticsPeriod = '7d' | '30d' | '90d' | '1y' | 'all';
export type AnalyticsDisciplineFilter = 'all' | Discipline;

export function resolveLogDiscipline(log: WorkoutSessionLog): Discipline {
  if (log.discipline === 'rando') return 'rando';
  if (log.discipline === 'running' || Boolean(log.runStats)) return 'running';
  return 'street_workout';
}

export function getPeriodDays(period: AnalyticsPeriod): number | null {
  switch (period) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    case '1y':
      return 365;
    case 'all':
      return null;
  }
}

function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateStr(d);
}

function getMondayOfWeek(dateStr: string): string {
  const wd = getWeekdayMondayFirst(dateStr);
  return addDaysToDateStr(dateStr, -wd);
}

export function formatShortDayMonth(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
  }).format(d);
}

export interface PeriodFilteredLogs {
  current: WorkoutSessionLog[];
  previous: WorkoutSessionLog[];
  startDateStr: string | null;
  endDateStr: string;
}

export function filterLogsByPeriodAndDiscipline(
  history: WorkoutSessionLog[],
  period: AnalyticsPeriod,
  discipline: AnalyticsDisciplineFilter
): PeriodFilteredLogs {
  const todayStr = getTodayStr();
  const days = getPeriodDays(period);

  const byDiscipline =
    discipline === 'all'
      ? history
      : history.filter((log) => resolveLogDiscipline(log) === discipline);

  // Sort chronologically ascending for consistent time-series processing
  const sorted = [...byDiscipline].sort(
    (a, b) => new Date(a.finishedAt).getTime() - new Date(b.finishedAt).getTime()
  );

  if (days === null) {
    return {
      current: sorted,
      previous: [],
      startDateStr: sorted.length > 0 ? toLocalDateStr(new Date(sorted[0].finishedAt)) : null,
      endDateStr: todayStr,
    };
  }

  const startDateStr = addDaysToDateStr(todayStr, -(days - 1));
  const prevEndStr = addDaysToDateStr(startDateStr, -1);
  const prevStartStr = addDaysToDateStr(prevEndStr, -(days - 1));

  const current: WorkoutSessionLog[] = [];
  const previous: WorkoutSessionLog[] = [];

  for (const log of sorted) {
    const logDate = toLocalDateStr(new Date(log.finishedAt));
    if (logDate >= startDateStr && logDate <= todayStr) {
      current.push(log);
    } else if (logDate >= prevStartStr && logDate <= prevEndStr) {
      previous.push(log);
    }
  }

  return {
    current,
    previous,
    startDateStr,
    endDateStr: todayStr,
  };
}

export interface KpiDelta {
  value: number;
  deltaPct: number | null;
}

export interface GlobalKpis {
  sessions: KpiDelta;
  durationSec: KpiDelta;
  distanceKm: KpiDelta;
  elevationGainM: KpiDelta;
  streetSets: KpiDelta;
}

function calcDeltaPct(current: number, previous: number, hasComparison: boolean): number | null {
  if (!hasComparison) return null;
  if (previous <= 0) {
    return current > 0 ? 100 : null;
  }
  return Math.round(((current - previous) / previous) * 100);
}

function aggregateBasicMetrics(logs: WorkoutSessionLog[]) {
  let durationSec = 0;
  let distanceKm = 0;
  let elevationGainM = 0;
  let streetSets = 0;

  for (const log of logs) {
    const disc = resolveLogDiscipline(log);
    durationSec += log.durationSec || 0;
    if (log.runStats) {
      distanceKm += log.runStats.distanceKm || 0;
      elevationGainM += log.runStats.elevationGainM || 0;
    }
    if (disc === 'street_workout') {
      streetSets += log.totalSetsCompleted || 0;
    }
  }

  return {
    sessions: logs.length,
    durationSec,
    distanceKm,
    elevationGainM,
    streetSets,
  };
}

export function computeGlobalKpis(
  current: WorkoutSessionLog[],
  previous: WorkoutSessionLog[],
  hasComparison: boolean
): GlobalKpis {
  const c = aggregateBasicMetrics(current);
  const p = aggregateBasicMetrics(previous);

  return {
    sessions: {
      value: c.sessions,
      deltaPct: calcDeltaPct(c.sessions, p.sessions, hasComparison),
    },
    durationSec: {
      value: c.durationSec,
      deltaPct: calcDeltaPct(c.durationSec, p.durationSec, hasComparison),
    },
    distanceKm: {
      value: c.distanceKm,
      deltaPct: calcDeltaPct(c.distanceKm, p.distanceKm, hasComparison),
    },
    elevationGainM: {
      value: c.elevationGainM,
      deltaPct: calcDeltaPct(c.elevationGainM, p.elevationGainM, hasComparison),
    },
    streetSets: {
      value: c.streetSets,
      deltaPct: calcDeltaPct(c.streetSets, p.streetSets, hasComparison),
    },
  };
}

export interface HeatmapCell {
  dateStr: string;
  count: number;
  durationSec: number;
  distanceKm: number;
  dominantDiscipline: Discipline | null;
  level: 0 | 1 | 2 | 3 | 4;
  isFuture: boolean;
  workoutNames: string[];
}

export interface HeatmapData {
  weeks: HeatmapCell[][];
  monthLabels: { weekIndex: number; label: string }[];
  totalActiveDays: number;
}

export function buildActivityHeatmap(
  history: WorkoutSessionLog[],
  discipline: AnalyticsDisciplineFilter,
  weeksCount = 16
): HeatmapData {
  const todayStr = getTodayStr();
  const currentMonday = getMondayOfWeek(todayStr);
  const firstMonday = addDaysToDateStr(currentMonday, -(weeksCount - 1) * 7);

  const byDate = new Map<string, WorkoutSessionLog[]>();
  for (const log of history) {
    if (discipline !== 'all' && resolveLogDiscipline(log) !== discipline) continue;
    const dStr = toLocalDateStr(new Date(log.finishedAt));
    if (dStr < firstMonday || dStr > todayStr) continue;
    const existing = byDate.get(dStr);
    if (existing) existing.push(log);
    else byDate.set(dStr, [log]);
  }

  const weeks: HeatmapCell[][] = [];
  const monthLabels: { weekIndex: number; label: string }[] = [];
  let lastMonth = -1;
  let totalActiveDays = 0;

  for (let w = 0; w < weeksCount; w++) {
    const weekCells: HeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = addDaysToDateStr(firstMonday, w * 7 + d);
      const parsed = parseLocalDate(dateStr);
      if (d === 0) {
        const m = parsed.getMonth();
        if (m !== lastMonth) {
          lastMonth = m;
          const label = new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(parsed);
          monthLabels.push({ weekIndex: w, label });
        }
      }

      const isFuture = dateStr > todayStr;
      const dayLogs = byDate.get(dateStr) ?? [];
      const count = dayLogs.length;

      let durationSec = 0;
      let distanceKm = 0;
      const discDur: Record<Discipline, number> = {
        street_workout: 0,
        running: 0,
        rando: 0,
      };

      for (const l of dayLogs) {
        const lDisc = resolveLogDiscipline(l);
        const dur = Math.max(60, l.durationSec || 0);
        durationSec += l.durationSec || 0;
        distanceKm += l.runStats?.distanceKm || 0;
        discDur[lDisc] += dur;
      }

      let dominantDiscipline: Discipline | null = null;
      if (count > 0) {
        totalActiveDays++;
        dominantDiscipline = (['street_workout', 'running', 'rando'] as Discipline[]).reduce(
          (best, cand) => (discDur[cand] > discDur[best] ? cand : best),
          'street_workout' as Discipline
        );
      }

      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (count > 0) {
        if (durationSec >= 5400 || count >= 2) level = 4;
        else if (durationSec >= 3300) level = 3;
        else if (durationSec >= 1800) level = 2;
        else level = 1;
      }

      weekCells.push({
        dateStr,
        count,
        durationSec,
        distanceKm,
        dominantDiscipline,
        level,
        isFuture,
        workoutNames: dayLogs.map((l) => l.workoutName),
      });
    }
    weeks.push(weekCells);
  }

  return { weeks, monthLabels, totalActiveDays };
}

export interface ConsistencyMetrics {
  currentWeekStreak: number;
  bestWeekStreak: number;
  activeDaysInPeriod: number;
  avgSessionsPerActiveWeek: number;
  weekdayDistribution: { dayIndex: number; label: string; count: number; pct: number }[];
  favoriteDayLabel: string | null;
}

export function computeConsistencyMetrics(
  allHistory: WorkoutSessionLog[],
  periodLogs: WorkoutSessionLog[],
  discipline: AnalyticsDisciplineFilter
): ConsistencyMetrics {
  const relevantAll =
    discipline === 'all'
      ? allHistory
      : allHistory.filter((l) => resolveLogDiscipline(l) === discipline);

  // Weekly streaks across full relevant history
  const activeWeekMondays = new Set<string>();
  for (const log of relevantAll) {
    const dStr = toLocalDateStr(new Date(log.finishedAt));
    activeWeekMondays.add(getMondayOfWeek(dStr));
  }

  const todayMonday = getMondayOfWeek(getTodayStr());
  const prevMonday = addDaysToDateStr(todayMonday, -7);

  let currentWeekStreak = 0;
  let cursor = activeWeekMondays.has(todayMonday)
    ? todayMonday
    : activeWeekMondays.has(prevMonday)
      ? prevMonday
      : null;

  while (cursor && activeWeekMondays.has(cursor)) {
    currentWeekStreak++;
    cursor = addDaysToDateStr(cursor, -7);
  }

  const sortedMondays = Array.from(activeWeekMondays).sort();
  let bestWeekStreak = 0;
  let run = 0;
  for (let i = 0; i < sortedMondays.length; i++) {
    if (i === 0 || diffDays(sortedMondays[i - 1], sortedMondays[i]) === 7) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestWeekStreak) bestWeekStreak = run;
  }

  // Period metrics
  const periodDays = new Set<string>();
  const periodWeeks = new Set<string>();
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];

  for (const log of periodLogs) {
    const dStr = toLocalDateStr(new Date(log.finishedAt));
    periodDays.add(dStr);
    periodWeeks.add(getMondayOfWeek(dStr));
    weekdayCounts[getWeekdayMondayFirst(dStr)]++;
  }

  const maxWd = Math.max(1, ...weekdayCounts);
  const weekdayDistribution = WEEKDAY_NAMES_SHORT.map((label, idx) => ({
    dayIndex: idx,
    label,
    count: weekdayCounts[idx],
    pct: Math.round((weekdayCounts[idx] / maxWd) * 100),
  }));

  let favoriteDayLabel: string | null = null;
  if (periodLogs.length > 0) {
    const bestIdx = weekdayCounts.reduce(
      (best, val, idx) => (val > weekdayCounts[best] ? idx : best),
      0
    );
    if (weekdayCounts[bestIdx] > 0) {
      favoriteDayLabel = WEEKDAY_NAMES_SHORT[bestIdx];
    }
  }

  const avgSessionsPerActiveWeek =
    periodWeeks.size > 0 ? Number((periodLogs.length / periodWeeks.size).toFixed(1)) : 0;

  return {
    currentWeekStreak,
    bestWeekStreak,
    activeDaysInPeriod: periodDays.size,
    avgSessionsPerActiveWeek,
    weekdayDistribution,
    favoriteDayLabel,
  };
}

export interface DisciplineBreakdownItem {
  discipline: Discipline;
  sessions: number;
  durationSec: number;
  pctSessions: number;
  pctDuration: number;
}

export function computeDisciplineBreakdown(
  logs: WorkoutSessionLog[]
): DisciplineBreakdownItem[] {
  const counts: Record<Discipline, { sessions: number; durationSec: number }> = {
    street_workout: { sessions: 0, durationSec: 0 },
    running: { sessions: 0, durationSec: 0 },
    rando: { sessions: 0, durationSec: 0 },
  };

  let totalSessions = 0;
  let totalDuration = 0;

  for (const log of logs) {
    const d = resolveLogDiscipline(log);
    counts[d].sessions++;
    counts[d].durationSec += log.durationSec || 0;
    totalSessions++;
    totalDuration += log.durationSec || 0;
  }

  return (['street_workout', 'running', 'rando'] as Discipline[]).map((discipline) => ({
    discipline,
    sessions: counts[discipline].sessions,
    durationSec: counts[discipline].durationSec,
    pctSessions: totalSessions > 0 ? Math.round((counts[discipline].sessions / totalSessions) * 100) : 0,
    pctDuration: totalDuration > 0 ? Math.round((counts[discipline].durationSec / totalDuration) * 100) : 0,
  }));
}

export interface ScheduleAdherence {
  plannedCount: number;
  completedCount: number;
  adherencePct: number | null;
}

export function computeScheduleAdherence(
  history: WorkoutSessionLog[],
  plannedWorkouts: PlannedWorkout[],
  programs: WorkoutProgram[],
  period: AnalyticsPeriod,
  discipline: AnalyticsDisciplineFilter
): ScheduleAdherence {
  const todayStr = getTodayStr();
  const days = getPeriodDays(period);

  // Determine start date (capped to 180 days max for 'all' to keep computation instant)
  let startStr: string;
  if (days !== null) {
    startStr = addDaysToDateStr(todayStr, -(days - 1));
  } else {
    const candidates: string[] = [];
    for (const p of programs) {
      if (p.isActive && p.startDate) candidates.push(p.startDate);
    }
    for (const pw of plannedWorkouts) {
      if (pw.date) candidates.push(pw.date);
    }
    if (candidates.length === 0) {
      return { plannedCount: 0, completedCount: 0, adherencePct: null };
    }
    candidates.sort();
    const earliest = candidates[0];
    const maxLookback = addDaysToDateStr(todayStr, -180);
    startStr = earliest > maxLookback ? earliest : maxLookback;
  }

  if (startStr > todayStr) {
    return { plannedCount: 0, completedCount: 0, adherencePct: null };
  }

  const filteredHistory =
    discipline === 'all'
      ? history
      : history.filter((l) => resolveLogDiscipline(l) === discipline);

  const totalSpan = Math.min(366, diffDays(startStr, todayStr) + 1);
  let plannedCount = 0;
  let completedCount = 0;

  for (let i = 0; i < totalSpan; i++) {
    const dateStr = addDaysToDateStr(startStr, i);
    const summary = resolveDaySummary(dateStr, filteredHistory, plannedWorkouts, programs);
    const scheduled =
      discipline === 'all'
        ? summary.scheduledItems
        : summary.scheduledItems.filter((item) => item.workout.discipline === discipline);

    if (scheduled.length > 0) {
      plannedCount += scheduled.length;
      completedCount += Math.min(scheduled.length, summary.completedLogs.length);
    }
  }

  return {
    plannedCount,
    completedCount,
    adherencePct: plannedCount > 0 ? Math.round((completedCount / plannedCount) * 100) : null,
  };
}

// ============================================================
// PHASE 2 — STREET WORKOUT ANALYTICS
// ============================================================

export interface StreetExerciseOption {
  exerciseId: string;
  name: string;
  unit: 'reps' | 'seconds';
  sessionsCount: number;
}

export interface StreetProgressionPoint {
  logId: string;
  dateStr: string;
  label: string;
  workoutName: string;
  bestSet: number;
  totalVolume: number;
  maxWeightKg: number;
  weightedVolume: number;
  targetHitRatePct: number;
}

export interface StreetPersonalRecord {
  exerciseId: string;
  exerciseName: string;
  unit: 'reps' | 'seconds';
  bestSingleSet: number;
  bestSingleSetDate: string;
  maxWeightKg: number;
  maxWeightDate: string | null;
  bestSessionVolume: number;
  bestSessionVolumeDate: string;
  isRecentPr: boolean;
}

export interface MuscleBalanceItem {
  category: StreetWorkoutCategory;
  setsCount: number;
  pct: number;
}

export interface StreetAnalyticsResult {
  totalSessions: number;
  totalSets: number;
  totalReps: number;
  totalHoldSec: number;
  overallTargetHitRatePct: number | null;
  setsMetTarget: number;
  setsWithTarget: number;
  exerciseOptions: StreetExerciseOption[];
  progressionByExercise: Record<string, StreetProgressionPoint[]>;
  muscleBalance: MuscleBalanceItem[];
  pushPullInsight: string | null;
  personalRecords: StreetPersonalRecord[];
}

function inferStreetCategory(
  exerciseId: string,
  exerciseName: string,
  exerciseMap: Map<string, Exercise>
): StreetWorkoutCategory {
  const fromMap = exerciseMap.get(exerciseId);
  if (fromMap && STREET_CATEGORIES.includes(fromMap.category as StreetWorkoutCategory)) {
    return fromMap.category as StreetWorkoutCategory;
  }
  const lower = exerciseName.toLowerCase();
  if (/(traction|pull|row|australien|front lever)/.test(lower)) return 'pull';
  if (/(pompe|dip|push|handstand|hspu|planche)/.test(lower)) return 'push';
  if (/(squat|pistol|fente|jambe|mollet|leg)/.test(lower)) return 'legs';
  if (/(gainage|abdo|l-sit|hollow|dragon|core|planche abdo|relevé)/.test(lower)) return 'core';
  if (/(muscle-up|muscle up|human flag|drapeau|back lever|skill)/.test(lower)) return 'skill';
  return 'full';
}

export function computeStreetAnalytics(
  periodLogs: WorkoutSessionLog[],
  allHistory: WorkoutSessionLog[],
  exerciseMap: Map<string, Exercise>
): StreetAnalyticsResult {
  const streetLogs = periodLogs.filter((l) => resolveLogDiscipline(l) === 'street_workout');
  const allStreetLogs = allHistory
    .filter((l) => resolveLogDiscipline(l) === 'street_workout')
    .sort((a, b) => new Date(a.finishedAt).getTime() - new Date(b.finishedAt).getTime());

  let totalSets = 0;
  let totalReps = 0;
  let totalHoldSec = 0;
  let setsMetTarget = 0;
  let setsWithTarget = 0;
  let ratioSum = 0;

  const muscleCounts: Record<StreetWorkoutCategory, number> = {
    push: 0,
    pull: 0,
    skill: 0,
    core: 0,
    legs: 0,
    full: 0,
  };

  const optionMap = new Map<string, StreetExerciseOption>();
  const progressionByExercise: Record<string, StreetProgressionPoint[]> = {};

  for (const log of streetLogs) {
    const dateStr = toLocalDateStr(new Date(log.finishedAt));
    const label = formatShortDayMonth(dateStr);

    // Aggregate per exerciseId within the same session (in case an exercise appears twice)
    const perSessionEx = new Map<
      string,
      {
        name: string;
        unit: 'reps' | 'seconds';
        bestSet: number;
        totalVolume: number;
        maxWeightKg: number;
        weightedVolume: number;
        ratioSum: number;
        ratioCount: number;
      }
    >();

    for (const ex of log.exercises) {
      const completedSets = ex.sets.filter((s) => s.completed);
      if (completedSets.length === 0) continue;

      const cat = inferStreetCategory(ex.exerciseId, ex.exerciseName, exerciseMap);
      muscleCounts[cat] += completedSets.length;
      totalSets += completedSets.length;

      const key = ex.exerciseId || ex.exerciseName;
      const baseName = exerciseMap.get(ex.exerciseId)?.name ?? ex.exerciseName;

      let agg = perSessionEx.get(key);
      if (!agg) {
        agg = {
          name: baseName,
          unit: ex.unit,
          bestSet: 0,
          totalVolume: 0,
          maxWeightKg: 0,
          weightedVolume: 0,
          ratioSum: 0,
          ratioCount: 0,
        };
        perSessionEx.set(key, agg);
      }

      for (const s of completedSets) {
        const val = Math.max(0, s.actual || 0);
        const w = Math.max(0, s.weightKg || 0);
        if (ex.unit === 'seconds') totalHoldSec += val;
        else totalReps += val;

        if (val > agg.bestSet) agg.bestSet = val;
        agg.totalVolume += val;
        if (w > agg.maxWeightKg) agg.maxWeightKg = w;
        agg.weightedVolume += val * w;

        if (s.target > 0) {
          setsWithTarget++;
          const ratio = Math.min(1.5, val / s.target);
          ratioSum += ratio;
          agg.ratioSum += ratio;
          agg.ratioCount++;
          if (val >= s.target) setsMetTarget++;
        }
      }
    }

    for (const [exKey, agg] of perSessionEx.entries()) {
      const existingOpt = optionMap.get(exKey);
      if (existingOpt) {
        existingOpt.sessionsCount++;
      } else {
        optionMap.set(exKey, {
          exerciseId: exKey,
          name: agg.name,
          unit: agg.unit,
          sessionsCount: 1,
        });
      }

      if (!progressionByExercise[exKey]) {
        progressionByExercise[exKey] = [];
      }
      progressionByExercise[exKey].push({
        logId: log.id,
        dateStr,
        label,
        workoutName: log.workoutName,
        bestSet: agg.bestSet,
        totalVolume: agg.totalVolume,
        maxWeightKg: agg.maxWeightKg,
        weightedVolume: Math.round(agg.weightedVolume),
        targetHitRatePct:
          agg.ratioCount > 0 ? Math.round((agg.ratioSum / agg.ratioCount) * 100) : 100,
      });
    }
  }

  const exerciseOptions = Array.from(optionMap.values()).sort(
    (a, b) => b.sessionsCount - a.sessionsCount || a.name.localeCompare(b.name, 'fr')
  );

  // Muscle balance
  const totalMuscleSets = Object.values(muscleCounts).reduce((a, b) => a + b, 0);
  const muscleBalance: MuscleBalanceItem[] = STREET_CATEGORIES.map((category) => ({
    category,
    setsCount: muscleCounts[category],
    pct: totalMuscleSets > 0 ? Math.round((muscleCounts[category] / totalMuscleSets) * 100) : 0,
  }));

  // Push / Pull balance insight
  let pushPullInsight: string | null = null;
  const pushPullTotal = muscleCounts.push + muscleCounts.pull;
  if (pushPullTotal >= 6) {
    const pushShare = Math.round((muscleCounts.push / pushPullTotal) * 100);
    const pullShare = 100 - pushShare;
    if (pushShare >= 65) {
      pushPullInsight = `Dominance Push (${pushShare} % Push / ${pullShare} % Pull) : pense à ajouter un peu de tirage (tractions, rowing) pour équilibrer les épaules.`;
    } else if (pullShare >= 65) {
      pushPullInsight = `Dominance Pull (${pullShare} % Pull / ${pushShare} % Push) : tu peux équilibrer avec davantage de poussée (pompes, dips).`;
    } else {
      pushPullInsight = `Super équilibre Push / Pull (${pushShare} % / ${pullShare} %) sur la période.`;
    }
  }

  // All-time Personal Records (using allStreetLogs so PRs are true records!)
  const recentCutoffStr = addDaysToDateStr(getTodayStr(), -14);
  const prMap = new Map<string, StreetPersonalRecord>();

  for (const log of allStreetLogs) {
    const dateStr = toLocalDateStr(new Date(log.finishedAt));

    const sessionVolByEx = new Map<string, number>();
    for (const ex of log.exercises) {
      const done = ex.sets.filter((s) => s.completed);
      if (done.length === 0) continue;
      const key = ex.exerciseId || ex.exerciseName;
      const vol = done.reduce((acc, s) => acc + Math.max(0, s.actual || 0), 0);
      sessionVolByEx.set(key, (sessionVolByEx.get(key) ?? 0) + vol);
    }

    for (const ex of log.exercises) {
      const done = ex.sets.filter((s) => s.completed);
      if (done.length === 0) continue;

      const key = ex.exerciseId || ex.exerciseName;
      const baseName = exerciseMap.get(ex.exerciseId)?.name ?? ex.exerciseName;
      const sessionVol = sessionVolByEx.get(key) ?? 0;

      let pr = prMap.get(key);
      if (!pr) {
        pr = {
          exerciseId: key,
          exerciseName: baseName,
          unit: ex.unit,
          bestSingleSet: 0,
          bestSingleSetDate: dateStr,
          maxWeightKg: 0,
          maxWeightDate: null,
          bestSessionVolume: 0,
          bestSessionVolumeDate: dateStr,
          isRecentPr: false,
        };
        prMap.set(key, pr);
      }

      for (const s of done) {
        const val = Math.max(0, s.actual || 0);
        const w = Math.max(0, s.weightKg || 0);
        if (val > pr.bestSingleSet) {
          pr.bestSingleSet = val;
          pr.bestSingleSetDate = dateStr;
        }
        if (w > pr.maxWeightKg) {
          pr.maxWeightKg = w;
          pr.maxWeightDate = dateStr;
        }
      }

      if (sessionVol > pr.bestSessionVolume) {
        pr.bestSessionVolume = sessionVol;
        pr.bestSessionVolumeDate = dateStr;
      }
    }
  }

  const personalRecords = Array.from(prMap.values())
    .map((pr) => ({
      ...pr,
      isRecentPr:
        pr.bestSingleSetDate >= recentCutoffStr ||
        (pr.maxWeightDate !== null && pr.maxWeightDate >= recentCutoffStr) ||
        pr.bestSessionVolumeDate >= recentCutoffStr,
    }))
    .sort((a, b) => Number(b.isRecentPr) - Number(a.isRecentPr) || b.bestSessionVolume - a.bestSessionVolume);

  return {
    totalSessions: streetLogs.length,
    totalSets,
    totalReps,
    totalHoldSec,
    overallTargetHitRatePct:
      setsWithTarget > 0 ? Math.round((ratioSum / setsWithTarget) * 100) : null,
    setsMetTarget,
    setsWithTarget,
    exerciseOptions,
    progressionByExercise,
    muscleBalance,
    pushPullInsight,
    personalRecords,
  };
}

// ============================================================
// PHASE 3 — RUNNING & RANDO ANALYTICS
// ============================================================

export interface OutdoorWeeklyBucket {
  weekStartStr: string;
  label: string;
  distanceKm: number;
  elevationGainM: number;
  sessionsCount: number;
  avgPaceSecPerKm: number;
}

export interface OutdoorPacePoint {
  logId: string;
  dateStr: string;
  label: string;
  workoutName: string;
  distanceKm: number;
  paceSecPerKm: number;
  movingAvgPaceSecPerKm: number;
  speedKmh: number;
  movingAvgSpeedKmh: number;
  elevationGainM: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  efficiencyIndex?: number; // meters per minute per bpm (higher = better)
}

export interface DistanceBestEstimate {
  targetKm: number;
  label: string;
  bestTimeSec: number;
  paceSecPerKm: number;
  dateStr: string;
  workoutName: string;
}

export interface OutdoorRecords {
  longestDistance: { km: number; dateStr: string; workoutName: string } | null;
  longestDuration: { durationSec: number; dateStr: string; workoutName: string } | null;
  biggestElevation: { gainM: number; dateStr: string; workoutName: string } | null;
  fastestSplitKm: { paceSecPerKm: number; dateStr: string; workoutName: string } | null;
  maxSpeed: { kmh: number; dateStr: string; workoutName: string } | null;
  bestDistances: DistanceBestEstimate[];
}

export interface OutdoorSplitStrategy {
  analyzedCount: number;
  negativeSplitCount: number;
  evenSplitCount: number;
  positiveSplitCount: number;
}

export interface OutdoorAnalyticsResult {
  discipline: 'running' | 'rando';
  totalSessions: number;
  totalDistanceKm: number;
  totalElevationGainM: number;
  totalMovingSec: number;
  totalStoppedSec: number;
  activeRatioPct: number;
  avgMovingPaceSecPerKm: number;
  avgMovingSpeedKmh: number;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  weeklyBuckets: OutdoorWeeklyBucket[];
  paceTrend: OutdoorPacePoint[];
  heartRatePoints: OutdoorPacePoint[];
  records: OutdoorRecords;
  splitStrategy: OutdoorSplitStrategy;
}

/**
 * Estimates fastest time for a target distance (e.g. 1km, 3km, 5km, 10km)
 * from a single session's splits using a sliding window across contiguous splits.
 */
function findBestDistanceTimeInLog(
  log: WorkoutSessionLog,
  targetKm: number
): number | null {
  const stats = log.runStats;
  if (!stats || stats.distanceKm < targetKm * 0.98) return null;

  const splits = stats.splits;
  if (splits.length > 0) {
    let bestSec = Infinity;
    for (let i = 0; i < splits.length; i++) {
      let accDist = 0;
      let accTime = 0;
      for (let j = i; j < splits.length; j++) {
        const s = splits[j];
        if (s.distanceKm <= 0 || s.movingTimeSec <= 0) continue;
        if (accDist + s.distanceKm >= targetKm) {
          const needed = targetKm - accDist;
          const fraction = needed / s.distanceKm;
          const candidate = accTime + s.movingTimeSec * fraction;
          if (candidate > 0 && candidate < bestSec) {
            bestSec = candidate;
          }
          break;
        }
        accDist += s.distanceKm;
        accTime += s.movingTimeSec;
      }
    }
    if (Number.isFinite(bestSec)) {
      return Math.round(bestSec);
    }
  }

  // Fallback if no splits (e.g. manual run log)
  if (stats.distanceKm >= targetKm && stats.movingDurationSec > 0) {
    return Math.round((stats.movingDurationSec / stats.distanceKm) * targetKm);
  }
  return null;
}

export function computeOutdoorAnalytics(
  periodLogs: WorkoutSessionLog[],
  allHistory: WorkoutSessionLog[],
  targetDiscipline: 'running' | 'rando'
): OutdoorAnalyticsResult {
  const logs = periodLogs.filter(
    (l) => resolveLogDiscipline(l) === targetDiscipline && Boolean(l.runStats)
  );
  const allLogs = allHistory
    .filter((l) => resolveLogDiscipline(l) === targetDiscipline && Boolean(l.runStats))
    .sort((a, b) => new Date(a.finishedAt).getTime() - new Date(b.finishedAt).getTime());

  let totalDistanceKm = 0;
  let totalElevationGainM = 0;
  let totalMovingSec = 0;
  let totalStoppedSec = 0;
  let hrWeightedSum = 0;
  let hrDurationSum = 0;
  let maxHeartRate = 0;

  // Weekly buckets
  const weekMap = new Map<
    string,
    { distanceKm: number; elevationGainM: number; sessionsCount: number; movingSec: number }
  >();

  // Split strategy
  let analyzedCount = 0;
  let negativeSplitCount = 0;
  let evenSplitCount = 0;
  let positiveSplitCount = 0;

  const rawPoints: Omit<OutdoorPacePoint, 'movingAvgPaceSecPerKm' | 'movingAvgSpeedKmh'>[] = [];

  for (const log of logs) {
    const stats = log.runStats!;
    const dateStr = toLocalDateStr(new Date(log.finishedAt));
    const weekStartStr = getMondayOfWeek(dateStr);

    totalDistanceKm += stats.distanceKm || 0;
    totalElevationGainM += stats.elevationGainM || 0;
    totalMovingSec += stats.movingDurationSec || 0;
    totalStoppedSec += stats.stoppedDurationSec || 0;

    if (stats.avgHeartRate && stats.avgHeartRate > 0) {
      const weight = Math.max(60, stats.movingDurationSec || log.durationSec || 60);
      hrWeightedSum += stats.avgHeartRate * weight;
      hrDurationSum += weight;
    }
    if (stats.maxHeartRate && stats.maxHeartRate > maxHeartRate) {
      maxHeartRate = stats.maxHeartRate;
    }

    const bucket = weekMap.get(weekStartStr) ?? {
      distanceKm: 0,
      elevationGainM: 0,
      sessionsCount: 0,
      movingSec: 0,
    };
    bucket.distanceKm += stats.distanceKm || 0;
    bucket.elevationGainM += stats.elevationGainM || 0;
    bucket.sessionsCount++;
    bucket.movingSec += stats.movingDurationSec || 0;
    weekMap.set(weekStartStr, bucket);

    // Split strategy analysis (requires >= 2 full/meaningful splits)
    const validSplits = stats.splits.filter((s) => s.distanceKm >= 0.4 && s.paceSecPerKm > 0);
    if (validSplits.length >= 2) {
      const mid = Math.floor(validSplits.length / 2);
      const firstHalf = validSplits.slice(0, mid);
      const secondHalf = validSplits.slice(mid);
      const firstDist = firstHalf.reduce((a, b) => a + b.distanceKm, 0);
      const firstTime = firstHalf.reduce((a, b) => a + b.movingTimeSec, 0);
      const secondDist = secondHalf.reduce((a, b) => a + b.distanceKm, 0);
      const secondTime = secondHalf.reduce((a, b) => a + b.movingTimeSec, 0);

      if (firstDist > 0 && secondDist > 0) {
        const pace1 = firstTime / firstDist;
        const pace2 = secondTime / secondDist;
        const diffRatio = (pace2 - pace1) / pace1;
        analyzedCount++;
        if (diffRatio <= -0.02) {
          negativeSplitCount++;
        } else if (diffRatio >= 0.02) {
          positiveSplitCount++;
        } else {
          evenSplitCount++;
        }
      }
    }

    if (stats.avgMovingPaceSecPerKm > 0 && stats.avgMovingSpeedKmh > 0) {
      const metersPerMin = (stats.avgMovingSpeedKmh * 1000) / 60;
      const efficiencyIndex =
        stats.avgHeartRate && stats.avgHeartRate > 0
          ? Number((metersPerMin / stats.avgHeartRate).toFixed(2))
          : undefined;

      rawPoints.push({
        logId: log.id,
        dateStr,
        label: formatShortDayMonth(dateStr),
        workoutName: log.workoutName,
        distanceKm: Number(stats.distanceKm.toFixed(2)),
        paceSecPerKm: Math.round(stats.avgMovingPaceSecPerKm),
        speedKmh: Number(stats.avgMovingSpeedKmh.toFixed(2)),
        elevationGainM: Math.round(stats.elevationGainM || 0),
        avgHeartRate: stats.avgHeartRate,
        maxHeartRate: stats.maxHeartRate,
        efficiencyIndex,
      });
    }
  }

  // Rolling 3-session moving average for smooth trend line
  const paceTrend: OutdoorPacePoint[] = rawPoints.map((pt, idx) => {
    const start = Math.max(0, idx - 2);
    const windowPts = rawPoints.slice(start, idx + 1);
    const avgPace = Math.round(
      windowPts.reduce((acc, p) => acc + p.paceSecPerKm, 0) / windowPts.length
    );
    const avgSpeed = Number(
      (windowPts.reduce((acc, p) => acc + p.speedKmh, 0) / windowPts.length).toFixed(2)
    );
    return {
      ...pt,
      movingAvgPaceSecPerKm: avgPace,
      movingAvgSpeedKmh: avgSpeed,
    };
  });

  const heartRatePoints = paceTrend.filter((p) => p.avgHeartRate && p.avgHeartRate > 0);

  const weeklyBuckets: OutdoorWeeklyBucket[] = Array.from(weekMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStartStr, b]) => ({
      weekStartStr,
      label: formatShortDayMonth(weekStartStr),
      distanceKm: Number(b.distanceKm.toFixed(2)),
      elevationGainM: Math.round(b.elevationGainM),
      sessionsCount: b.sessionsCount,
      avgPaceSecPerKm: b.distanceKm > 0 ? Math.round(b.movingSec / b.distanceKm) : 0,
    }));

  // All-time records for this discipline
  let longestDistance: OutdoorRecords['longestDistance'] = null;
  let longestDuration: OutdoorRecords['longestDuration'] = null;
  let biggestElevation: OutdoorRecords['biggestElevation'] = null;
  let fastestSplitKm: OutdoorRecords['fastestSplitKm'] = null;
  let maxSpeed: OutdoorRecords['maxSpeed'] = null;

  const targetDistances =
    targetDiscipline === 'running'
      ? [
          { km: 1, label: '1 km' },
          { km: 3, label: '3 km' },
          { km: 5, label: '5 km' },
          { km: 10, label: '10 km' },
        ]
      : [
          { km: 1, label: '1 km' },
          { km: 3, label: '3 km' },
          { km: 5, label: '5 km' },
          { km: 10, label: '10 km' },
        ];

  const bestDistMap = new Map<number, DistanceBestEstimate>();

  for (const log of allLogs) {
    const stats = log.runStats!;
    const dateStr = toLocalDateStr(new Date(log.finishedAt));

    if (!longestDistance || stats.distanceKm > longestDistance.km) {
      longestDistance = {
        km: Number(stats.distanceKm.toFixed(2)),
        dateStr,
        workoutName: log.workoutName,
      };
    }

    const dur = stats.movingDurationSec || log.durationSec || 0;
    if (dur > 0 && (!longestDuration || dur > longestDuration.durationSec)) {
      longestDuration = {
        durationSec: dur,
        dateStr,
        workoutName: log.workoutName,
      };
    }

    if (
      stats.elevationGainM &&
      stats.elevationGainM > 0 &&
      (!biggestElevation || stats.elevationGainM > biggestElevation.gainM)
    ) {
      biggestElevation = {
        gainM: Math.round(stats.elevationGainM),
        dateStr,
        workoutName: log.workoutName,
      };
    }

    if (
      stats.maxSpeedKmh &&
      stats.maxSpeedKmh > 0 &&
      (!maxSpeed || stats.maxSpeedKmh > maxSpeed.kmh)
    ) {
      maxSpeed = {
        kmh: Number(stats.maxSpeedKmh.toFixed(1)),
        dateStr,
        workoutName: log.workoutName,
      };
    }

    for (const s of stats.splits) {
      if (s.distanceKm >= 0.95 && s.paceSecPerKm > 0) {
        if (!fastestSplitKm || s.paceSecPerKm < fastestSplitKm.paceSecPerKm) {
          fastestSplitKm = {
            paceSecPerKm: Math.round(s.paceSecPerKm),
            dateStr,
            workoutName: log.workoutName,
          };
        }
      }
    }

    for (const td of targetDistances) {
      const timeSec = findBestDistanceTimeInLog(log, td.km);
      if (timeSec && timeSec > 0) {
        const existing = bestDistMap.get(td.km);
        if (!existing || timeSec < existing.bestTimeSec) {
          bestDistMap.set(td.km, {
            targetKm: td.km,
            label: td.label,
            bestTimeSec: timeSec,
            paceSecPerKm: Math.round(timeSec / td.km),
            dateStr,
            workoutName: log.workoutName,
          });
        }
      }
    }
  }

  const totalElapsed = totalMovingSec + totalStoppedSec;
  const activeRatioPct =
    totalElapsed > 0 ? Math.round((totalMovingSec / totalElapsed) * 100) : 100;
  const avgMovingPaceSecPerKm =
    totalDistanceKm > 0 ? Math.round(totalMovingSec / totalDistanceKm) : 0;
  const avgMovingSpeedKmh =
    totalMovingSec > 0 ? Number(((totalDistanceKm / totalMovingSec) * 3600).toFixed(1)) : 0;

  return {
    discipline: targetDiscipline,
    totalSessions: logs.length,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    totalElevationGainM: Math.round(totalElevationGainM),
    totalMovingSec,
    totalStoppedSec,
    activeRatioPct,
    avgMovingPaceSecPerKm,
    avgMovingSpeedKmh,
    avgHeartRate: hrDurationSum > 0 ? Math.round(hrWeightedSum / hrDurationSum) : null,
    maxHeartRate: maxHeartRate > 0 ? Math.round(maxHeartRate) : null,
    weeklyBuckets,
    paceTrend,
    heartRatePoints,
    records: {
      longestDistance,
      longestDuration,
      biggestElevation,
      fastestSplitKm,
      maxSpeed,
      bestDistances: targetDistances
        .map((td) => bestDistMap.get(td.km))
        .filter((x): x is DistanceBestEstimate => Boolean(x)),
    },
    splitStrategy: {
      analyzedCount,
      negativeSplitCount,
      evenSplitCount,
      positiveSplitCount,
    },
  };
}

// ============================================================
// SINGLE-SESSION DEEP ANALYSIS (Street Workout, Running & Rando)
// ============================================================

export type FatigueLevel = 'progress' | 'steady' | 'mild' | 'moderate' | 'high' | 'single';

export interface AnalyzedSetPoint {
  setNumber: number;
  target: number;
  actual: number;
  weightKg: number;
  deltaFromFirst: number;
  dropPctFromFirst: number | null;
  hitTarget: boolean;
}

export type RecommendationAction = 'increase' | 'decrease' | 'maintain';

export interface ExerciseRecommendationOption {
  setsCount: number;
  targetPerSet: number;
  label: string;
  shortDelta: string;
}

export interface ExerciseRecommendation {
  action: RecommendationAction;
  badgeLabel: string;
  primary: ExerciseRecommendationOption;
  alternative: ExerciseRecommendationOption | null;
  reason: string;
  historyNote: string | null;
}

export interface StreetExerciseSessionAnalysis {
  key: string;
  exerciseId: string;
  exerciseName: string;
  unit: 'reps' | 'seconds';
  category: StreetWorkoutCategory;
  sets: AnalyzedSetPoint[];
  firstSetActual: number;
  lastSetActual: number;
  bestSetActual: number;
  worstSetActual: number;
  avgSetActual: number;
  totalVolume: number;
  totalTarget: number;
  volumeDeltaVsTarget: number;
  targetHitRatePct: number | null;
  maxWeightKg: number;
  weightedVolume: number;
  dropValue: number | null; // last - first (negative = drop)
  dropPct: number | null; // % change from set 1 to last set
  fatigueLevel: FatigueLevel;
  fatigueLabel: string;
  fatigueHint: string;
  shareOfSessionSetsPct: number;
  recommendation: ExerciseRecommendation;
}

export interface StreetSessionDeepAnalysis {
  kind: 'street_workout';
  totalSets: number;
  totalReps: number;
  totalHoldSec: number;
  totalWeightedVolume: number;
  targetHitRatePct: number | null;
  setsMetTarget: number;
  setsWithTarget: number;
  avgDropPct: number | null;
  exercises: StreetExerciseSessionAnalysis[];
  previousComparison: {
    dateStr: string;
    repsDelta: number;
    holdDeltaSec: number;
    setsDelta: number;
    durationDeltaSec: number;
  } | null;
}

export interface OutdoorSessionDeepAnalysis {
  kind: 'outdoor';
  discipline: 'running' | 'rando';
  distanceKm: number;
  movingDurationSec: number;
  stoppedDurationSec: number;
  activeRatioPct: number;
  avgMovingPaceSecPerKm: number;
  avgMovingSpeedKmh: number;
  elevationGainM: number;
  elevationLossM: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  firstHalfPaceSecPerKm: number | null;
  secondHalfPaceSecPerKm: number | null;
  halfDeltaSecPerKm: number | null;
  halfDeltaPct: number | null;
  splitPattern: 'negative' | 'even' | 'positive' | 'insufficient';
  fastestSplit: { kmIndex: number; paceSecPerKm: number } | null;
  slowestSplit: { kmIndex: number; paceSecPerKm: number } | null;
  paceSpreadSecPerKm: number | null;
  elevationProfile: { distKm: number; ele: number }[];
  vsDisciplineAvg: {
    otherCount: number;
    paceDeltaSecPerKm: number | null; // negative = faster than avg
    distanceDeltaKm: number;
  } | null;
}

export type SingleSessionDeepAnalysis =
  | StreetSessionDeepAnalysis
  | OutdoorSessionDeepAnalysis;

function classifyFatigue(
  setsCount: number,
  dropPct: number | null
): { level: FatigueLevel; label: string; hint: string } {
  if (setsCount < 2 || dropPct === null) {
    return {
      level: 'single',
      label: 'Série unique',
      hint: 'Ajoute au moins 2 séries pour mesurer la tenue sur la durée.',
    };
  }
  if (dropPct > 0) {
    return {
      level: 'progress',
      label: `En hausse (+${dropPct}%)`,
      hint: 'Tu as fini plus fort que sur la 1re série — belle marge de progression.',
    };
  }
  if (dropPct === 0) {
    return {
      level: 'steady',
      label: 'Maintien parfait (0%)',
      hint: 'Constance exemplaire du début à la fin des séries.',
    };
  }
  if (dropPct >= -15) {
    return {
      level: 'mild',
      label: `Fatigue légère (${dropPct}%)`,
      hint: 'Légère baisse normale, très bon contrôle de la récupération.',
    };
  }
  if (dropPct >= -30) {
    return {
      level: 'moderate',
      label: `Baisse modérée (${dropPct}%)`,
      hint: 'Fatigue accumulée sur les dernières séries — zone de travail efficace.',
    };
  }
  return {
    level: 'high',
    label: `Forte baisse (${dropPct}%)`,
    hint: 'Chute marquée entre la 1re et la dernière série : allonge un peu le repos ou dose la 1re série.',
  };
}

function roundSecondsStep(sec: number): number {
  if (sec <= 10) return Math.max(5, Math.round(sec));
  return Math.max(5, Math.round(sec / 5) * 5);
}

function formatPlanLabel(setsCount: number, target: number, unit: 'reps' | 'seconds'): string {
  return unit === 'seconds' ? `${setsCount} × ${target}s` : `${setsCount} × ${target} reps`;
}

function buildExerciseRecommendation(params: {
  exerciseId: string;
  exerciseName: string;
  unit: 'reps' | 'seconds';
  sets: AnalyzedSetPoint[];
  avgSetActual: number;
  totalVolume: number;
  totalTarget: number;
  dropPct: number | null;
  currentLogTime: number;
  allHistory: WorkoutSessionLog[];
}): ExerciseRecommendation {
  const {
    exerciseId,
    exerciseName,
    unit,
    sets,
    avgSetActual,
    totalVolume,
    totalTarget,
    dropPct,
    currentLogTime,
    allHistory,
  } = params;

  const setsCount = sets.length;
  const suffix = unit === 'seconds' ? 's' : ' reps';
  const setsWithTarget = sets.filter((s) => s.target > 0);
  const currentTarget =
    setsWithTarget.length > 0
      ? Math.round(
          setsWithTarget.reduce((acc, s) => acc + s.target, 0) / setsWithTarget.length
        )
      : Math.max(1, Math.round(avgSetActual));

  const metCount = setsWithTarget.filter((s) => s.actual >= s.target).length;
  const missedCount = setsWithTarget.length - metCount;
  const completionRatio = totalTarget > 0 ? totalVolume / totalTarget : 1;

  // Check up to 2 earlier sessions of the same exercise for multi-session trend context
  const recentEarlierStats: { allHit: boolean; ratio: number }[] = [];
  const earlierLogs = allHistory
    .filter(
      (h) =>
        resolveLogDiscipline(h) === 'street_workout' &&
        new Date(h.finishedAt).getTime() < currentLogTime
    )
    .sort((a, b) => new Date(b.finishedAt).getTime() - new Date(a.finishedAt).getTime());

  for (const h of earlierLogs) {
    if (recentEarlierStats.length >= 2) break;
    const match = h.exercises.find(
      (e) =>
        e.exerciseName.toLowerCase() === exerciseName.toLowerCase() ||
        (exerciseId && e.exerciseId === exerciseId)
    );
    if (!match) continue;
    const done = match.sets.filter((s) => s.completed && s.target > 0);
    if (done.length === 0) continue;
    const vol = done.reduce((a, b) => a + Math.max(0, b.actual || 0), 0);
    const tgt = done.reduce((a, b) => a + Math.max(0, b.target || 0), 0);
    const allHit = done.every((s) => s.actual >= s.target);
    recentEarlierStats.push({ allHit, ratio: tgt > 0 ? vol / tgt : 1 });
  }

  // CASE 1: 100% of sets hit (or exceeded) target -> Recommend progression!
  if (setsWithTarget.length > 0 && metCount === setsWithTarget.length) {
    const exceeded = totalVolume > totalTarget;
    let step: number;
    if (unit === 'seconds') {
      step = currentTarget >= 20 ? 5 : 3;
    } else {
      // +1 rep for lower rep ranges (<= 9), +2 reps for >= 10 (or if already exceeded strongly)
      step = currentTarget >= 10 || (exceeded && avgSetActual >= currentTarget + 1.5) ? 2 : 1;
    }

    const nextTarget = Math.max(currentTarget + 1, Math.round(Math.max(currentTarget, avgSetActual)) + (exceeded ? 1 : 0));
    const proposedTarget = Math.max(currentTarget + step, nextTarget);
    const delta = proposedTarget - currentTarget;

    const primary: ExerciseRecommendationOption = {
      setsCount,
      targetPerSet: proposedTarget,
      label: formatPlanLabel(setsCount, proposedTarget, unit),
      shortDelta:
        unit === 'seconds'
          ? `+${delta}s / série`
          : `+${delta} rep${delta > 1 ? 's' : ''} / série`,
    };

    const alternative: ExerciseRecommendationOption | null =
      setsCount < 6
        ? {
            setsCount: setsCount + 1,
            targetPerSet: currentTarget,
            label: formatPlanLabel(setsCount + 1, currentTarget, unit),
            shortDelta: '+1 série',
          }
        : null;

    const streak100 =
      1 + recentEarlierStats.filter((r) => r.allHit).length;
    const historyNote =
      streak100 >= 2
        ? `100 % validé sur ${streak100} séances récentes : palier largement acquis.`
        : null;

    return {
      action: 'increase',
      badgeLabel:
        unit === 'seconds'
          ? `Passer à +${delta}s`
          : `Passer à +${delta} rep${delta > 1 ? 's' : ''}`,
      primary,
      alternative,
      reason: `${metCount}/${setsWithTarget.length} séries validées à 100 %${
        dropPct !== null && dropPct >= 0 ? ' sans baisse de régime' : ''
      } — tu peux monter l'objectif ou ajouter une série.`,
      historyNote,
    };
  }

  // CASE 2: Often below target or strong fatigue drop-off -> Recommend adjusting target down (or fewer sets)
  const clearlyBelow =
    setsWithTarget.length > 0 &&
    (completionRatio < 0.88 ||
      missedCount >= Math.ceil(setsWithTarget.length / 2) ||
      (dropPct !== null && dropPct <= -30));

  if (clearlyBelow) {
    const rawSuggested =
      unit === 'seconds'
        ? roundSecondsStep(avgSetActual)
        : Math.round(avgSetActual);
    const suggestedTarget = Math.max(1, Math.min(currentTarget - 1, rawSuggested));
    const delta = currentTarget - suggestedTarget;

    const primary: ExerciseRecommendationOption = {
      setsCount,
      targetPerSet: suggestedTarget,
      label: formatPlanLabel(setsCount, suggestedTarget, unit),
      shortDelta:
        unit === 'seconds'
          ? `-${delta}s / série`
          : `-${delta} rep${delta > 1 ? 's' : ''} / série`,
    };

    // Alternative: drop 1 set if >= 3 sets, keeping higher reps based on the first N-1 sets
    let alternative: ExerciseRecommendationOption | null = null;
    if (setsCount >= 3) {
      const firstSets = sets.slice(0, setsCount - 1);
      const firstAvg =
        firstSets.reduce((a, b) => a + b.actual, 0) / firstSets.length;
      const altTargetRaw =
        unit === 'seconds' ? roundSecondsStep(firstAvg) : Math.round(firstAvg);
      const altTarget = Math.max(
        suggestedTarget,
        Math.min(currentTarget, Math.max(1, altTargetRaw))
      );
      alternative = {
        setsCount: setsCount - 1,
        targetPerSet: altTarget,
        label: formatPlanLabel(setsCount - 1, altTarget, unit),
        shortDelta: '-1 série (qualité)',
      };
    }

    const lowStreak =
      1 + recentEarlierStats.filter((r) => r.ratio < 0.88).length;
    const historyNote =
      lowStreak >= 2
        ? `Objectif trop haut sur ${lowStreak} séances récentes : réajuster va te relancer proprement.`
        : null;

    return {
      action: 'decrease',
      badgeLabel: 'Réajuster à la baisse',
      primary,
      alternative,
      reason: `${missedCount}/${setsWithTarget.length} séries sous la cible (moy. ${avgSetActual}${
        unit === 'seconds' ? 's' : ''
      } vs ${currentTarget}${suffix})${
        dropPct !== null && dropPct <= -30 ? ` avec ${dropPct} % de chute` : ''
      } : vise ${primary.label} régulier avant de remonter.`,
      historyNote,
    };
  }

  // CASE 3: Close to 100% -> Maintain current target (with optional -1 rep safety alternative)
  const primary: ExerciseRecommendationOption = {
    setsCount,
    targetPerSet: currentTarget,
    label: formatPlanLabel(setsCount, currentTarget, unit),
    shortDelta: 'Maintenir',
  };

  const alternative: ExerciseRecommendationOption | null =
    currentTarget > 2
      ? {
          setsCount,
          targetPerSet:
            unit === 'seconds' ? Math.max(5, currentTarget - 5) : currentTarget - 1,
          label: formatPlanLabel(
            setsCount,
            unit === 'seconds' ? Math.max(5, currentTarget - 5) : currentTarget - 1,
            unit
          ),
          shortDelta: unit === 'seconds' ? '-5s si fatigué' : '-1 rep si fatigué',
        }
      : null;

  return {
    action: 'maintain',
    badgeLabel: 'Objectif bien calibré',
    primary,
    alternative,
    reason: `Très proche du 100 % (${Math.round(completionRatio * 100)} % réalisé) : garde ${primary.label} sur la prochaine séance pour tout valider proprement.`,
    historyNote: null,
  };
}

export function analyzeSingleSession(
  log: WorkoutSessionLog,
  allHistory: WorkoutSessionLog[],
  exerciseMap: Map<string, Exercise>
): SingleSessionDeepAnalysis {
  const disc = resolveLogDiscipline(log);

  if (disc === 'street_workout') {
    let totalSets = 0;
    let totalReps = 0;
    let totalHoldSec = 0;
    let totalWeightedVolume = 0;
    let setsMetTarget = 0;
    let setsWithTarget = 0;
    let ratioSum = 0;

    // Count total completed sets first to compute share %
    for (const ex of log.exercises) {
      totalSets += ex.sets.filter((s) => s.completed).length;
    }

    const exercises: StreetExerciseSessionAnalysis[] = [];
    const dropPcts: number[] = [];

    log.exercises.forEach((ex, idx) => {
      const done = ex.sets.filter((s) => s.completed);
      if (done.length === 0) return;

      const firstActual = Math.max(0, done[0].actual || 0);
      const lastActual = Math.max(0, done[done.length - 1].actual || 0);

      let best = 0;
      let worst = Infinity;
      let vol = 0;
      let targetSum = 0;
      let maxWeight = 0;
      let weightedVol = 0;
      let exRatioSum = 0;
      let exRatioCount = 0;

      const sets: AnalyzedSetPoint[] = done.map((s, sIdx) => {
        const actual = Math.max(0, s.actual || 0);
        const target = Math.max(0, s.target || 0);
        const w = Math.max(0, s.weightKg || 0);

        if (actual > best) best = actual;
        if (actual < worst) worst = actual;
        vol += actual;
        targetSum += target;
        if (w > maxWeight) maxWeight = w;
        weightedVol += actual * w;

        if (ex.unit === 'seconds') totalHoldSec += actual;
        else totalReps += actual;
        totalWeightedVolume += actual * w;

        const hitTarget = target > 0 ? actual >= target : true;
        if (target > 0) {
          setsWithTarget++;
          const ratio = Math.min(1.5, actual / target);
          ratioSum += ratio;
          exRatioSum += ratio;
          exRatioCount++;
          if (actual >= target) setsMetTarget++;
        }

        const deltaFromFirst = actual - firstActual;
        const dropPctFromFirst =
          sIdx > 0 && firstActual > 0
            ? Math.round(((actual - firstActual) / firstActual) * 100)
            : null;

        return {
          setNumber: sIdx + 1,
          target,
          actual,
          weightKg: w,
          deltaFromFirst,
          dropPctFromFirst,
          hitTarget,
        };
      });

      const dropValue = done.length >= 2 ? lastActual - firstActual : null;
      const dropPct =
        done.length >= 2 && firstActual > 0
          ? Math.round(((lastActual - firstActual) / firstActual) * 100)
          : null;

      if (dropPct !== null) dropPcts.push(dropPct);

      const fatigue = classifyFatigue(done.length, dropPct);
      const category = inferStreetCategory(ex.exerciseId, ex.exerciseName, exerciseMap);
      const avgSetActual = Number((vol / done.length).toFixed(1));
      const recommendation = buildExerciseRecommendation({
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        unit: ex.unit,
        sets,
        avgSetActual,
        totalVolume: vol,
        totalTarget: targetSum,
        dropPct,
        currentLogTime: new Date(log.finishedAt).getTime(),
        allHistory,
      });

      exercises.push({
        key: `${ex.exerciseId}_${idx}`,
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        unit: ex.unit,
        category,
        sets,
        firstSetActual: firstActual,
        lastSetActual: lastActual,
        bestSetActual: best,
        worstSetActual: Number.isFinite(worst) ? worst : 0,
        avgSetActual,
        totalVolume: vol,
        totalTarget: targetSum,
        volumeDeltaVsTarget: vol - targetSum,
        targetHitRatePct:
          exRatioCount > 0 ? Math.round((exRatioSum / exRatioCount) * 100) : null,
        maxWeightKg: maxWeight,
        weightedVolume: Math.round(weightedVol),
        dropValue,
        dropPct,
        fatigueLevel: fatigue.level,
        fatigueLabel: fatigue.label,
        fatigueHint: fatigue.hint,
        shareOfSessionSetsPct:
          totalSets > 0 ? Math.round((done.length / totalSets) * 100) : 0,
        recommendation,
      });
    });

    // Find most recent earlier session with same workoutId or same workoutName
    const logTime = new Date(log.finishedAt).getTime();
    const earlierSame = allHistory
      .filter(
        (h) =>
          h.id !== log.id &&
          resolveLogDiscipline(h) === 'street_workout' &&
          new Date(h.finishedAt).getTime() < logTime &&
          (h.workoutId === log.workoutId ||
            h.workoutName.trim().toLowerCase() === log.workoutName.trim().toLowerCase())
      )
      .sort((a, b) => new Date(b.finishedAt).getTime() - new Date(a.finishedAt).getTime())[0];

    let previousComparison: StreetSessionDeepAnalysis['previousComparison'] = null;
    if (earlierSame) {
      let prevReps = 0;
      let prevHold = 0;
      let prevSets = 0;
      for (const ex of earlierSame.exercises) {
        for (const s of ex.sets) {
          if (!s.completed) continue;
          prevSets++;
          if (ex.unit === 'seconds') prevHold += Math.max(0, s.actual || 0);
          else prevReps += Math.max(0, s.actual || 0);
        }
      }
      previousComparison = {
        dateStr: toLocalDateStr(new Date(earlierSame.finishedAt)),
        repsDelta: totalReps - prevReps,
        holdDeltaSec: totalHoldSec - prevHold,
        setsDelta: totalSets - prevSets,
        durationDeltaSec: (log.durationSec || 0) - (earlierSame.durationSec || 0),
      };
    }

    return {
      kind: 'street_workout',
      totalSets,
      totalReps,
      totalHoldSec,
      totalWeightedVolume: Math.round(totalWeightedVolume),
      targetHitRatePct: setsWithTarget > 0 ? Math.round((ratioSum / setsWithTarget) * 100) : null,
      setsMetTarget,
      setsWithTarget,
      avgDropPct:
        dropPcts.length > 0
          ? Math.round(dropPcts.reduce((a, b) => a + b, 0) / dropPcts.length)
          : null,
      exercises,
      previousComparison,
    };
  }

  // Outdoor (Running or Rando)
  const stats = log.runStats;
  const distanceKm = stats?.distanceKm ?? 0;
  const movingDurationSec = stats?.movingDurationSec ?? log.durationSec ?? 0;
  const stoppedDurationSec = stats?.stoppedDurationSec ?? 0;
  const totalElapsed = movingDurationSec + stoppedDurationSec;
  const activeRatioPct =
    totalElapsed > 0 ? Math.round((movingDurationSec / totalElapsed) * 100) : 100;

  const validSplits = (stats?.splits ?? []).filter(
    (s) => s.distanceKm >= 0.4 && s.paceSecPerKm > 0
  );

  let firstHalfPaceSecPerKm: number | null = null;
  let secondHalfPaceSecPerKm: number | null = null;
  let halfDeltaSecPerKm: number | null = null;
  let halfDeltaPct: number | null = null;
  let splitPattern: OutdoorSessionDeepAnalysis['splitPattern'] = 'insufficient';

  if (validSplits.length >= 2) {
    const mid = Math.floor(validSplits.length / 2);
    const h1 = validSplits.slice(0, mid);
    const h2 = validSplits.slice(mid);
    const d1 = h1.reduce((a, b) => a + b.distanceKm, 0);
    const t1 = h1.reduce((a, b) => a + b.movingTimeSec, 0);
    const d2 = h2.reduce((a, b) => a + b.distanceKm, 0);
    const t2 = h2.reduce((a, b) => a + b.movingTimeSec, 0);

    if (d1 > 0 && d2 > 0) {
      firstHalfPaceSecPerKm = Math.round(t1 / d1);
      secondHalfPaceSecPerKm = Math.round(t2 / d2);
      halfDeltaSecPerKm = secondHalfPaceSecPerKm - firstHalfPaceSecPerKm;
      halfDeltaPct = Math.round((halfDeltaSecPerKm / firstHalfPaceSecPerKm) * 100);
      if (halfDeltaPct <= -2) splitPattern = 'negative';
      else if (halfDeltaPct >= 2) splitPattern = 'positive';
      else splitPattern = 'even';
    }
  }

  const fullSplits = (stats?.splits ?? []).filter(
    (s) => s.distanceKm >= 0.9 && s.paceSecPerKm > 0
  );
  let fastestSplit: OutdoorSessionDeepAnalysis['fastestSplit'] = null;
  let slowestSplit: OutdoorSessionDeepAnalysis['slowestSplit'] = null;
  for (const s of fullSplits) {
    if (!fastestSplit || s.paceSecPerKm < fastestSplit.paceSecPerKm) {
      fastestSplit = { kmIndex: s.kmIndex, paceSecPerKm: Math.round(s.paceSecPerKm) };
    }
    if (!slowestSplit || s.paceSecPerKm > slowestSplit.paceSecPerKm) {
      slowestSplit = { kmIndex: s.kmIndex, paceSecPerKm: Math.round(s.paceSecPerKm) };
    }
  }
  const paceSpreadSecPerKm =
    fastestSplit && slowestSplit
      ? slowestSplit.paceSecPerKm - fastestSplit.paceSecPerKm
      : null;

  // Elevation profile from routePreview (downsampled to <= 50 pts)
  const rawEle = (stats?.routePreview ?? []).filter(
    (p): p is { lat: number; lon: number; ele: number; distKm: number } =>
      typeof p.ele === 'number' && Number.isFinite(p.ele)
  );
  const elevationProfile: { distKm: number; ele: number }[] = [];
  if (rawEle.length >= 2) {
    const step = Math.max(1, Math.floor(rawEle.length / 50));
    for (let i = 0; i < rawEle.length; i += step) {
      elevationProfile.push({
        distKm: Number(rawEle[i].distKm.toFixed(2)),
        ele: Math.round(rawEle[i].ele),
      });
    }
    const last = rawEle[rawEle.length - 1];
    if (
      elevationProfile.length === 0 ||
      elevationProfile[elevationProfile.length - 1].distKm !== Number(last.distKm.toFixed(2))
    ) {
      elevationProfile.push({
        distKm: Number(last.distKm.toFixed(2)),
        ele: Math.round(last.ele),
      });
    }
  }

  // Compare against user's average for this discipline (excluding this session)
  const otherSameDisc = allHistory.filter(
    (h) => h.id !== log.id && resolveLogDiscipline(h) === disc && Boolean(h.runStats)
  );
  let vsDisciplineAvg: OutdoorSessionDeepAnalysis['vsDisciplineAvg'] = null;
  if (otherSameDisc.length > 0 && stats) {
    const oDist = otherSameDisc.reduce((a, b) => a + (b.runStats?.distanceKm ?? 0), 0);
    const oMov = otherSameDisc.reduce((a, b) => a + (b.runStats?.movingDurationSec ?? 0), 0);
    const avgDist = oDist / otherSameDisc.length;
    const avgPace = oDist > 0 ? oMov / oDist : 0;
    vsDisciplineAvg = {
      otherCount: otherSameDisc.length,
      paceDeltaSecPerKm:
        avgPace > 0 && stats.avgMovingPaceSecPerKm > 0
          ? Math.round(stats.avgMovingPaceSecPerKm - avgPace)
          : null,
      distanceDeltaKm: Number((distanceKm - avgDist).toFixed(2)),
    };
  }

  return {
    kind: 'outdoor',
    discipline: disc,
    distanceKm,
    movingDurationSec,
    stoppedDurationSec,
    activeRatioPct,
    avgMovingPaceSecPerKm: stats?.avgMovingPaceSecPerKm ?? 0,
    avgMovingSpeedKmh: stats?.avgMovingSpeedKmh ?? 0,
    elevationGainM: Math.round(stats?.elevationGainM ?? 0),
    elevationLossM: Math.round(stats?.elevationLossM ?? 0),
    avgHeartRate: stats?.avgHeartRate,
    maxHeartRate: stats?.maxHeartRate,
    firstHalfPaceSecPerKm,
    secondHalfPaceSecPerKm,
    halfDeltaSecPerKm,
    halfDeltaPct,
    splitPattern,
    fastestSplit,
    slowestSplit,
    paceSpreadSecPerKm,
    elevationProfile,
    vsDisciplineAvg,
  };
}
