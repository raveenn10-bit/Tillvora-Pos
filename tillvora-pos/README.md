# TILLVORA POS (desktop)

Offline billing, stock and accounts for shops. Tauri v2, React, TypeScript, Rust and SQLite, installed with NSIS. Version 1.1.0.

- `src/` screens. They hold no prices, totals or permissions of their own.
- `src-tauri/core/` the engine. Every action goes through `Core::invoke`, which checks the signed-in user first.
- `src-tauri/core/migrations/` forward-only, checksummed. `003` is optional demonstration data.
- `src-tauri/src/` a thin Windows shell around the engine.
- `src-tauri/dev-bridge/` serves the engine to a browser for tests. Never shipped.

Money is whole cents and quantities are millionths, so nothing is rounded by floating point. A day follows Sri Lanka time.

Start with `docs/INSTALLATION_AND_BUILD_GUIDE.md`. Test results, known limits and the audit closure are in `../docs`.
