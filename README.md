# Terminal Sound Alerts

Play custom sounds in VS Code terminal for:

- failed commands (`exitCode !== 0`)
- special command keywords (for example `docker`, `git push`, `npm publish`)
- output-based patterns (for example JS/TS runtime/compiler errors)

This extension uses terminal shell integration events, so command detection requires shell integration to be enabled in your terminal profile.

## Features

- Advanced rule routing with `command`, `output`, and `exit` conditions
- Built-in preset rules for JS/TS errors and build failures
- Multiple sounds per rule
- `random` or `roundRobin` sound selection
- Rule priority to resolve conflicts
- Global cooldown to avoid sound spam
- Backward compatibility for existing `keywordRules` and `failureRules`

## Configuration

Add rules in VS Code settings (`settings.json`):

```json
{
  "terminalSoundAlerts.enabled": true,
  "terminalSoundAlerts.selectionMode": "random",
  "terminalSoundAlerts.cooldownMs": 800,
  "terminalSoundAlerts.maxOutputBytes": 8192,
  "terminalSoundAlerts.advancedRules": [
    {
      "id": "docker-command",
      "enabled": true,
      "priority": 400,
      "selectionMode": "roundRobin",
      "sounds": [
        "/absolute/path/to/docker1.wav",
        "/absolute/path/to/docker2.wav"
      ],
      "when": {
        "command": {
          "matchType": "contains",
          "pattern": "docker",
          "caseSensitive": false
        }
      }
    },
    {
      "id": "node-runtime-error",
      "enabled": true,
      "priority": 350,
      "sounds": [
        "/absolute/path/to/js-error.wav"
      ],
      "when": {
        "output": {
          "matchType": "regex",
          "pattern": "TypeError|ReferenceError|SyntaxError",
          "caseSensitive": false
        },
        "exit": {
          "mode": "any"
        }
      }
    }
  ],
  "terminalSoundAlerts.presetRules": [
    {
      "id": "preset-js-ts-error",
      "enabled": true,
      "priority": 300,
      "sounds": [
        "/absolute/path/to/preset-js-error.wav"
      ],
      "when": {
        "output": {
          "matchType": "regex",
          "pattern": "(TS\\d{3,5}|SyntaxError|TypeError|ReferenceError|Cannot find module|Module not found)",
          "caseSensitive": false
        },
        "exit": {
          "mode": "any"
        }
      }
    },
    {
      "id": "preset-build-fail",
      "enabled": true,
      "priority": 250,
      "sounds": [
        "/absolute/path/to/preset-build-fail.wav"
      ],
      "when": {
        "command": {
          "matchType": "regex",
          "pattern": "\\b(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?(?:build|compile)\\b|\\btsc\\b|\\bvite\\s+build\\b|\\bnext\\s+build\\b|\\bwebpack\\b",
          "caseSensitive": false
        },
        "exit": {
          "mode": "failure"
        }
      }
    }
  ],
  "terminalSoundAlerts.failureRules": [
    {
      "id": "generic-failure",
      "enabled": true,
      "priority": 10,
      "exitCodes": ["*"],
      "matchUnknownExitCode": true,
      "sounds": [
        "/absolute/path/to/fail1.wav",
        "/absolute/path/to/fail2.wav"
      ]
    }
  ],
  "terminalSoundAlerts.keywordRules": [
    {
      "id": "docker-commands",
      "enabled": true,
      "priority": 100,
      "matchType": "contains",
      "pattern": "docker",
      "caseSensitive": false,
      "triggerOn": "always",
      "selectionMode": "roundRobin",
      "sounds": [
        "/absolute/path/to/docker1.wav",
        "/absolute/path/to/docker2.wav"
      ]
    },
    {
      "id": "git-push-failure",
      "enabled": true,
      "priority": 120,
      "matchType": "regex",
      "pattern": "^git\\s+push\\b",
      "caseSensitive": false,
      "triggerOn": "failure",
      "sounds": [
        "/absolute/path/to/git-push-failed.wav"
      ]
    }
  ]
}
```

## Rule Behavior

- If multiple rules match one command, the highest `priority` wins.
- If priorities tie, source precedence is: `advancedRules` > `presetRules` > `keywordRules` > `failureRules`.
- Advanced/preset rules use AND semantics across all specified `when` conditions.
- Output-based matching is evaluated at command end from captured terminal output.
- Winning rules with no sounds are skipped and logged once.
- Default preset rules are enabled, but you must add `sounds` paths to hear them.
- `failureRules.exitCodes` supports exact code strings (`"1"`, `"127"`) or wildcard `"*"`.

## Sound Paths

- absolute path: `/home/user/sounds/fail.wav`
- workspace-relative path: `assets/sounds/fail.wav`
- home-relative path: `~/sounds/fail.wav`

On Windows, playback currently uses PowerShell `System.Media.SoundPlayer`, which works best with `.wav` files.
On Linux, `.mp3` requires an mp3-capable backend such as `ffplay`, `mpv`, `mpg123`, or `play`.

## Development

1. Open this folder in VS Code.
2. Press `F5` to launch Extension Development Host.
3. Ensure the new window is opened with this project folder (so workspace settings are loaded).
4. In the new window, configure `terminalSoundAlerts.*` settings.
5. Run terminal commands to trigger sounds.

## Release

1. Run local checks:
   - `npm run check`
2. Package VSIX:
   - `npm run package:vsix`
3. Publish:
   - `npm run publish:marketplace`
   - `npm run publish:openvsx`

Detailed steps: [PUBLISHING.md](./PUBLISHING.md)

## Troubleshooting

1. Run `Terminal Sound Alerts: Play Test Sound` from Command Palette.
2. If test sound fails, open `Output` and select `Terminal Sound Alerts` to inspect backend errors.
3. If test sound works but command rules do not trigger, set `terminalSoundAlerts.debugLogEvents: true`.
4. Run `echo faaahh` and check logs for `Terminal start` / `Terminal end`.
5. Run a JS/TS error simulation and check `outputBytes` in logs, for example `node -e "throw new Error('boom')"` in terminal.
6. If logs show shell integration unavailable, enable terminal shell integration in VS Code settings.

## Notes

- VS Code already has a built-in failed command audio cue (`audioCues.terminalCommandFailed`).
- This extension is intended for custom per-rule sounds and keyword-based triggers.
