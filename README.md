# Prompty Prompt Manager

A visual prompt library for **Hermes Desktop**: save the prompts you reuse, sort them into coloured folders, and drop them into the composer in one click.

> ✨ **For the nicest look, also install the [Glasswork](https://hermes-agent.nousresearch.com/marketplace/hermes-glasswork) plugin.** Prompty follows Glasswork's translucency and mirrors its grain, light and gradients onto its own panels, so the library feels like part of the window glass. Without Glasswork it falls back to a clean opaque card.

## Features

- **Three ways to open it**
  - **Status-bar popover** (clipboard icon), in a **vertical** (narrow) or **horizontal** (wide, folders sidebar + cards) layout. Switch from the `⋯` menu or `⌘K → Prompty: Switch layout`.
  - **Side panel** docked on the right next to Files/Terminal: `⋯ → Open in side panel` or `⌘K → Prompty: Open in side panel`. Nothing is added to your layout until you ask for it.
  - **Full page** at `/prompty` (rail icon).
- **Folders** with muted colour tags, shown as a tile grid; **pins** for prompts *and* folders
- **Search** everywhere, with keyboard quick-pick (`↑ ↓ ↵`)
- **Copy** to the clipboard, or **Insert** straight into the composer
- **Drag to reorder**, move to folder, rename, two-step delete (no native dialogs)
- **Pinned strip above the composer**: your pinned prompts as one-tap chips (toggle in `⋯`)
- **Save selection to Prompty** from the composer's context menu
- **JSON export / import** (validated, merged by id), or copy the whole library as JSON
- Shortcut: **`⌥⌘L`** opens the popover
- Starter prompts you can delete

## Install

From the catalog (once listed):

```bash
hermes plugins install prompty
```

Manual: copy `desktop/plugin.js` to `~/.hermes/desktop-plugins/prompty/plugin.js`. Hermes Desktop hot-loads it; otherwise run **⌘K → Reload desktop plugins**.

## Privacy & disclosure

- **No network calls, no telemetry, no credentials.**
- Data lives in the plugin's own storage (`ctx.storage`) plus a durable copy in its own data folder (`ctx.files`, `library.json`). Nothing outside the plugin's data is read or written.
- Uses only the Desktop plugin SDK surface (popover, status bar, routes, sidebar nav, panes, palette, keybinds, composer). It never queries or restyles the app's own markup.
- **Optional Glasswork integration is read-only:** if Glasswork is installed, Prompty reads its public CSS variable `--translucency-glass-keep` and the computed style of Glasswork's own backdrop element (`#hermes-glasswork-backdrop`) to copy its grain and light layers. It never modifies Glasswork or the app.
- Cross-device sync from v0.1.0 was removed (it relied on a non-SDK bridge); move libraries between machines with JSON export/import.

## Changelog

- **0.2.0** — Catalog-ready rewrite on the SDK surface: status-bar popover with vertical/horizontal layouts, right side panel, `/prompty` page, quick-pick, drag reorder, JSON import/export, pinned strip, save-selection, Glasswork-aware glass.
- **0.1.0** — Original side-drawer build.

## License

MIT © 2026 Hassan Tavangar
