# usage-band

A Claude Code mod that keeps three usage meters in a row above the prompt:

```
Context 9% · 5h 71% (2h 5m) · Weekly 43% (3d 1h)
```

- **Context**: how full the current context window is.
- **5h** and **Weekly**: how much of your plan's rate-limit windows you have used, with the time left until each resets. These appear on Pro and Max plans after the first response.

Each figure is green under 60%, amber under 80% and red after. A meter shows `-` while its figure is unknown: before the first response, right after a compaction, or once its window has reset and no new reading has arrived.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install usage-band --marketplace JustinGillespie/claude-usage-band
```

Answer `y` to add the marketplace, then pick a scope. The band appears right away.

From a shell:

```
claude plugin install usage-band --marketplace JustinGillespie/claude-usage-band
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `JustinGillespie/claude-usage-band`, then Add plugin.

The mod is built on Claude Code's function hooks, which are in early access, so a Claude Code update can change the API it relies on.

## Optional: the status line version

`statusline/statusline.sh` shows the same meters in Claude Code's status line, right-aligned, with block bars and wall-clock reset times:

```
Opus 5.5 · my-project            ctx ▰▱▱▱▱▱▱▱ 9%     5h ▰▰▰▰▰▰▱▱ 71% ↻ 7:10pm     wk ▰▰▰▱▱▱▱▱ 43% ↻ Thu
```

It needs `bash` and `jq`, and works with macOS and Linux `date`. Install it:

```
curl -fsSL -o ~/.claude/statusline.sh https://raw.githubusercontent.com/JustinGillespie/claude-usage-band/main/statusline/statusline.sh
chmod +x ~/.claude/statusline.sh
```

Then add this to `~/.claude/settings.json`:

```json
"statusLine": {
  "type": "command",
  "command": "~/.claude/statusline.sh"
}
```

Read a script before you run it. This one only reads the JSON Claude Code passes it on stdin and prints one line. It strips control characters from the model and directory names, so a directory named with a terminal escape sequence cannot reach your terminal as one.

## Development

Claude Code writes the API's type declarations into `.claude-plugin/types/` the first time it loads the mod from a folder, so run it once from a clone before type-checking:

```
claude --plugin-dir .            # load the mod from this folder
claude plugin validate .         # what the mod hooks and calls
npx -p typescript tsc -p .       # type-check, once the types exist
claude plugin test .             # the mod's tests
bash statusline/test.sh          # the status line's tests
```

## License

MIT
