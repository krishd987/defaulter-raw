import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Download,
  Palette,
  RotateCcw,
  Sliders,
  Upload,
} from 'lucide-react';
import { AppSettings } from '../types';
import { THEME_PALETTES } from '../themes';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportXlsx: () => void;
  onImportXlsx: (file: File) => void;
  onResetToExcel: () => void;
  totalTrackedDays: number;
  memberCount: number;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onExportXlsx,
  onImportXlsx,
  onResetToExcel,
  totalTrackedDays,
  memberCount,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Prominent Theme Palettes Section */}
      <div className="card" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px', flexWrap: 'wrap' }}>
          <Palette size={19} style={{ color: 'var(--accent)' }} />
          <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
            Theme Palettes
          </h2>
          <span className="badge mono">{THEME_PALETTES.length} prominent themes</span>
        </div>
        <p style={{ margin: '0 0 18px', fontSize: '13px', color: 'var(--text-muted)' }}>
          Choose any prominent developer &amp; UI palette. Changes apply live across the dashboard and GitHub contribution grid.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
            gap: '12px',
          }}
        >
          {THEME_PALETTES.map((theme, idx) => {
            const isActive = settings.themeId === theme.id;
            return (
              <motion.button
                key={theme.id}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.025, duration: 0.2 }}
                whileHover={{ y: -3, scale: 1.015 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onUpdateSettings({ themeId: theme.id })}
                style={{
                  textAlign: 'left',
                  padding: '14px',
                  borderRadius: '12px',
                  background: theme.vars.bgElevated,
                  color: theme.vars.text,
                  border: `2px solid ${isActive ? theme.vars.accent : theme.vars.border}`,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  boxShadow: isActive
                    ? `0 6px 20px ${theme.vars.accentSoft}, 0 0 0 2px ${theme.vars.accentSoft}`
                    : '0 2px 8px rgba(0,0,0,0.1)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontWeight: 700, fontSize: '14px' }}>{theme.name}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: theme.vars.surface,
                        color: theme.vars.textMuted,
                        border: `1px solid ${theme.vars.border}`,
                      }}
                    >
                      {theme.isDark ? 'DARK' : 'LIGHT'}
                    </span>
                    {isActive && (
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          background: theme.vars.accent,
                          color: theme.vars.accentFg,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Check size={12} strokeWidth={3} />
                      </motion.span>
                    )}
                  </div>
                </div>

                <div style={{ fontSize: '11px', color: theme.vars.textMuted, lineHeight: 1.4 }}>
                  {theme.description}
                </div>

                {/* Live Swatch + Mini GitHub Grid Preview */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingTop: '6px',
                    borderTop: `1px solid ${theme.vars.border}`,
                  }}
                >
                  <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                    {[
                      theme.vars.accent,
                      theme.vars.onTime,
                      theme.vars.late,
                      theme.vars.absent,
                    ].map((c, cIdx) => (
                      <span
                        key={cIdx}
                        style={{
                          width: '13px',
                          height: '13px',
                          borderRadius: '50%',
                          background: c,
                          border: `1px solid ${theme.vars.borderStrong}`,
                        }}
                      />
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
                    {[
                      theme.vars.heat0,
                      theme.vars.heat1,
                      theme.vars.heat2,
                      theme.vars.heat3,
                      theme.vars.heat4,
                    ].map((hc, hIdx) => (
                      <span
                        key={hIdx}
                        style={{
                          width: '11px',
                          height: '11px',
                          borderRadius: '2px',
                          background: hc,
                          border: '1px solid rgba(128,128,128,0.2)',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Preferences & Data Management */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: '16px',
        }}
      >
        {/* Display Preferences */}
        <div className="card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
            <Sliders size={17} style={{ color: 'var(--accent)' }} />
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>Display &amp; Grid Preferences</h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                GitHub Grid Color Mode
              </label>
              <div className="nav-tabs" style={{ width: 'fit-content', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`nav-tab ${settings.heatmapColorMode === 'theme' ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ heatmapColorMode: 'theme' })}
                >
                  {settings.heatmapColorMode === 'theme' && (
                    <motion.span layoutId="heatmode-pill" className="nav-tab-pill" />
                  )}
                  Match Active Theme
                </button>
                <button
                  type="button"
                  className={`nav-tab ${settings.heatmapColorMode === 'github-green' ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ heatmapColorMode: 'github-green' })}
                >
                  {settings.heatmapColorMode === 'github-green' && (
                    <motion.span layoutId="heatmode-pill" className="nav-tab-pill" />
                  )}
                  Classic GitHub Green
                </button>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                Table Row Density
              </label>
              <div className="nav-tabs" style={{ width: 'fit-content' }}>
                <button
                  type="button"
                  className={`nav-tab ${settings.density === 'comfortable' ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ density: 'comfortable' })}
                >
                  {settings.density === 'comfortable' && (
                    <motion.span layoutId="density-pill" className="nav-tab-pill" />
                  )}
                  Comfortable
                </button>
                <button
                  type="button"
                  className={`nav-tab ${settings.density === 'compact' ? 'active' : ''}`}
                  onClick={() => onUpdateSettings({ density: 'compact' })}
                >
                  {settings.density === 'compact' && (
                    <motion.span layoutId="density-pill" className="nav-tab-pill" />
                  )}
                  Compact
                </button>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                On-Time Cutoff Label
              </label>
              <input
                type="text"
                className="input"
                value={settings.cutoffTimeLabel}
                onChange={(e) => onUpdateSettings({ cutoffTimeLabel: e.target.value })}
                placeholder="10:30"
                style={{ width: '140px' }}
              />
              <span style={{ marginLeft: '10px', fontSize: '12px', color: 'var(--text-muted)' }}>
                Matches Excel &quot;Before / After {settings.cutoffTimeLabel || '10:30'}&quot;
              </span>
            </div>
          </div>
        </div>

        {/* Excel Data Sync */}
        <div className="card" style={{ padding: '20px' }}>
          <h3 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: 700 }}>
            Excel Sync &amp; Backup
          </h3>
          <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--text-muted)' }}>
            Pre-loaded from <span className="mono">Attendence sheet.xlsx</span> ({memberCount} members,{' '}
            {totalTrackedDays} {totalTrackedDays === 1 ? 'day' : 'days'} logged). All edits auto-save in your browser.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <button type="button" className="btn btn-primary" onClick={onExportXlsx}>
              <Download size={15} />
              Export to Excel (.xlsx)
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              Import Excel (.xlsx)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onImportXlsx(f);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              className="btn"
              style={{ color: 'var(--absent)' }}
              onClick={onResetToExcel}
            >
              <RotateCcw size={15} />
              Reset to Original Excel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
