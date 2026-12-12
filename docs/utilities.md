# Scripts, agent skills, notifications, and QR codes

Behavior and limits for `blip script`, `blip skill`, `blip notify`, and
`blip qr`. Run `blip help <command>` for options.

## Script registry

Blip stores reusable scripts under `${XDG_DATA_HOME:-~/.local/share}/blip/scripts`.
Each name owns a folder with the copied files and a `script.json` manifest.
Override the root with `BLIP_SCRIPT_DIR`.

```bash
blip script add ./check-news.ts \
  --name check-news \
  --description "Fetch recent news by topic" \
  --usage "[--topic <name>] [--limit <number>]"

blip script list
blip script show check-news
blip script run check-news --topic technology --limit 12
blip script remove check-news
```

### Registering

- A source can be one file or a folder. A folder with several possible
  entrypoints requires `--entry`.
- Runtimes are `bun`, `python3`, and `bash`. They are detected from the file
  extension or shebang.
- Files are copied. `--move` removes the source after a complete registration and
  needs both locations on the same filesystem.
- Path traversal, symlinks, special files, manifest collisions, and duplicate
  names are rejected. An existing script is never overwritten.
- Blip does not install script dependencies.

### Running

Everything after the name belongs to the script, including `--help`. Use
`blip help script run` for Blip's own help. stdin, stdout, stderr, the working
directory, the environment, and the exit status behave normally:

```bash
printf 'technology\nbusiness\n' | blip script run check-news
blip script run analyze < products.json
```

Scripts run locally with your permissions. Registered scripts survive
`blip uninstall`.

## Agent skills

An optional skill teaches coding agents how to use the installed CLI. It is
never installed automatically.

```bash
blip skill install --target agents
blip skill uninstall --target agents
```

The supported target is `~/.agents/skills`. Without `--target`, Blip detects
supported targets and prompts before writing. `blip skill uninstall` preserves a
modified skill unless `--force` is supplied. `blip uninstall` removes every
tracked installation artifact.

## Notifications

| Provider | Configuration |
| --- | --- |
| Discord | `BLIP_DISCORD_WEBHOOK_URL` |
| Telegram | `BLIP_TELEGRAM_BOT_TOKEN`, `BLIP_TELEGRAM_CHAT_ID` |

```bash
blip notify "Download complete"
blip notify "Download complete" --provider telegram --chat-id 123456789
```

Without `--provider`, the message goes to every configured provider.
Provider-specific options require exactly one explicit provider. With
`--provider telegram`, `--chat-id` overrides the default chat and works even when
`BLIP_TELEGRAM_CHAT_ID` is unset. Credentials are never accepted as arguments or
included in errors.

In TypeScript, use `notifier.send({ provider: "discord", content, username })`
or `notifier.send({ provider: "telegram", content, chatId })` for a single
delivery. These calls propagate provider errors directly. Broadcast requests
with `providers` or no selector report delivery failures through
`NotificationSendError`, including results for every attempted provider.

## QR codes

`blip qr "https://example.com"` renders in the terminal. `--out code.png` writes a
PNG, the only supported file format.
