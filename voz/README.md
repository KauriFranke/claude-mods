# voz

Claude speaks a short summary of each reply aloud, written to be heard: the result or the question waiting for you, in one to three sentences, without markdown, code or file paths. The full reply is still on screen.

## Install

```
/plugin install voz --marketplace KauriFranke/claude-mods
```

Then run `/reload-plugins`.

## Voices

There are two voice engines.

- **System voice:** this works right away, with no setup. It uses Windows' built-in voices (SAPI), `say` on macOS, or `spd-say` on Linux.
- **Kokoro:** a local neural voice that sounds much more natural. Run `/voz setup` once. Claude then runs the setup script, which needs Python 3.10 or newer. The script:
  - creates a private Python environment in the mod's data folder;
  - installs `kokoro-onnx`, `sounddevice` and `soundfile` from PyPI;
  - downloads the model and voices (about 340 MB) from the kokoro-onnx GitHub releases, checking each file's SHA-256.

  Kokoro runs only on your machine and stays in memory between replies. In the pane you can set how long it stays loaded when it isn't used.

Nothing is installed outside the data folder. To uninstall Kokoro, delete that folder:

| System | Data folder |
|---|---|
| Windows | `%LOCALAPPDATA%\claude-voz` |
| macOS | `~/Library/Application Support/claude-voz` |
| Linux | `$XDG_DATA_HOME/claude-voz` (or `~/.local/share/claude-voz`) |

## Languages

Claude speaks the language you pick, even when the conversation is in another one. The choices are:

- Português (Brasil)
- English (US)
- English (UK)
- Español
- Français
- Italiano
- हिन्दी
- 日本語
- 中文

The first reply sets the language from the conversation. After that, it changes only when you pick another one.

## Controls

- **🔊 band** above the message box: it shows whether the voice is on in this conversation, and it opens a row of controls you can rearrange in the pane.
- **⚙ pane:** engine, language, voice, how long Kokoro stays loaded, and the layout of the band.
- **`/voz`** turns the voice on or off in this conversation. `/voz on all` and `/voz off all` change it for every conversation. `/voz painel` opens the pane, `/voz parar` stops the current speech, and `/voz setup` sets up Kokoro.
- **Ask Claude:** "stop talking" or "turn the voice back on" works too.

With [barra](../barra/README.md) installed, the 🔊 moves to barra's line, and the band shows only while it is open.

## License

[MIT](LICENSE)
