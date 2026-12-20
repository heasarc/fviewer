# AGENTS.md — FViewer Project Guide

> **For AI coding agents.** Be brief. Write clear, human-readable code. Don't over-explain. Don't add unnecessary comments. When in doubt, ask the user — don't guess.

---

## What This Project Is

FViewer is a browser-based astronomical FITS file viewer replacing desktop tools like `fv` and `ds9`. It's a hybrid Python + React app:

- **Frontend:** React 19 + TypeScript + Vite, rendered in the browser with WASM-powered FITS/VOTable processing.
- **Backend:** FastAPI (Python) serving the built frontend, managing WebSockets, proxying HTTP.
- **Python Client:** A synchronous class (`FViewer`) that controls the browser UI from Jupyter notebooks via REST/WebSocket.

---

## Repository Layout

```
fviewer/                    # Python package (backend + API client)
  __init__.py               # Single source of truth for __version__
  server.py                 # FastAPI app — WebSocket, auth, CORS, static serving
  api.py                    # Python client class (FViewer) — Jupyter-facing REST client
  cli.py                    # CLI entry point (`fviewer` command)
  plugins/                  # Python API mixins (ImageControlMixin, RegionsMixin, DataCubeMixin)
  server_plugins/           # FastAPI routers (file_system, tap_proxy, upload)
  static/                   # Built frontend assets (generated — do not edit)

frontend/                   # React/TypeScript frontend
  src/
    main.tsx                # Entry point — imports and inits all plugins before React renders
    App.tsx                 # Layout shell with ExtensionSlots — no business logic here
    theme.css               # Dark/light theme using CSS variables (--fv-bg, --fv-panel, etc.)
    core/
      FViewerContext.tsx     # Global React context — all shared state lives here
      CommandRegistry.tsx    # Decoupled WebSocket command routing (register/unregister/execute)
      PluginManager.tsx      # UI extension slot system (registerUI / ExtensionSlot component)
    components/
      FitsImage.tsx          # Canvas FITS renderer, image colorbar, and manual contrast/bias controls
      VirtualTable.tsx       # Zero-dependency virtualized grid for massive binary tables
      FitsPlot.tsx           # uPlot scatter, line, histogram, heatmap, and CDF plots
      ViewMenuToggle.tsx     # Shared accessible toggle for panels in the View menu
      RegionOverlay.tsx      # SVG overlay for region drawing/dragging on the canvas
      VectorModal.tsx        # DOM-virtualized popup for multi-dim array cells
      FitsHeaderModal.tsx    # FITS header viewer/editor modal
      ServerFileModal.tsx    # Server-side file browser modal
      ChecksumVerification.tsx  # FITS checksum verification UI
    hooks/
      useFits.ts             # FITS worker communication hook
      useVOTable.ts          # VOTable worker communication hook
      useRegions.ts          # Region drawing/editing state machine
      useWebSocket.ts        # WebSocket connection management
      useCommandHandler.ts   # Bridges WebSocket messages to CommandRegistry
      useCoreCommands.ts     # Registers built-in commands (load_file, etc.)
    plugins/                 # Self-contained UI plugins (see Plugin Architecture below)
    workers/
      fits.worker.ts         # Thin Web Worker wrapper for fits.core
      fits.core.ts           # FITS processing logic (wraps cfitsio WASM)
      vo.worker.ts           # Thin Web Worker wrapper for vo.core
      vo.core.ts             # VOTable processing logic (wraps cds-votable-rust WASM)
    utils/
      colormaps.ts           # Shared colormap options and procedural DS9-inspired RGB LUTs
      cdf.ts                 # Cumulative and complementary distribution data preparation
      stretches.ts           # Pixel stretch functions (Linear, Log, Sqrt, ASINH)
      regionUtils.ts         # DS9 region format parser/serializer + WCS conversion

  tests/                     # Frontend test files mirror src/ structure
    utils/PluginTestWrapper.tsx  # Mock context helper for isolated plugin testing

tests/                       # Python backend tests (pytest)
tests_e2e/                   # End-to-end tests (pytest-playwright)
docs/                        # MkDocs documentation source
pyproject.toml               # Python package config (hatchling)
frontend/package.json        # Frontend dependencies and scripts
```

