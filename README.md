# Prompty

A visual prompt library for **Hermes Desktop**, in a side drawer next to the rail.

- **Folders** with muted colour tags, shown as a tile grid
- **Pins** for prompts *and* folders (pinned items float to the top)
- **Search** everywhere, or inside the open folder
- **Copy** to the clipboard, or **Insert** straight into the active composer
- **Move to folder**, rename, two-step delete (no native dialogs)
- **Synced across devices**: Desktop and every Webapp client read the same library from Hermes' machine preference store (`<HERMES_HOME>/ui-preferences.json`), merged per item so edits on two devices never overwrite each other. An offline copy is kept in plugin storage.

## Install (manual)

Copy `desktop/plugin.js` to `~/.hermes/desktop-plugins/prompty/plugin.js` (Windows: `%LOCALAPPDATA%\\hermes\\desktop-plugins\\prompty\\plugin.js`). Hermes Desktop hot-loads it; otherwise run **⌘K → Reload desktop plugins**.

Open it from the **Prompty** icon in the rail, or **⌘K → Prompty: Toggle drawer**.

## Status

`v0.1.0` is the first public cut of the original drawer design. It is **not yet catalog-ready**: the rail-click interception and the preference-store bridge sit outside the Desktop plugin SDK surface (catalog rule 8). A catalog-compatible build is planned for the next release.

## Privacy

No network calls, no telemetry, no credentials. Prompts stay on the machine running Hermes.

## License

MIT © 2026 Hassan Tavangar
