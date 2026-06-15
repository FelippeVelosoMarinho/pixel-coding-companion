# Planner — i18next internationalization (en · es · pt-BR)

Documento de planeamento para internacionalizar o **Pixel Companion** com **i18next** como motor central e **react-i18next** na camada renderer, cobrindo **inglês (en)**, **espanhol (es)** e **português do Brasil (pt-BR)**.

---

## Title (issue / epic opcional)

```
feat(i18n): i18next + locales en, es, pt-BR
```

---

## Body

```markdown
## Problem

Pixel Companion’s UI is **English-only** (hardcoded strings in React, `aria-label`s, placeholders, menus). To serve **English**, **Spanish**, and **Brazilian Portuguese** audiences **without forking the product**, we need a **single internationalization pipeline**, predictable **JSON resources**, and rules for **Electron + renderer** so language choice is consistent across windows and persists across sessions.

---

## Summary

Adopt **i18next** as the **internationalization framework** and **react-i18next** for React bindings. Ship three locale packs (**`en`**, **`es`**, **`pt-BR`**) as JSON files organized by **namespace** (feature modules). **Default/fallback** language: `en`. Expose a **language setting** under Configs (and optionally follow OS locale on first run via Electron).

**Goals**

- One key → three translations, same UI layout (watch for longer strings in ES/PT-BR).
- Accessibility: every user-visible string including **`aria-label`**, **`title`**, **`placeholder`**, button text, and errors should resolve through i18n where it is not a proper noun / code literal.
- Main process (menus, dialogs, tray) should use the **same keys** or a **`main`** namespace fed from shared JSON (bundled or read from disk).

---

## Technical stack

| Package | Role |
|--------|------|
| **`i18next`** | Core: namespaces, fallback chain, interpolation, pluralization |
| **`react-i18next`** | `useTranslation`, `Trans`, context for React tree |
| **`i18next-http-backend`** *(optional)* | Lazy-load JSON per namespace in web builds |
| **`i18next-fs-backend` / custom** *(Electron)* | Load JSON from `app.getAppPath()` / `extraResources` if not bundling all at build time |

**Recommended for Pixel (Electron)**

- **MVP — bundle all locales:** import JSON in a barrel file or use Vite `import.meta.glob` for `../locales/{{lng}}/{{ns}}.json` and pass resources into `i18next.init`.
- **Later — lazy-load namespaces:** dynamic import when opening a heavy screen (companion store, onboarding).

**Initialization sketch (renderer)**

```ts
// i18n.ts
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import enCommon from '../locales/en/common.json'
import enActivity from '../locales/en/activity.json'
// ... or glob import

void i18n.use(initReactI18next).init({
  lng: storedLng ?? 'en',
  fallbackLng: 'en',
  supportedLngs: ['en', 'es', 'pt-BR'],
  ns: ['common', 'activity', 'loading', 'onboarding', 'workspace', 'terminal', 'vault', 'companion', 'companionStore', 'dictation', 'configs', 'prompts', 'session', 'starter', 'changes', 'markdown'],
  defaultNS: 'common',
  interpolation: { escapeValue: false },
  resources: {
    en: { common: enCommon, activity: enActivity /* ... */ }
    // es, pt-BR idem or loaded async
  }
})
export default i18n
```

**Usage in components**

```tsx
import { useTranslation } from 'react-i18next'

function Example() {
  const { t } = useTranslation('activity')
  return <nav aria-label={t('aria.primaryNavigation')}>{t('sidebar.terminal')}</nav>
}
```

**Interpolation & pluralization**

```ts
t('session.topProcesses', { count: n })
// common.json: "topProcesses": "Top {{count}} processes"
// plural forms: key_one / key_other (i18next plural rules) per locale
```

**Electron main ↔ renderer locale**

1. On startup, **preload** exposes `getInitialLanguage(): Promise<'en'|'es'|'pt-BR'>` reading `app.getLocale()` + persisted user override from **secure store / JSON in userData**.
2. On user change in Configs, call **`i18n.changeLanguage(lng)`** and **IPC** to main to update **`app.setLocale`** (if used) and rebuild **native menus** if any.

**Key naming**

- **snake_case.path** or **camelCase** segments: `workspace.rail.projects`, `onboarding.step.agentTitle`.
- Keep **stable keys**; change English copy without renaming keys.

---

## Directory layout (repository)

```text
pixel-coding-companion/
  src/renderer/src/
    i18n/
      i18n.ts              # init
      types.ts             # keyof resources for type-safe keys (optional)
    locales/
      en/
        common.json
        activity.json
        loading.json
        onboarding.json
        workspace.json
        terminal.json
        vault.json
        companion.json
        companionStore.json
        dictation.json
        configs.json
        prompts.json
        session.json
        starter.json
        changes.json
        markdown.json
        menu.json            # if main process consumes copy
      es/
        (same files)
      pt-BR/
        (same files)