---

## Architecture in Brief

### Three Pillars of the Frontend

1. **FViewerContext** — Global state container. Everything shared (fileName, hduList, activeHdu, imageData, regions, workers, etc.) lives here. Plugins access it via `useCore()`.

2. **CommandRegistry** — WebSocket command router. Plugins register handlers: `commandRegistry.register('set_colormap', handler)`. No switch statements. Commands are `snake_case` strings.

3. **PluginManager** — UI extension slots. Plugins call `pluginManager.registerUI('slot:name', <Component />)`. `App.tsx` renders `<ExtensionSlot name="slot:name" />` in the layout.

### Data Flow

```
Python Client (api.py)
  → HTTP POST to FastAPI (server.py)
    → WebSocket to React (useCommandHandler)
      → CommandRegistry dispatches to plugin handler
        → Plugin updates FViewerContext state
          → React re-renders
```

For replies, the same path runs in reverse via `sendReply`.

### Web Workers

Business logic lives in `*.core.ts` (testable on main thread). Thin `*.worker.ts` wrappers enable background threading. Both FITS and VOTable workers return `Transferable` ArrayBuffers with an identical message contract, so the React layer doesn't care which data source is active.

### Python API — Mixin Pattern

```python
class FViewer(ImageControlMixin, RegionsMixin, DataCubeMixin):
    ...
```

Each mixin in `fviewer/plugins/` adds methods (`get_colormap`, `add_region`, etc.). The base class in `api.py` provides `_send()` for HTTP POST communication. Keep the namespace flat — no nested objects.

### FastAPI Server — Router Pattern

Server plugins in `fviewer/server_plugins/` are `APIRouter` instances imported and included in `server.py`. Each handles a specific concern (filesystem access, TAP proxy, upload).

---

## Plugin Architecture (Frontend)

Every frontend plugin follows this exact pattern:

```
frontend/src/plugins/NamePlugin.tsx
```

**Three parts:**

1. **Internal component** (not exported) — uses `useCore()` for state, registers commands in `useEffect` with cleanup.
2. **Init function** (exported) — calls `pluginManager.registerUI('slot:name', <Component />)`.
3. **Registration in main.tsx** — import and call `initNamePlugin()` before `createRoot`.

**Existing plugins:** PlotterPlugin, HDUExplorerPlugin, HeaderEditorPlugin, ServerFilePlugin, ImageControlPlugin, RegionToolbarPlugin, TransformPlugin, DataCubePlugin, ZoomPlugin, TAPQueryPlugin, ChecksumPlugin.

`PlotterPlugin` supports scatter, line, histogram, multi-series, heatmap, and CDF/CCDF plots. Heatmaps bin two selected columns into a bounded grid. `FitsImage` shows a responsive colorbar; right-drag changes contrast and bias without changing its data limits, and its reset button restores the transfer curve.

### Available Extension Slots

| Slot | Location |
|---|---|
| `menubar:left` | Left side of top navbar |
| `menubar:file` | Inside File dropdown |
| `menubar:edit` | Inside Edit dropdown |
| `menubar:view` | Inside View dropdown |
| `menubar:menus` | New top-level menus |
| `menubar:mobile` | Mobile-only navbar items |
| `menubar:right` | Right side of navbar |
| `workspace:left` | Left sidebar |
| `workspace:right` | Right sidebar |
| `fitsimage:toolbar:left` | Left of image toolbar |
| `fitsimage:toolbar` | Center of image toolbar |
| `fitsimage:toolbar:right` | Right of image toolbar |

---

## Adding a New Plugin (Full Stack)

### Frontend Plugin

1. Create `frontend/src/plugins/NamePlugin.tsx` — component + init function.
2. Add import and `initNamePlugin()` call in `frontend/src/main.tsx`.
3. If new shared state is needed, add it to `FViewerContext.tsx` (interface + useState + value) and to `tests/utils/PluginTestWrapper.tsx` (mock).
4. Create `frontend/tests/plugins/NamePlugin.test.tsx`.

### Python API Mixin (if the plugin needs Python control)

