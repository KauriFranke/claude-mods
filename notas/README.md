# notas

A notepad for the conversation. Save the passages you want to come back to, then quote them in your next message, reply to each one, or copy them.

## Install

```
/plugin install notas --marketplace KauriFranke/claude-mods
```

Then run `/reload-plugins`.

## Use

- **Save:** select a passage in the conversation, right-click it, and pick **Save to notes**. You can also type `/nota` with the text selected, or `/nota <text>`.
- **Notes pane:** the 📝 above the message box opens it, and so does `/notas`. Each note has these buttons:
  - **Quote** adds it to your next message, in the same format as the app's own Quote.
  - **Copy** copies the note.
  - **Delete** removes the note. Press it twice to confirm.
- **Reply:** each quoted passage gets a **Reply** button. It opens a small window with the passage on top and a box for what you want to say about it. When you send, every passage goes with its reply right below it.
- **Quote style:** the pane lets you pick how quoted passages look in your message bubble.

Notes belong to the conversation: reopening it brings them back, while a new conversation starts empty. The quote style applies to every conversation.

With [barra](../barra/README.md) installed, the 📝 moves to barra's line. Quoting a note opens notas there by itself.

## License

[MIT](LICENSE)
