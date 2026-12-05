import React from 'react';
import { motion } from 'framer-motion';
import { Flame, Mail, X } from 'lucide-react';
import { AttendanceRecords, Member } from '../types';
import { computeMemberStats } from '../utils/dateUtils';
import { GitHubGrid } from './GitHubGrid';

interface MemberModalProps {
  member: Member;
  allMembers: Member[];
  records: AttendanceRecords;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onClose: () => void;
}

export const MemberModal: React.FC<MemberModalProps> = ({
  member,
  allMembers,
  records,
  selectedDate,
  onSelectDate,
  onClose,
}) => {
  const stats = computeMemberStats(member.id, records);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        className="card"
        style={{
          width: '100%',
          maxWidth: '940px',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '22px',
          background: 'var(--bg-elevated)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.5)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>{member.name}</h2>
              <span className="badge">{member.category}</span>
              <span className="badge" style={{ color: 'var(--accent)' }}>
                {member.role}
              </span>
            </div>
            {member.email && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginTop: '6px',
                  fontSize: '12px',
                  color: 'var(--text-muted)',
                }}
              >
                <Mail size={13} />
                <span className="mono">{member.email}</span>
              </div>
            )}
            {member.departments.length > 0 && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                {member.departments.map((d) => (
                  <span key={d} className="badge" style={{ fontSize: '10px' }}>
                    {d}
                  </span>
                ))}
              </div>
            )}
          </div>

          <motion.button
            whileTap={{ scale: 0.9 }}
            type="button"
            className="btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </motion.button>
        </div>

        {/* Member KPIs */}
        <div className="kpi-grid" style={{ marginBottom: '16px', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <div className="card" style={{ padding: '12px 14px', background: 'var(--surface)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Attendance Rate</div>
            <div className="mono" style={{ fontSize: '22px', fontWeight: 700, color: 'var(--on-time)' }}>
              {(stats.attendanceRate * 100).toFixed(1)}%
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
              {stats.onTime + stats.late} of {stats.trackedDays} days
            </div>
          </div>

          <div className="card" style={{ padding: '12px 14px', background: 'var(--surface)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>On Time vs Late</div>
            <div className="mono" style={{ fontSize: '20px', fontWeight: 700 }}>
              <span style={{ color: 'var(--on-time)' }}>{stats.onTime}</span>
              <span style={{ color: 'var(--text-subtle)', margin: '0 6px' }}>/</span>
              <span style={{ color: 'var(--late)' }}>{stats.late}</span>
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
              Absent: {stats.absent}
            </div>
          </div>

          <div className="card" style={{ padding: '12px 14px', background: 'var(--surface)' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Flame size={12} style={{ color: 'var(--late)' }} />
              Current Streak
            </div>
            <div className="mono" style={{ fontSize: '22px', fontWeight: 700 }}>
              {stats.currentStreak}d
            </div>
            <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
              Best: {stats.longestStreak}d
            </div>
          </div>
        </div>

        {/* Personal GitHub Grid */}
        <GitHubGrid
          members={allMembers}
          records={records}
          selectedDate={selectedDate}
          onSelectDate={(d) => {
            onSelectDate(d);
            onClose();
          }}
          memberFilter={member}
          compact
        />
      </motion.div>
    </motion.div>
  );
};