1. Create `fviewer/plugins/my_feature.py` with a mixin class.
2. Add the mixin to the `FViewer` class inheritance in `api.py`.
3. Add tests in `tests/test_plugin_my_feature.py`.

### Server Plugin (if backend routes are needed)

1. Create `fviewer/server_plugins/my_feature.py` with an `APIRouter`.
2. Import and include the router in `server.py`.
3. Add tests in `tests/test_plugin_my_feature.py`.

---

## Styling

- Bootstrap 5 CSS + Icons only (no React-Bootstrap). Custom theme in `theme.css`.
- CSS classes use `fv-` prefix for custom styles (`fv-btn`, `fv-dropdown-menu`, etc.).
- Dark compact aesthetic. Use CSS variables (`--fv-bg`, `--fv-panel`, `--fv-text`, etc.).
- Minimize dependencies — no extra CSS libraries.

---

## Testing

### What to Run

| Changed files | Command |
|---|---|
| `fviewer/**/*.py` | `pytest` (from repo root) |
| `frontend/src/**` | `cd frontend && npx vitest run` |
| Both Python + frontend | Both commands above |
| UI behavior / integration | `pytest tests_e2e/` (requires built frontend) |

### Single file/test

```bash
pytest tests/test_server.py::test_function_name
cd frontend && npx vitest run tests/plugins/NamePlugin.test.tsx
```

### Coverage

- Python: `pytest` auto-reports coverage (configured in pyproject.toml). Target: 100%.
- Frontend: `cd frontend && npx vitest run --coverage`. V8 provider, HTML report in `frontend/coverage/`.

### Frontend Test Patterns

- Use `renderPluginSlot(initFn, slotName, contextOverrides)` from `PluginTestWrapper.tsx`.
- Pass mock setters as context overrides to assert state changes.
- Use returned `executeCommand(cmd, sendReplyMock)` to test WebSocket handlers.
- Always `cleanup()` in `afterEach`.
- Worker logic (`*.core.ts`) is tested synchronously on the main thread — no worker mocking needed.

### Python Test Patterns

- Backend: `httpx` async client + `pytest-asyncio`. WebSocket tests use pure `asyncio` mocks, not `TestClient`.
- API client: `responses` library to mock HTTP calls.
- Security: `monkeypatch` + `tmp_path` for path traversal tests.

---

## Building

```bash
cd frontend && npm run build
```

This syncs the version from `fviewer/__init__.py` → `package.json` → `App.tsx`, then runs `tsc -b && vite build`. Output goes to `fviewer/static/`.

**Version bumps:** Edit only `fviewer/__init__.py`. The next build propagates it.

---

## CI

GitHub Actions (`.github/workflows/tests.yml`) runs on every push/PR:

1. Frontend tests (`npx vitest run --coverage`)
2. Build frontend (`npm run build`)
3. Python tests (`pytest`)
4. E2E tests (`pytest tests_e2e/`)

---

## Security Boundaries

- **Filesystem jailing:** All file-serving endpoints use `pathlib.Path.is_relative_to()` to confine access to the workspace root (or explicitly allowed dirs).
- **Auth:** Control endpoints require `JUPYTERHUB_API_TOKEN`.
- **CORS:** Regex-based middleware for dynamic Jupyter ports. WebSocket validates `Origin` vs `Host`.
- **Payload validation:** All incoming WebSocket payloads are type-checked before mutating state.

---

## Key Conventions

- **Don't guess.** If you're unsure about existing behavior, ask the user or read the code first.
- **Preserve existing behavior** unless explicitly changing it.
- **Copyright header:** `# Copyright 2026, University of Maryland, All Rights Reserved` on all new Python files. `// Copyright 2026, University of Maryland, All Rights Reserved` on new TS/TSX files (follow existing files).
- **Python style:** Flake8 compliant. Type hints. Docstrings on public methods.
- **TypeScript style:** ESLint + React hooks rules. Strict types. No `any` unless wrapping external WASM.
- **Naming:** Python = `snake_case`. TS components = `PascalCase`. Commands = `snake_case` strings. Plugin files = `PascalCasePlugin.tsx`.
- **Dependencies:** Minimize them. Don't add packages without good reason.
- **Comments:** Only when something genuinely needs clarification. Don't narrate obvious code.
