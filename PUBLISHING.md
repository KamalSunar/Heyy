# Publishing Checklist

This project uses manual CLI publishing for the first release.

## 1. Prerequisites

1. Use Node.js 20+ for publish commands.
2. Create a VS Marketplace publisher and PAT.
3. Create an Open VSX account/token if publishing there.

## 2. Prepare metadata

Before release, verify `package.json`:

1. `publisher` is final (cannot be changed after publish under that ID).
2. `version` is bumped.
3. `license`, `description`, `keywords`, and `categories` are correct.
4. Optional but recommended:
   - add `repository`
   - add `homepage`
   - add `bugs`
   - add `icon`

## 3. Validate locally

```bash
npm run check
```

## 4. Package

```bash
npm run package:vsix
```

Expected output: a `.vsix` artifact in project root.

## 5. Publish to VS Marketplace

```bash
npx @vscode/vsce login <publisher-id>
npm run publish:marketplace
```

## 6. Publish to Open VSX

```bash
npx ovsx create-namespace <publisher-id>
OVSX_PAT=<token> npm run publish:openvsx
```

## 7. Post-publish checks

1. Install from marketplace listing.
2. Confirm README renders correctly.
3. Confirm command `Terminal Sound Alerts: Play Test Sound` exists.
4. Run smoke tests:
   - keyword rule trigger
   - failure rule trigger
   - output-based preset trigger
