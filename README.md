# claude-mods

Mods for the Claude app (the Code tab on desktop, and the terminal). Each one is a separate plugin, and you install only the ones you want.

| Mod | What it does |
|---|---|
| [voz](voz/README.md) | Claude speaks a short summary of each reply aloud, in your language. It can use a local neural voice (Kokoro) or your system's voice. |
| [notas](notas/README.md) | A notepad for the conversation. Save passages, then quote them in your next message, reply to each one, or copy them. |
| [barra](barra/README.md) | One line above the message box with the icon of each mod, so several mods don't pile up rows. Other people's mods can join it too. |

The mods work alone or together. With barra installed, voz's 🔊 and notas's 📝 move to barra's line.

## Install

Install each mod you want with one command in Claude Code (2.1.275 or later):

```
/plugin install voz --marketplace KauriFranke/claude-mods
/plugin install notas --marketplace KauriFranke/claude-mods
/plugin install barra --marketplace KauriFranke/claude-mods
```

Then run `/reload-plugins`.

## Make your own mod work with barra

[barra/README.md](barra/README.md) has the contract and a complete example mod.

## License

[MIT](LICENSE)
