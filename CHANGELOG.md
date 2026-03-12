# Changelog

## Unreleased

- Added `advancedRules` and `presetRules` with unified `when.command` / `when.output` / `when.exit` conditions
- Added default JS/TS error and build-fail preset rules
- Added terminal output capture and `maxOutputBytes` for output-based rule matching
- Added rule precedence order: advanced > preset > keyword > failure (priority first)
- Added unit tests for matcher/engine precedence and rolling output buffer behavior
- Added release scripts (`check`, `package:vsix`, publish commands) and MIT license
- Added publishing guide and package exclusions for local workspace/sound assets

## 0.0.1

- Initial project scaffold
- Rule-based sounds for failed commands and command keywords
- Multiple sounds per rule with random/round-robin selection
- Cooldown and priority handling
