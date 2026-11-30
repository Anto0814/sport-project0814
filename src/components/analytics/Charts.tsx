import { useId, useState } from 'react';
import { Discipline, StreetWorkoutCategory } from '../../types/workout';
import {
  DisciplineBreakdownItem,
  HeatmapCell,
  HeatmapData,
  MuscleBalanceItem,
  OutdoorWeeklyBucket,
} from '../../utils/analytics';
import { formatLongDateFr, WEEKDAY_NAMES_SHORT } from '../../utils/calendar';
import { CATEGORY_META, DISCIPLINE_META, formatDuration } from '../../utils/format';

// ============================================================
// 1. ACTIVITY HEATMAP (GitHub-style 16 weeks)
// ============================================================

function getHeatmapCellColor(cell: HeatmapCell): string {
  if (cell.isFuture) return 'bg-transparent border border-dashed border-slate-200/60 dark:border-white/[0.04]';
  if (cell.level === 0) return 'bg-slate-200/70 dark:bg-white/[0.05]';

  const disc = cell.dominantDiscipline ?? 'street_workout';
  if (disc === 'running') {
    if (cell.level === 1) return 'bg-emerald-500/30';
    if (cell.level === 2) return 'bg-emerald-500/55';
    if (cell.level === 3) return 'bg-emerald-500/80';
    return 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]';
  }
  if (disc === 'rando') {
    if (cell.level === 1) return 'bg-amber-500/30';
    if (cell.level === 2) return 'bg-amber-500/55';
    if (cell.level === 3) return 'bg-amber-500/80';
    return 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.45)]';
  }
  // street_workout
  if (cell.level === 1) return 'bg-cyan-500/30';
  if (cell.level === 2) return 'bg-cyan-500/55';
  if (cell.level === 3) return 'bg-cyan-500/80';
  return 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.45)]';
}

