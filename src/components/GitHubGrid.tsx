import React, { useId, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AttendanceRecords, Member } from '../types';
import {
  buildContributionWeeks,
  formatDisplayDate,
  getHeatLevelForDay,
  getHeatLevelForMember,
  summarizeDay,
} from '../utils/dateUtils';

export type GridRangeKey = 'jul2026-dec2027' | '2026' | '2027';

interface GitHubGridProps {
  members: Member[];
  records: AttendanceRecords;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  memberFilter?: Member | null;
  compact?: boolean;
  defaultRange?: GridRangeKey;
}

const RANGE_OPTIONS: { key: GridRangeKey; label: string; start: string; end: string }[] = [
  { key: 'jul2026-dec2027', label: 'Jul 2026 – Dec 2027', start: '2026-07-01', end: '2027-12-31' },
  { key: '2026', label: 'Full Year 2026', start: '2026-01-01', end: '2026-12-31' },
  { key: '2027', label: 'Full Year 2027', start: '2027-01-01', end: '2027-12-31' },
];

const DAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];

export const GitHubGrid: React.FC<GitHubGridProps> = ({
  members,
  records,
  selectedDate,
  onSelectDate,
  memberFilter = null,
  compact = false,
  defaultRange = 'jul2026-dec2027',
}) => {
  const pillId = useId();
  const [rangeKey, setRangeKey] = useState<GridRangeKey>(defaultRange);
  const [hovered, setHovered] = useState<{
    date: string;
    x: number;
    y: number;
  } | null>(null);

  const activeRange = RANGE_OPTIONS.find((r) => r.key === rangeKey) ?? RANGE_OPTIONS[0];

  const weeks = useMemo(
    () => buildContributionWeeks(activeRange.start, activeRange.end),
    [activeRange.start, activeRange.end]
  );

  const rangeStats = useMemo(() => {
    let trackedDays = 0;
    let totalAttended = 0;
    let totalPossible = 0;
    let onTimeCount = 0;
    let lateCount = 0;
    let absentCount = 0;

    for (const w of weeks) {
      for (const cell of w.days) {
        if (!cell.inRange) continue;
        const dayMap = records[cell.date];
        if (!dayMap || Object.keys(dayMap).length === 0) continue;

        if (memberFilter) {
          const entry = dayMap[memberFilter.id];
          trackedDays++;
          if (entry?.status === 'On Time') onTimeCount++;
          else if (entry?.status === 'Late') lateCount++;
          else absentCount++;
        } else {
          const sum = summarizeDay(cell.date, members, records);
          if (sum.markedCount > 0) {
            trackedDays++;
            totalAttended += sum.onTime + sum.late;
            totalPossible += sum.totalMembers;
            onTimeCount += sum.onTime;
            lateCount += sum.late;
            absentCount += sum.absent;
          }
        }
      }
    }

    const avgRate = memberFilter
      ? trackedDays > 0
        ? ((onTimeCount + lateCount) / trackedDays) * 100
        : 0
      : totalPossible > 0
      ? (totalAttended / totalPossible) * 100
      : 0;

    return { trackedDays, avgRate, onTimeCount, lateCount, absentCount };
  }, [weeks, records, members, memberFilter]);

  const hoveredInfo = useMemo(() => {
    if (!hovered) return null;
    if (memberFilter) {
      const dayMap = records[hovered.date] || {};
      const isTeamDayLogged = Object.keys(dayMap).length > 0;
      const entry = dayMap[memberFilter.id];
      const status = entry?.status ?? (isTeamDayLogged ? 'Absent' : 'Unmarked');
      return {
        date: hovered.date,
        mode: 'member' as const,
        status,
        notes: entry?.notes ?? '',
      };
    }
    const sum = summarizeDay(hovered.date, members, records);
    return {
      mode: 'team' as const,
      ...sum,
    };
  }, [hovered, memberFilter, records, members]);

  const heatColor = (level: 0 | 1 | 2 | 3 | 4) => `var(--heat-${level})`;
  const cellSize = compact ? 11 : 13;
  const cellGap = compact ? 2.5 : 3;
  const weekStep = cellSize + cellGap;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className="card"
      style={{ padding: compact ? '14px 16px' : '18px 20px', position: 'relative' }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '14px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: compact ? '14px' : '16px', fontWeight: 600 }}>
              {memberFilter ? `${memberFilter.name} — Attendance Grid` : 'Team Attendance Contribution Grid'}
            </h3>
            <span className="badge mono">
              {rangeStats.trackedDays} {rangeStats.trackedDays === 1 ? 'day' : 'days'} logged
            </span>
            {rangeStats.trackedDays > 0 && (
              <span className="badge mono" style={{ color: 'var(--on-time)' }}>
                {rangeStats.avgRate.toFixed(1)}% avg
              </span>
            )}
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
            {memberFilter
              ? `On Time: ${rangeStats.onTimeCount} · Late: ${rangeStats.lateCount} · Absent: ${rangeStats.absentCount}`
              : 'Click any day square to inspect or mark attendance for that date.'}
          </p>
        </div>

        <div className="nav-tabs" style={{ padding: '3px', flexWrap: 'wrap' }}>
          {RANGE_OPTIONS.map((opt) => {
            const isActive = rangeKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                className={`nav-tab ${isActive ? 'active' : ''}`}
                style={{ padding: '5px 10px', fontSize: '12px' }}
                onClick={() => setRangeKey(opt.key)}
              >
                {isActive && (
                  <motion.span
                    layoutId={`range-pill-${pillId}`}
                    className="nav-tab-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  />
                )}
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable GitHub Grid */}
      <motion.div
        key={rangeKey}
        initial={{ opacity: 0.4, scale: 0.99 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.22 }}
        style={{ overflowX: 'auto', paddingBottom: '6px' }}
      >
        <div style={{ display: 'inline-flex', flexDirection: 'column', minWidth: 'max-content' }}>
          {/* Month labels row */}
          <div style={{ display: 'flex', marginLeft: '32px', marginBottom: '6px', height: '16px' }}>
            {weeks.map((w, idx) => (
              <div
                key={idx}
                style={{
                  width: `${weekStep}px`,
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                  overflow: 'visible',
                }}
              >
                {w.monthLabel || ''}
              </div>
            ))}
          </div>

          <div style={{ display: 'flex' }}>
            {/* Day of week labels */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: `${cellGap}px`,
                width: '32px',
                paddingRight: '6px',
              }}
            >
              {DAY_LABELS.map((lbl, i) => (
                <div
                  key={i}
                  style={{
                    height: `${cellSize}px`,
                    fontSize: '10px',
                    lineHeight: `${cellSize}px`,
                    color: 'var(--text-subtle)',
                    textAlign: 'right',
                  }}
                >
                  {lbl}
                </div>
              ))}
            </div>

            {/* Week columns */}
            <div style={{ display: 'flex', gap: `${cellGap}px` }}>
              {weeks.map((week, wIdx) => (
                <div key={wIdx} style={{ display: 'flex', flexDirection: 'column', gap: `${cellGap}px` }}>
                  {week.days.map((cell) => {
                    if (!cell.inRange) {
                      return <div key={cell.date} style={{ width: `${cellSize}px`, height: `${cellSize}px` }} />;
                    }

                    let level: 0 | 1 | 2 | 3 | 4 = 0;
                    let isAbsentOnSession = false;

                    if (memberFilter) {
                      const dayMap = records[cell.date] || {};
                      const isTeamDayLogged = Object.keys(dayMap).length > 0;
                      const entry = dayMap[memberFilter.id];
                      level = getHeatLevelForMember(entry?.status);
                      isAbsentOnSession = isTeamDayLogged && (!entry || entry.status === 'Absent');
                    } else {
                      const sum = summarizeDay(cell.date, members, records);
                      level = getHeatLevelForDay(sum);
                    }

                    const isSelected = cell.date === selectedDate;

                    return (
                      <div
                        key={cell.date}
                        className={`heatmap-cell ${isSelected ? 'selected' : ''}`}
                        style={{
                          width: `${cellSize}px`,
                          height: `${cellSize}px`,
                          backgroundColor: heatColor(level),
                          boxShadow: isAbsentOnSession
                            ? 'inset 0 0 0 1.5px var(--absent)'
                            : undefined,
                        }}
                        onClick={() => onSelectDate(cell.date)}
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHovered({
                            date: cell.date,
                            x: rect.left + rect.width / 2,
                            y: rect.top,
                          });
                        }}
                        onMouseLeave={() => setHovered(null)}
                        aria-label={cell.date}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      {/* Legend */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          marginTop: '10px',
          fontSize: '11px',
          color: 'var(--text-muted)',
        }}
      >
        <span>
          {memberFilter
            ? 'Red outline = Marked Absent · Medium = Late · Bright = On Time'
            : 'Intensity = Team attendance % (On Time + Late)'}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '3px',
                backgroundColor: heatColor(lvl),
                border: '1px solid rgba(128,128,128,0.18)',
                display: 'inline-block',
              }}
            />
          ))}
          <span>More</span>
        </div>
      </div>

      {/* Floating Animated Tooltip */}
      <AnimatePresence>
        {hovered && hoveredInfo && (
          <motion.div
            key={hoveredInfo.date}
            initial={{ opacity: 0, y: 4, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.12 }}
            style={{
              position: 'fixed',
              left: hovered.x,
              top: hovered.y - 10,
              transform: 'translate(-50%, -100%)',
              background: 'var(--surface)',
              color: 'var(--text)',
              border: '1px solid var(--border-strong)',
              borderRadius: '8px',
              padding: '8px 11px',
              fontSize: '12px',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.4)',
              pointerEvents: 'none',
              zIndex: 100,
              whiteSpace: 'nowrap',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: '3px' }}>
              {formatDisplayDate(hoveredInfo.date)}
            </div>
            {hoveredInfo.mode === 'member' ? (
              <div style={{ color: 'var(--text-muted)' }}>
                Status:{' '}
                <strong
                  style={{
                    color:
                      hoveredInfo.status === 'On Time'
                        ? 'var(--on-time)'
                        : hoveredInfo.status === 'Late'
                        ? 'var(--late)'
                        : hoveredInfo.status === 'Absent'
                        ? 'var(--absent)'
                        : 'var(--text-muted)',
                  }}
                >
                  {hoveredInfo.status}
                </strong>
                {hoveredInfo.notes ? ` · ${hoveredInfo.notes}` : ''}
              </div>
            ) : hoveredInfo.markedCount === 0 ? (
              <div style={{ color: 'var(--text-subtle)' }}>No attendance logged yet</div>
            ) : (
              <div style={{ display: 'flex', gap: '10px', fontSize: '11px' }}>
                <span style={{ color: 'var(--on-time)' }}>On Time: {hoveredInfo.onTime}</span>
                <span style={{ color: 'var(--late)' }}>Late: {hoveredInfo.late}</span>
                <span style={{ color: 'var(--absent)' }}>Absent: {hoveredInfo.absent}</span>
                <span className="mono" style={{ fontWeight: 600 }}>
                  ({(hoveredInfo.rate * 100).toFixed(0)}%)
                </span>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
