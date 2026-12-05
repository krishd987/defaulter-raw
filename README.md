# RAW Attendance Tracker

Session attendance ledger, read-only grid matrix, and member contribution profiles for the RAW 2026–2027 team, backed by `attendance_db.json` and live Excel export (`RAW_Collective_Attendance.xlsx`).

## Quickstart

Requires Node.js 20+ and npm 10+ on Windows, macOS, or Linux.

```bash
git clone <repo-url>
cd defaulter-raw
npm install
npm run dev
```

Open the local URL printed by Vite and unlock with passcode `6969`.

## Usage

1. **Daily Log**: Select or create a session date, mark members as `On Time`, `Late`, or `Absent`, and add session notes. Every change persists to `attendance_db.json` and regenerates `RAW_Collective_Attendance.xlsx`.
2. **Grid Map**: Inspect the full members-by-sessions matrix in read-only mode. Click any date column or cell to jump straight to that session's full Daily Log, or click a member name to open their profile.
3. **Members & Profiles**: Open any member to see their attendance rate, counts, and GitHub-style calendar heatmap. Clicking any session square on the member's calendar redirects to the full attendance log for that date.

## Configuration

| Setting | Source | Default | Effect |
| --- | --- | --- | --- |
| Access passcode | `src/components/LoginPage.tsx` | `6969` | Client-side lock screen passcode stored in `sessionStorage` |
| Cutoff label | `attendance_db.json` (`settings.cutoffTimeLabel`) | `10:30` | Displayed in the header and used as the on-time/late reference |
| Data file | `vite.config.ts` (`dbPath`) | `attendance_db.json` | Primary JSON store; falls back to `src/data/initialData.json` if missing |
| Excel output | `vite.config.ts` (`xlsxPath`) | `RAW_Collective_Attendance.xlsx` | Regenerated on every `POST /api/save-excel` request |

## Failure modes

- **`error TS18003: No inputs were found in config file '/app/tsconfig.json'`**: The `src/` directory is missing from the repository or build context. Ensure `src/` is committed and pushed before building.
- **`'vite' is not recognized as an internal or external command`**: Dependencies have not been installed locally yet. Run `npm install` in the project root first.
- **`500` on `/api/data`**: Neither `attendance_db.json` nor `src/data/initialData.json` exists or contains valid JSON. Restore `attendance_db.json` or `src/data/initialData.json`.

## Scope

This app runs as a Vite dev/preview server with Node middleware for local file persistence (`attendance_db.json` and `RAW_Collective_Attendance.xlsx`) and SSE sync (`/api/events`). It does not include a separate database server or multi-user role-based auth.

## License

Private internal tool for RAW (2026–2027).