export function ActivityHeatmap({ data }: { data: HeatmapData }) {
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex min-w-full flex-col gap-1.5">
          {/* Month labels row */}
          <div className="flex items-center pl-8 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <div
              className="grid flex-1 gap-1"
              style={{ gridTemplateColumns: `repeat(${data.weeks.length}, minmax(14px, 1fr))` }}
            >
              {data.weeks.map((_, wIdx) => {
                const m = data.monthLabels.find((ml) => ml.weekIndex === wIdx);
                return (
                  <div key={wIdx} className="truncate">
                    {m ? m.label : ''}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Grid rows: Mon -> Sun */}
          <div className="flex gap-1.5">
            <div className="grid w-6 shrink-0 grid-rows-7 gap-1 text-[10px] font-semibold text-slate-400">
              {WEEKDAY_NAMES_SHORT.map((d, idx) => (
                <div key={d} className="flex items-center">
                  {idx % 2 === 0 ? d.slice(0, 1) : ''}
                </div>
              ))}
            </div>

            <div
              className="grid flex-1 gap-1"
              style={{ gridTemplateColumns: `repeat(${data.weeks.length}, minmax(14px, 1fr))` }}
            >
              {data.weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1">
                  {week.map((cell) => {
                    const isSelected = selectedCell?.dateStr === cell.dateStr;
                    return (
                      <button
                        key={cell.dateStr}
                        type="button"
                        disabled={cell.isFuture}
                        onClick={() => setSelectedCell(cell)}
                        onMouseEnter={() => !cell.isFuture && setSelectedCell(cell)}
                        aria-label={`${cell.dateStr} : ${cell.count} séance(s)`}
                        className={`aspect-square w-full min-w-[12px] rounded-[4px] transition-transform ${getHeatmapCellColor(
                          cell
                        )} ${
                          isSelected
                            ? 'scale-110 ring-2 ring-slate-900 dark:ring-white'
                            : 'hover:scale-105'
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive inspector + Legend */}
      <div className="flex flex-col gap-2 border-t border-slate-100 pt-2.5 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.06]">
        <div className="min-h-[20px] text-slate-600 dark:text-slate-300">
          {selectedCell ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <strong className="capitalize">{formatLongDateFr(selectedCell.dateStr)}</strong>
              <span>·</span>
              {selectedCell.count === 0 ? (
                <span className="text-slate-400">Repos</span>
              ) : (
                <>
                  <span className="font-bold text-cyan-600 dark:text-cyan-400">
                    {selectedCell.count} séance{selectedCell.count > 1 ? 's' : ''}
                  </span>
                  <span>({formatDuration(selectedCell.durationSec)})</span>
                  {selectedCell.distanceKm > 0 && (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      · {selectedCell.distanceKm.toFixed(1)} km
                    </span>
                  )}
                  <span className="truncate text-slate-400">
                    — {selectedCell.workoutNames.join(', ')}
                  </span>
                </>
              )}
            </span>
          ) : (
            <span className="text-slate-400">
              Touchez ou survolez un jour pour voir le détail ({data.totalActiveDays} jour
              {data.totalActiveDays > 1 ? 's' : ''} actif{data.totalActiveDays > 1 ? 's' : ''})
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3 text-[11px] font-semibold text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-cyan-400" />
            Street
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-emerald-400" />
            Running
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-amber-400" />
            Rando
          </span>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// 2. DISCIPLINE DONUT CHART
// ============================================================

const DISCIPLINE_STROKE: Record<Discipline, string> = {
  street_workout: '#22d3ee',
  running: '#10b981',
  rando: '#f59e0b',
};

const DISCIPLINE_DOT: Record<Discipline, string> = {
  street_workout: 'bg-cyan-400',
  running: 'bg-emerald-400',
  rando: 'bg-amber-400',
};

export function DisciplineDonutChart({
  items,
  mode,
}: {
  items: DisciplineBreakdownItem[];
  mode: 'sessions' | 'duration';
}) {
  const totalSessions = items.reduce((a, b) => a + b.sessions, 0);
  const totalDuration = items.reduce((a, b) => a + b.durationSec, 0);
  const total = mode === 'sessions' ? totalSessions : totalDuration;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90">
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="14"
            className="text-slate-200/80 dark:text-white/[0.06]"
          />
          {total > 0 &&
            items.map((item) => {
              const val = mode === 'sessions' ? item.sessions : item.durationSec;
              if (val <= 0) return null;
              const segLen = (val / total) * circumference;
              const dashArray = `${Math.max(2, segLen - 2)} ${circumference}`;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += segLen;
              return (
                <circle
                  key={item.discipline}
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  stroke={DISCIPLINE_STROKE[item.discipline]}
                  strokeWidth="14"
                  strokeLinecap="butt"
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <div className="font-display text-lg font-bold tabular-nums">
            {mode === 'sessions' ? totalSessions : formatDuration(totalDuration)}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {mode === 'sessions' ? 'séances' : 'cumul'}
          </div>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2.5">
        {items.map((item) => {
          const pct = mode === 'sessions' ? item.pctSessions : item.pctDuration;
          return (
            <div key={item.discipline} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 font-bold">
                  <span className={`h-2.5 w-2.5 rounded-full ${DISCIPLINE_DOT[item.discipline]}`} />
                  {DISCIPLINE_META[item.discipline].label}
                </span>
                <span className="font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                  {mode === 'sessions'
                    ? `${item.sessions} (${pct}%)`
                    : `${formatDuration(item.durationSec)} (${pct}%)`}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.06]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${DISCIPLINE_DOT[item.discipline]}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================
// 3. INTERACTIVE SVG LINE / AREA TREND CHART
// ============================================================

export interface LineChartPoint {
  id: string;
  label: string;
  title: string;
  subtitle?: string;
  value: number;
  secondaryValue?: number; // e.g. moving average
}

export function LineTrendChart({
  points,
  color = '#22d3ee',
  secondaryColor = '#f59e0b',
  formatValue,
  secondaryLabel,
  invertY = false,
  emptyLabel = 'Pas encore assez de données pour tracer une tendance.',
}: {
  points: LineChartPoint[];
  color?: string;
  secondaryColor?: string;
  formatValue: (v: number) => string;
  secondaryLabel?: string;
  invertY?: boolean;
  emptyLabel?: string;
}) {
  const gradId = useId();
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="surface-inset flex h-44 items-center justify-center p-4 text-center text-xs font-medium text-slate-400">
        {emptyLabel}
      </div>
    );
  }

  const width = 560;
  const height = 200;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allValues = points.flatMap((p) =>
    p.secondaryValue !== undefined ? [p.value, p.secondaryValue] : [p.value]
  );
  let minVal = Math.min(...allValues);
  let maxVal = Math.max(...allValues);

  if (minVal === maxVal) {
    const pad = Math.max(1, Math.abs(minVal) * 0.15);
    minVal = Math.max(0, minVal - pad);
    maxVal = maxVal + pad;
  } else {
    const span = maxVal - minVal;
    minVal = Math.max(0, minVal - span * 0.12);
    maxVal = maxVal + span * 0.12;
  }

  const getX = (idx: number) =>
    points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;

  const getY = (val: number) => {
    const norm = (val - minVal) / (maxVal - minVal || 1);
    return invertY ? padT + norm * plotH : padT + (1 - norm) * plotH;
  };

  const coords = points.map((p, idx) => ({
    x: getX(idx),
    y: getY(p.value),
    sy: p.secondaryValue !== undefined ? getY(p.secondaryValue) : undefined,
    point: p,
  }));

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const secondaryCoords = coords.filter((c) => c.sy !== undefined);
  const secondaryPath =
    secondaryCoords.length > 1
      ? secondaryCoords
          .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.sy!.toFixed(1)}`)
          .join(' ')
      : '';

  const yTicks = [0, 0.5, 1].map((t) => {
    const val = invertY ? minVal + t * (maxVal - minVal) : maxVal - t * (maxVal - minVal);
    return { y: padT + t * plotH, label: formatValue(val) };
  });

  const resolvedIdx = activeIdx !== null && activeIdx < points.length ? activeIdx : points.length - 1;
  const activePoint = points[resolvedIdx];

  // Show up to 5 x-axis labels without crowding
  const xLabelIndices = new Set<number>([0, points.length - 1]);
  if (points.length >= 4) xLabelIndices.add(Math.floor(points.length / 2));
  if (points.length >= 7) {
    xLabelIndices.add(Math.floor(points.length / 4));
    xLabelIndices.add(Math.floor((points.length * 3) / 4));
  }

  return (
    <div className="space-y-2.5">
      {/* Active point readout bar */}
      <div className="surface-inset flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs">
        <div className="min-w-0">
          <span className="font-bold">{activePoint.title}</span>
          <span className="ml-2 text-slate-500 dark:text-slate-400">{activePoint.label}</span>
          {activePoint.subtitle && (
            <span className="ml-2 text-slate-400">· {activePoint.subtitle}</span>
          )}
        </div>
        <div className="flex items-center gap-3 font-bold tabular-nums">
          <span style={{ color }}>{formatValue(activePoint.value)}</span>
          {activePoint.secondaryValue !== undefined && secondaryLabel && (
            <span className="text-[11px] font-semibold" style={{ color: secondaryColor }}>
              {secondaryLabel} : {formatValue(activePoint.secondaryValue)}
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {yTicks.map((tick, i) => (
          <g key={i}>
            <line
              x1={padL}
              y1={tick.y}
              x2={width - padR}
              y2={tick.y}
              stroke="currentColor"
              strokeDasharray="3 4"
              className="text-slate-200 dark:text-white/[0.08]"
            />
            <text
              x={padL - 8}
              y={tick.y + 3.5}
              textAnchor="end"
              className="fill-slate-400 text-[10px] font-semibold tabular-nums"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {/* Area fill */}
        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}

        {/* Main line */}
        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Secondary moving average dashed line */}
        {secondaryPath && (
          <path
            d={secondaryPath}
            fill="none"
            stroke={secondaryColor}
            strokeWidth="2"
            strokeDasharray="5 4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data points + generous hit targets */}
        {coords.map((c, idx) => {
          const isActive = idx === resolvedIdx;
          return (
            <g
              key={c.point.id}
              className="cursor-pointer"
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => setActiveIdx(idx)}
            >
              {isActive && (
                <line
                  x1={c.x}
                  y1={padT}
                  x2={c.x}
                  y2={padT + plotH}
                  stroke={color}
                  strokeOpacity="0.3"
                  strokeDasharray="2 3"
                />
              )}
              <circle
                cx={c.x}
                cy={c.y}
                r={isActive ? 5.5 : 3.5}
                fill={color}
                stroke="#070a0f"
                strokeWidth={isActive ? 2 : 1.2}
              />
              {/* Invisible touch target */}
              <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
            </g>
          );
        })}

        {/* X-axis labels */}
        {coords.map((c, idx) =>
          xLabelIndices.has(idx) ? (
            <text
              key={`x_${c.point.id}`}
              x={c.x}
              y={height - 6}
              textAnchor={
                idx === 0 && coords.length > 1
                  ? 'start'
                  : idx === coords.length - 1 && coords.length > 1
                    ? 'end'
                    : 'middle'
              }
              className="fill-slate-400 text-[10px] font-semibold"
            >
              {c.point.label}
            </text>
          ) : null
        )}
      </svg>
    </div>
  );
}

// ============================================================
// 4. WEEKLY VOLUME BAR CHART (Km & D+)
// ============================================================

export function WeeklyVolumeBarChart({
  buckets,
  metric,
  accentColor,
}: {
  buckets: OutdoorWeeklyBucket[];
  metric: 'distance' | 'elevation';
  accentColor: string;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  if (buckets.length === 0) {
    return (
      <div className="surface-inset flex h-44 items-center justify-center p-4 text-center text-xs font-medium text-slate-400">
        Aucune sortie enregistrée sur cette période.
      </div>
    );
  }

  const values = buckets.map((b) => (metric === 'distance' ? b.distanceKm : b.elevationGainM));
  const maxVal = Math.max(1, ...values);
  const activeIdx = selectedIdx !== null && selectedIdx < buckets.length ? selectedIdx : buckets.length - 1;
  const activeBucket = buckets[activeIdx];

  return (
    <div className="space-y-3">
      <div className="surface-inset flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs">
        <div>
          <span className="font-bold">Sem. du {activeBucket.label}</span>
          <span className="ml-2 text-slate-500 dark:text-slate-400">
            {activeBucket.sessionsCount} sortie{activeBucket.sessionsCount > 1 ? 's' : ''}
          </span>
        </div>
        <div className="flex items-center gap-3 font-bold tabular-nums">
          <span className="text-emerald-500">{activeBucket.distanceKm.toFixed(1)} km</span>
          <span className="text-amber-500">D+ {activeBucket.elevationGainM} m</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div
          className="flex h-44 items-end gap-2 pt-3"
          style={{ minWidth: buckets.length > 8 ? `${buckets.length * 46}px` : '100%' }}
        >
          {buckets.map((bucket, idx) => {
            const val = metric === 'distance' ? bucket.distanceKm : bucket.elevationGainM;
            const pct = val > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 4;
            const isSelected = idx === activeIdx;

            return (
              <button
                key={bucket.weekStartStr}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                onMouseEnter={() => setSelectedIdx(idx)}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
              >
                <span className="text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                  {metric === 'distance'
                    ? val > 0
                      ? `${val.toFixed(1)}`
                      : '0'
                    : val > 0
                      ? `${val}m`
                      : '0'}
                </span>
                <div className="flex w-full flex-1 items-end justify-center">
                  <div
                    className={`w-full max-w-[42px] rounded-t-xl transition-all duration-300 ${
                      isSelected ? 'opacity-100 ring-2 ring-white/40' : 'opacity-75 group-hover:opacity-95'
                    }`}
                    style={{
                      height: `${pct}%`,
                      background:
                        val > 0
                          ? `linear-gradient(to top, ${accentColor}, ${accentColor}cc)`
                          : 'rgba(148,163,184,0.2)',
                    }}
                  />
                </div>
                <span className="max-w-full truncate text-[10px] font-semibold text-slate-400">
                  {bucket.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// 5. MUSCLE BALANCE RADAR CHART (Street Workout)
// ============================================================

const RADAR_LABELS: Record<StreetWorkoutCategory, string> = {
  push: 'Push',
  pull: 'Pull',
  skill: 'Skill',
  core: 'Core',
  legs: 'Jambes',
  full: 'Full',
};

export function MuscleBalanceRadar({ items }: { items: MuscleBalanceItem[] }) {
  const size = 210;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 72;
  const maxSets = Math.max(1, ...items.map((i) => i.setsCount));
  const totalSets = items.reduce((a, b) => a + b.setsCount, 0);

  const count = items.length;
  const angleFor = (idx: number) => -Math.PI / 2 + (idx * 2 * Math.PI) / count;

  const polygonPoints = items
    .map((item, idx) => {
      const r = totalSets > 0 ? Math.max(10, (item.setsCount / maxSets) * maxR) : 8;
      const a = angleFor(idx);
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <svg viewBox={`0 0 ${size} ${size}`} className="h-48 w-48 shrink-0">
        {[0.33, 0.66, 1].map((lvl) => {
          const ringPts = items
            .map((_, idx) => {
              const a = angleFor(idx);
              const r = maxR * lvl;
              return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
            })
            .join(' ');
          return (
            <polygon
              key={lvl}
              points={ringPts}
              fill="none"
              stroke="currentColor"
              className="text-slate-200 dark:text-white/[0.08]"
            />
          );
        })}

        {items.map((item, idx) => {
          const a = angleFor(idx);
          const x2 = cx + maxR * Math.cos(a);
          const y2 = cy + maxR * Math.sin(a);
          const lx = cx + (maxR + 18) * Math.cos(a);
          const ly = cy + (maxR + 18) * Math.sin(a);
          return (
            <g key={item.category}>
              <line
                x1={cx}
                y1={cy}
                x2={x2}
                y2={y2}
                stroke="currentColor"
                className="text-slate-200 dark:text-white/[0.08]"
              />
              <text
                x={lx}
                y={ly + 3}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-bold dark:fill-slate-400"
              >
                {RADAR_LABELS[item.category]}
              </text>
            </g>
          );
        })}

        {totalSets > 0 && (
          <polygon
            points={polygonPoints}
            fill="rgba(34, 211, 238, 0.22)"
            stroke="#22d3ee"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        )}
      </svg>

      <div className="w-full flex-1 space-y-2">
        {items.map((item) => {
          const meta = CATEGORY_META[item.category];
          return (
            <div key={item.category} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold">{meta.label}</span>
                <span className="font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                  {item.setsCount} série{item.setsCount > 1 ? 's' : ''} ({item.pct}%)
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${item.pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
