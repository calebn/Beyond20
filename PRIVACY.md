# Privacy Policy

**Beyond 20 + Roll Effects (Unofficial Fork)**

Last updated: December 20, 2026

## Summary

This extension runs locally in your browser and does **not** collect, sell, or transmit personal data to the developer or any analytics service.

## What Data the Extension Accesses

- **D&D Beyond pages (`*.dndbeyond.com`)**: Reads character sheet stats, rolls, active conditions, and feature names on the page only when you interact with your character sheet so it can calculate modifiers, show roll previews, and send rolls to your chosen virtual tabletop (VTT).
- **Virtual Tabletop tabs (`app.roll20.net`, `*.forge-vtt.com`, and any custom VTT domain you explicitly authorize)**: Sends formatted roll messages and local post-roll reminder prompts between your open D&D Beyond tab and your open VTT tab inside your browser.
- **Browser storage (`chrome.storage`)**: Stores your extension preferences, per-character Beyond 20 settings, active roll effects, pinned effects, party class presets, and custom modifiers locally in Chrome's extension storage.

## Optional User-Configured Integrations

- **Discord integration (opt-in)**: Only if you manually enter a Discord webhook or Beyond 20 Discord integration key in extension settings will roll messages be sent to your chosen Discord destination.
- **Beyond 20 roll relay (`beyond20.kicks-ass.org/roll`)**: Used only if you explicitly enable the upstream Beyond 20 Discord/relay feature.

## No Tracking or Third-Party Sharing

- No telemetry, crash reporting, advertising SDKs, or third-party analytics are included.
- No remote code is loaded or executed; all scripts and styles are bundled inside the extension package.

## Deleting Your Data

All stored preferences and character settings live in your browser's local extension storage and can be cleared at any time by resetting settings or uninstalling the extension.

## License & Contact

This is an unofficial GPLv3 fork of [Beyond 20](https://github.com/kakaroto/Beyond20). Source code is published at [https://github.com/calebn/Beyond20](https://github.com/calebn/Beyond20). For questions or privacy inquiries, open an issue in that repository.