```

Mirror the same structure if **main process** loads strings: either import from `locales/*/menu.json` in a small shared package or duplicate **menu.json** in `src/main/i18n/`.

---

## Namespace catalog & key map (JSON mapping)

Below: **`key`** → **English source string** (default `en` JSON value). **es** / **pt-BR** files use the **same keys** with translated values.

### `common.json` — shared chrome

| Key | English (`en`) |
|-----|----------------|
| `actions.save` | Save |
| `actions.cancel` | Cancel |
| `actions.close` | Close |
| `actions.delete` | Delete |
| `actions.add` | Add |
| `actions.edit` | Edit |
| `actions.remove` | Remove |
| `actions.back` | Back |
| `actions.next` | Next |
| `actions.finish` | Finish |
| `actions.confirm` | Confirm |
| `actions.open` | Open |
| `actions.copy` | Copy |
| `actions.search` | Search |
| `actions.filter` | Filter |
| `actions.refresh` | Refresh |
| `actions.reset` | Reset |
| `states.loading` | Loading… |
| `states.saving` | Saving… |
| `states.error` | Something went wrong |
| `states.empty` | Nothing here yet |
| `units.seconds` | s |
| `units.minutes` | m |
| `units.hours` | h |

### `activity.json` — activity rail (`ActivitySidebar`, `App.tsx` labels)

| Key | English (`en`) |
|-----|----------------|
| `aria.primaryNavigation` | Primary navigation |
| `sidebar.terminal` | Terminal workspace |
| `sidebar.companions` | Companion selector |
| `sidebar.prompts` | Prompt templates |
| `sidebar.dictation` | Dictation history |
| `sidebar.vaults` | Vaults |
| `sidebar.configs` | Configs |

### `loading.json` — splash / boot

| Key | English (`en`) |
|-----|----------------|
| `setup.label` | Loading setup |
| `setup.title` | Loading workspace config |
| `companions.label` | Loading companions |
| `companions.title` | Loading companions |

### `session.json` — terminal sessions (`sessionDisplay.ts`, rail copy)

| Key | English (`en`) |
|-----|----------------|
| `kind.ai` | AI |
| `kind.shell` | Shell |
| `kind.dev_server` | Dev Server |
| `kind.logs` | Logs |
| `kind.test` | Test |
| `kind.custom` | Custom |
| `status.starting` | Starting |
| `status.running` | Running |
| `status.done` | Done |
| `status.error` | Error |
| `project.summary` | `{{count}} configured {{terminals}} - {{description}}` |
| `project.terminal_one` | terminal |
| `project.terminal_other` | terminals |
| `project.noDescription` | No description |
| `terminal.commandDetail` | `{{command}} - {{cwd}}` |
| `terminal.interactiveShell` | interactive shell |
| `terminal.homeFolder` | home folder |
| `duration.lessThanSecond` | <1s |
| `duration.seconds` | `{{count}}s` |
| `duration.minutesSeconds` | `{{minutes}}m {{seconds}}s` |
| `duration.minutes` | `{{count}}m` |
| `duration.hoursMinutes` | `{{hours}}h {{minutes}}m` |
| `duration.hours` | `{{count}}h` |
| `startPixel.terminal_one` | terminal |
| `startPixel.terminal_other` | terminals |

### `workspace.json` — project rail & modals

| Key | English (`en`) |
|-----|----------------|
| `rail.section.projects` | Projects |
| `rail.section.actions` | Workspace actions |
| `rail.section.configured` | Configured terminals |
| `rail.section.running` | Running sessions |
| `rail.resize.projects` | Resize projects |
| `rail.resize.configured` | Resize configured terminals |
| `modal.workspace.title` | Workspace settings |
| `modal.workspace.pathPlaceholder` | /path/to/workspace |
| `modal.terminal.title` | Terminal settings |
| `panel.sessionPreview` | Session preview |

### `onboarding.json` — first-run wizard (`OnboardingFlow`)

| Key | English (`en`) |
|-----|----------------|
| `aria.panel` | Initial setup |
| `aria.steps` | Setup steps |
| `aria.parameterExamples` | Parameter examples |
| `placeholder.agentCommand` | Codex |
| `placeholder.agentArgs` | --full-auto |
| `placeholder.sessionName` | my-agent |
| `placeholder.projectName` | My project |
| `placeholder.projectDescription` | Frontend, backend, agent work... |
| *(add per-step titles, subtitles, button labels from component)* | … |

### `starter.json` — starter companion (`StarterSelectionPage`)

| Key | English (`en`) |
|-----|----------------|
| `aria.panel` | Choose starter companion |
| `heading.title` | Choose your starter companion |
| `heading.subtitle` | Pick the first companion that will grow with your coding sessions. |
| `cta.starting` | Starting... |
| `cta.startWith` | Start with {{name}} |

### `startWorkspace.json` — `StartWorkspaceModal` (optional separate file or merge `workspace`)

| Key | English (`en`) |
|-----|----------------|
| `aria.filters` | Start selection filters |
| `aria.pixelLauncher` | Pixel launcher agent |
| `pixelLauncherHint` | Keep this on for {{agent}} terminals if you want companion context and XP fallback to work. |

### `terminal.json` — terminals UI (`TerminalPane`, `TerminalContextHud`, strip ANSI messages)

| Key | English (`en`) |
|-----|----------------|
| `contextHud.aria` | Codex context |
| `contextHud.status.compact_soon` | Compact soon |
| `contextHud.status.danger` | Danger zone |
| `contextHud.status.filling` | Filling |
| `contextHud.status.flow` | Flow |
| `contextHud.status.unknown` | Waiting |
| `contextHud.contextPercent` | Context {{percent}}% |
| `contextHud.contextUnknown` | Context -- |
| `exit.message` | [process exited with code {{code}}] |
| *(Codex-specific labels may stay if product decision)* | … |

### `vault.json` — vault rail & editor (`VaultRail`, `VaultWorkspacePanel`)

| Key | English (`en`) |
|-----|----------------|
| `rail.section.vaults` | Vaults |
| `rail.section.actions` | Vault actions |
| `rail.filter.placeholder` | Filter files |
| `rail.list.aria` | Vault files |
| `panel.aria` | Vault workspace |
| `outline.aria` | Document outline |

### `markdown.json` — editor commands / UI (`MarkdownEditor`, task list)

| Key | English (`en`) |
|-----|----------------|
| *(tie to markdownCommands tooltips, “Toggle task list”, headings)* | … |

### `companion.json` — bridge panel (`CompanionPanel`, `CompanionProgressBar`)

| Key | English (`en`) |
|-----|----------------|
| `panel.resize.aria` | Resize companion panel |
| `panel.preview.aria` | Companion preview |
| `panel.details.aria` | Full message details |
| `state.idle` | … |
| `state.working` | … |
| *(map `getCompanionStateLabel` keys if present)* | … |

### `companionStore.json` — store / eggs (`CompanionStorePage`, boxes)

| Key | English (`en`) |
|-----|----------------|
| `page.aria` | Monster store |
| `catalog.aria` | Companion selector |
| `boxShelf.aria` | Egg boxes |
| `opening.aria` | Opening companion box |
| `opening.resultAria` | Companion box result |
| `card.aria.locked` | Locked |
| `card.aria.selected` | Selected |
| `points.aria` | Monster Points balance |

### `dictation.json` — dictation panels & overlay

| Key | English (`en`) |
|-----|----------------|
| `panel.stats.aria` | Dictation productivity stats |
| `panel.bind.aria` | Dictation bind |
| `panel.mic.aria` | Dictation microphone |
| `panel.download.aria` | Parakeet download progress |
| `history.aria` | Dictation history |
| `history.search.aria` | Search dictation history |
| `history.placeholder` | Search transcripts |
| `history.list.aria` | Past transcripts |
| `overlay.open.aria` | Open dictation overlay |
| `overlay.dragTitle` | Drag to move. Click to expand. |
| `overlay.toolbar.aria` | Dictation overlay |
| `overlay.goPixel.aria` | Go to Pixel |
| `overlay.copy.aria` | Copy latest transcript |
| `overlay.close.aria` | Close window |
| `privacy.audioLocal` | Audio is processed locally. Pixel does not send dictation audio to cloud APIs. |

### `configs.json` — settings (`ConfigsPanel`)

| Key | English (`en`) |
|-----|----------------|
| `panel.aria` | Configs |
| `tabs.aria` | Settings sections |
| `tab.audio` | Audio |
| `terminalThemes.aria` | Terminal themes |
| `codeEditor.group.aria` | External code editor |
| `completionSound.description` | Play a short local sound when a terminal task finishes. |
| *(per-tab labels, editor options Auto/VS Code/Cursor from `CODE_EDITOR_OPTIONS`)* | … |

### `prompts.json` — prompt templates

| Key | English (`en`) |
|-----|----------------|
| `panel.aria` | Prompt templates |
| `modal.settings.aria` | Prompt template settings |
| `picker.aria` | Prompt templates |
| `picker.list.aria` | Available prompts |

### `changes.json` — session changes (`SessionChangesPanel`)

| Key | English (`en`) |
|-----|----------------|
| `panel.aria` | Workspace changes |

---

## Example JSON files (snippet)

**`locales/en/common.json`**

```json
{
  "actions": {
    "save": "Save",
    "cancel": "Cancel",
    "close": "Close"
  }
}
```

**`locales/pt-BR/common.json`**

```json
{
  "actions": {
    "save": "Salvar",
    "cancel": "Cancelar",
    "close": "Fechar"
  }
}
```

**`locales/es/common.json`**

```json
{
  "actions": {
    "save": "Guardar",
    "cancel": "Cancelar",
    "close": "Cerrar"
  }
}
```

---

## Rollout phases

1. **Infrastructure** — `i18n.ts`, provider in `main.tsx`, persistence key `pixel.locale`.
2. **Configs** — language dropdown (en / es / pt-BR).
3. **Replace strings** — start with `activity` + `loading` + `common`, then onboarding, then vault/dictation.
4. **sessionDisplay** — move `KIND_LABELS`, `SESSION_STATUS_LABELS`, duration helpers to `session` namespace.
5. **Main process** — menus, about box, dialog titles from `menu.json`.
6. **QA** — UI pass in all three locales; fix overflow in rail and modals.

---

## Acceptance criteria

- [ ] `i18next` + `react-i18next` initialized in renderer; **`en` default**, **`es`** and **`pt-BR`** complete for **all keys** in the agreed namespaces.
- [ ] Language persisted and applied on relaunch; optional sync with OS on first install documented.
- [ ] No user-visible English leftovers in MVP scope (list namespaces in PR).
- [ ] Documented workflow for **adding a new string** (key in `en` first, then es/pt-BR).

---

## Open questions

- Date/time formatting: `Intl` per locale vs i18n strings?
- Companion **names** (Ghou, etc.): translate or keep as brand?
- Legal/dictation strings: review PT-BR vs ES regional variants.

```

---

## Notas de implementação (repo)

- Este planner referencia o código actual em `src/renderer/src`; algumas chaves listadas como `…` devem ser **preenchidas ao substituir strings literais** nos ficheiros correspondentes durante a implementação.
- Para **type-safety**, gerar tipos a partir dos JSON (`i18next` + `typescript` com `as const` imports) ou usar `@types/i18next` com um ficheiro de declaração de resources.

---

*Documento gerado para acompanhamento interno / issue epic de internacionalização.*
