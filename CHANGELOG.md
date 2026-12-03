# Changelog

## 0.5.1 — Unreleased

### Added

- Root README with install/run instructions and a fictional sales demo file.
- GitHub Actions checks for backend tests, frontend lint, and frontend build.
- Configurable API origins and frontend API base URL.

### Fixed

- Read-only SQLite connections now use portable file URLs, including on Windows.
- Plain text and Markdown citations expose the complete extracted document section.
- Frontend lint errors caused by synchronous state updates in effects.

### Verification

- Backend: `python -m unittest discover -s tests -v` (43 tests pass).
- Frontend: `npm run lint` and `npm run build` pass.
- The production build still reports a large JavaScript chunk warning; the build succeeds.

## 0.5.0

Initial documented security and spreadsheet intelligence prototype.
