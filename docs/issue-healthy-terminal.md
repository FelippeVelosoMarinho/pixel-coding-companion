# GitHub issue draft — Healthy Terminal (integrated tab)

Use the **Title** and **Body** below on the Pixel Companion repository (or your fork).

---

## Title

```
feat: "Healthy Terminal" tab — system health, Docker monitor, and performance guidance
```

---

## Body

```markdown
## Problem

Developers running **long AI agent sessions** in Pixel Companion often hit **opaque slowdowns**: high CPU or memory from a stray process, **Docker containers** consuming resources, or **disk pressure** — without any **in-product** place to see OS and container state next to their terminals. Today they must rely on **external tools** (Activity Monitor, Docker Desktop, `htop`, etc.), which **breaks focus** and makes it hard to tell whether slowness comes from **Pixel’s own terminals**, a **container**, or something unrelated.

There is **no single Pixel surface** that (1) surfaces **live machine signals**, (2) gives **actionable guidance** tuned to agent workflows, and (3) offers a **Docker-aware** view **inside the same app** — all while staying aligned with Pixel’s **visual language** and **trust** model (explicit confirmations for destructive actions).

---

## Summary

Add a **first-class tab inside Pixel Companion** — **Healthy Terminal** — dedicated to local machine health and performance as it relates to coding-agent workflows. This is **not a separate desktop app**: metering, alerts, process oversight, and Docker visibility should ship **inside the same Electron shell** as the rest of Pixel, reachable from the **left activity rail** alongside Vaults and project controls.

The experience should mirror Pixel’s existing **visual identity**: dark, terminal-adjacent layout, familiar card and panel patterns, **resizable regions** where it makes sense, and **accent / project coloring** consistent with current surfaces (companion store cards, onboarding, terminal panes).

Include a **Docker-focused monitor** on this tab, **inspired by Docker Desktop**: running containers, clear status, resource hints where technically feasible, and safe actions (start/stop/restart) behind explicit confirmation dialogs — never silent destructive operations.

Also include an **optimization & guidance** area that turns live signals (CPU pressure, memory, disk, noisy processes, container load) into **short, actionable suggestions** aimed at keeping **Pixel Companion sessions** (terminals, agents, companion bridge) responsive on the user’s machine.

---

## Motivation

Pixel is strong at **agent terminals, Codex context HUD, vaults, and companion UX**, but developers still lack a **unified, in-product** view of **what the OS and containers are doing** while long agent sessions run. A dedicated tab keeps that context **next to the workflows** without sending users to external system monitors or another installer.

Consolidating this into Pixel avoids splitting configuration, tokens, and updates across multiple products.

---

## Proposed UX

### Navigation

- New **activity-bar entry** (icon + label, e.g. **“Healthy Terminal”** or **“Health”**) opening a **full main-area view** comparable in structure to existing Pixel screens (not a small overlay).

### Layout (align with current Pixel patterns)

- **Header**: title, **backend/telemetry connection status** (live / degraded / offline), optional link to troubleshooting.
- **System snapshot**: CPU, memory, and disk usage using the same **meter / bar language** as the Terminal Context HUD where appropriate.
- **Signals & alerts**: recent issues (e.g. sustained CPU, memory pressure) with timestamp, process name, PID when available.
- **Top processes**: sortable list; when feasible, **annotate rows** that map to **Pixel-managed terminals** so users see whether load comes from their agent session or something else.
- **Optimization strip**: concise, **deterministic or rule-based** recommendations (MVP without LLM) — e.g. memory pressure → suggest closing idle terminals; disk almost full → suggest pruning Docker data; high container CPU → surface the container name. Copy should **help Pixel run smoothly**, not generic OS housekeeping spam.

### Docker section (Docker Desktop–like)

- Same tab: dedicated **panel or sub-navigation** for Docker.
- **Running containers**: name, image, state, port summary.
- **Resource hints** per container when the integration supports it.
- **Actions**: start / stop / restart only after **explicit user confirmation**.
- **Graceful empty state** when the Docker daemon is unavailable (same tone as other Pixel empty states).

### Security & trust

- **No autonomous** process termination by an LLM. Any kill/suspend-style action must be **user-initiated** and follow a clear confirmation path.
- Docker actions remain **explicit and confirmed**.

---

## Technical direction (in-product integration)

1. **Embed** the monitoring and control stack **inside Pixel Companion’s architecture** (main process for privileged operations, preload bridge, renderer UI) — one install, one update channel.
2. **Metrics pipeline**: local collection (e.g. psutil-class probes from a bundled agent/runtime or equivalent) with **streaming or polling** to the renderer; persist the same **security boundaries** (token-scoped or local-only IPC) as appropriate for process-sensitive actions.
3. **Docker**: implement in the **Electron main process** (Docker Engine API or CLI), expose a **narrow, typed IPC API** to the tab; feature-flag if optional dependencies are heavy.
4. **Single runtime**: avoid requiring users to install or launch a **separate** “health” application; startup, permissions, and defaults live under Pixel’s existing config story.

*Implementation may reuse or adapt logic from [HealthyKernel](https://github.com/FelippeVelosoMarinho/HealthyKernel) as a **library or internal service** merged into the Pixel codebase, rather than shipping a standalone HealthyKernel app.*

---

## Acceptance criteria (MVP)

- [ ] **Healthy Terminal** available as a **new tab** from the activity rail, integrated into Pixel Companion.
- [ ] **Live system metrics** and **recent alerts/signals** visible on the page.
- [ ] **Docker** subsection with at least: list of running containers, safe start/stop with confirmation, clear offline/unavailable state.
- [ ] **Optimization / guidance** block with rule-based, non-LLM suggestions tied to real signals.
- [ ] Visual design **consistent** with existing Pixel surfaces (spacing, borders, typography, accents).
- [ ] No separate companion app required for core functionality.

---

## Non-goals (first iteration)

- Full Docker Desktop feature parity (Kubernetes UI, registry browser, etc.).
- LLM-driven automatic process or container termination.

---

## Open questions

- **Platform matrix**: Linux / macOS / Windows parity for Docker and OS metrics adapters.
- **Correlation**: best way to match **OS PIDs** to **Pixel terminal sessions** without fragile heuristics.
- Whether guidance copy should be **localized** later.

---

**Reference (prior art / code to draw from)**  
https://github.com/FelippeVelosoMarinho/HealthyKernel
```

---

## Notas (mantido fora do body da issue)

- O repositório HealthyKernel aparece só como **referência técnica**, não como produto a instalar à parte.
