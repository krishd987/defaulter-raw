import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from 'lucide-react';
import { AttendanceRecords, Member } from '../types';
import {
  FULL_MONTH_NAMES,
  MONTH_NAMES,
  formatISODate,
  getDaysInMonth,
  parseISODate,
  SEED_DATE,
  summarizeDay,
} from '../utils/dateUtils';

interface CalendarNavigatorProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  members: Member[];
  records: AttendanceRecords;
}

const YEARS = [2026, 2027];

export const CalendarNavigator: React.FC<CalendarNavigatorProps> = ({
  selectedDate,
  onSelectDate,
  members,
  records,
}) => {
  const selObj = useMemo(() => parseISODate(selectedDate), [selectedDate]);
  const viewYear = selObj.getFullYear();
  const viewMonth = selObj.getMonth();

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDow = new Date(viewYear, viewMonth, 1).getDay();

  const changeMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    if (dt.getFullYear() < 2026 || dt.getFullYear() > 2027) return;
    const maxDay = getDaysInMonth(dt.getFullYear(), dt.getMonth());
    const targetDay = Math.min(selObj.getDate(), maxDay);
    onSelectDate(formatISODate(new Date(dt.getFullYear(), dt.getMonth(), targetDay)));
  };

  const selectYearMonth = (year: number, month: number) => {
    const maxDay = getDaysInMonth(year, month);
    const targetDay = Math.min(selObj.getDate(), maxDay);
    onSelectDate(formatISODate(new Date(year, month, targetDay)));
  };

  return (
    <div className="card" style={{ padding: '16px' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '12px',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CalendarIcon size={16} style={{ color: 'var(--accent)' }} />
          <span style={{ fontWeight: 600, fontSize: '14px' }}>
            {FULL_MONTH_NAMES[viewMonth]} {viewYear}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            className="btn"
            style={{ padding: '4px 8px', fontSize: '12px' }}
            onClick={() => onSelectDate(SEED_DATE)}
            title="Jump to Dec 2, 2026 (Excel seed date)"
          >
            Dec 2
          </button>
          <button
            type="button"
            className="btn"
            style={{ padding: '4px 6px' }}
            onClick={() => changeMonth(-1)}
            disabled={viewYear === 2026 && viewMonth === 0}
            aria-label="Previous month"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            className="btn"
            style={{ padding: '4px 6px' }}
            onClick={() => changeMonth(1)}
            disabled={viewYear === 2027 && viewMonth === 11}
            aria-label="Next month"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      {/* Year + Month Quick Switcher (All months 2026 - 2027) */}
      <div style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
        {YEARS.map((yr) => (
          <button
            key={yr}
            type="button"
            className={`nav-tab ${viewYear === yr ? 'active' : ''}`}
            style={{
              flex: 1,
              justifyContent: 'center',
              padding: '4px 8px',
              fontSize: '12px',
              border: '1px solid var(--border)',
            }}
            onClick={() => selectYearMonth(yr, viewMonth)}
          >
            {yr}
          </button>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(6, 1fr)',
          gap: '4px',
          marginBottom: '12px',
        }}
      >
        {MONTH_NAMES.map((mName, mIdx) => {
          const isCurrent = mIdx === viewMonth;
          const prefix = `${viewYear}-${String(mIdx + 1).padStart(2, '0')}-`;
          const hasLogs = Object.keys(records).some((d) => d.startsWith(prefix));
          return (
            <button
              key={mName}
              type="button"
              onClick={() => selectYearMonth(viewYear, mIdx)}
              style={{
                padding: '4px 2px',
                fontSize: '11px',
                fontWeight: isCurrent ? 700 : 500,
                borderRadius: '6px',
                border: `1px solid ${isCurrent ? 'var(--accent)' : 'var(--border)'}`,
                background: isCurrent ? 'var(--accent-soft)' : 'var(--surface)',
                color: isCurrent ? 'var(--accent)' : 'var(--text-muted)',
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              {mName}
              {hasLogs && (
                <span
                  style={{
                    position: 'absolute',
                    top: '2px',
                    right: '3px',
                    width: '4px',
                    height: '4px',
                    borderRadius: '50%',
                    background: 'var(--on-time)',
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Day Headers */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: '4px',
          marginBottom: '4px',
          textAlign: 'center',
          fontSize: '11px',
          color: 'var(--text-subtle)',
          fontWeight: 600,
        }}
      >
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>

      {/* Days Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px' }}>
        {Array.from({ length: firstDow }).map((_, i) => (
          <div key={`empty-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, idx) => {
          const day = idx + 1;
          const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const isSelected = iso === selectedDate;
          const sum = summarizeDay(iso, members, records);
          const hasData = sum.markedCount > 0;

          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(iso)}
              style={{
                height: '32px',
                borderRadius: '7px',
                border: `1px solid ${
                  isSelected
                    ? 'var(--accent)'
                    : hasData
                    ? 'color-mix(in srgb, var(--on-time) 40%, var(--border))'
                    : 'transparent'
                }`,
                background: isSelected
                  ? 'var(--accent)'
                  : hasData
                  ? 'var(--on-time-soft)'
                  : 'var(--surface)',
                color: isSelected ? 'var(--accent-fg)' : 'var(--text)',
                fontSize: '12px',
                fontWeight: isSelected ? 700 : 500,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
              }}
              title={
                hasData
                  ? `${iso}: ${sum.onTime + sum.late}/${sum.totalMembers} present`
                  : iso
              }
            >
              <span>{day}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
