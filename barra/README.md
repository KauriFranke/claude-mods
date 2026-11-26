# barra

One line above the message box with the icon of each mod you have, the open one highlighted. What the open mod shows appears below it, one mod at a time. The ⚙ at the right end opens the **Mods** pane, where you can:

- move icons up or down;
- hide or show an icon;
- open each mod's settings.

Order and hidden icons apply to every conversation.

The barra knows no mod by name. Any mod, from anyone, joins by following the contract below.

## Install

```
/plugin install barra --marketplace KauriFranke/claude-mods
```

Then run `/reload-plugins`. The [voz](../voz/README.md) and [notas](../notas/README.md) mods already speak the barra's contract.

## Put your mod on the barra

Your mod keeps working without the barra. When the barra is loaded, your icon moves to the barra's line, and your row above the message box appears only while your mod is open.

### The contract

| State | Who writes it | What it means |
|---|---|---|
| `<your mod>.barraIcone` | your mod | The icon you publish. The barra hears this key from any plugin. `null` removes the icon. |
| `barra.presente` | barra | The barra is loaded in this conversation. While it is `true`, don't draw your own icon. |
| `barra.clique` | barra | A request to your mod: open, close, or show your settings. |
| `barra.aberto` | barra | The mod that is open now (one at a time). |

The icon (`BarraIcone`) has these fields:

- `rotulo`: what is drawn, such as an emoji or an emoji and a short number. It must be non-empty text and is cut to 12 characters. Without it, your mod leaves the line.
- `apagado`: `true` draws the icon dimmed, for example when the mod is off or empty.
- `pedido`: raise it when your mod wants to be open on its own (the notas mod raises it when you save a quote). The barra then opens it and closes the one that was open.
- `nome` (optional): your mod's name in the Mods pane. Without it, the pane shows the plugin name.
- `config` (optional): `true` shows a **Settings** button for your mod in the Mods pane.
- `svg` (optional): your icon as an SVG document (`<svg ...>...</svg>`, up to 16000 characters). Only the desktop app draws SVG; the terminal, or an SVG that doesn't validate, shows `rotulo` instead, so `rotulo` stays required. The barra draws it at 20 px over a button with no text (the button takes the click), and dims it when `apagado` is `true`. To follow the app's light and dark themes, put a `<style>` with `@media (prefers-color-scheme: dark)` inside the SVG.
- `legenda` (optional): short text (up to 6 characters) drawn next to the SVG, in the same click area, such as a count. Notas uses it for the number of notes.

A field with the wrong type falls back to its default, so a malformed icon can't break the line for the other mods.

A request (`BarraClique`) has these fields:

- `mod`: the plugin name the request is for. Every mod hears every request, so check that it is yours.
- `n`: a counter that goes up with each request.
- `abrir`: `true` asks your mod to open, `false` to close.
- `motivo`: why the request came.
  - `clique`: the person clicked your icon.
  - `troca`: another mod opened in your place (`abrir` is `false`).
  - `config`: the person pressed Settings for your mod in the Mods pane (`abrir` is `true`).

### Example: a dice mod

The example has four files: `.claude-plugin/plugin.json`, `hooks/hooks.json`, `types/index.d.ts` and `hooks/register.tsx`.

`.claude-plugin/plugin.json` points at your types:

```json
{ "name": "dado", "version": "0.1.0", "description": "Rolls a die.", "types": "./types/index.d.ts" }
```

`hooks/hooks.json` names the hooks module:

```json
{ "modules": ["./register.tsx"] }
```

`types/index.d.ts` copies the part of the contract you use. Mods don't import each other, so each mod declares what it reads from the barra:

```ts
export type BarraIcone = { rotulo: string; apagado: boolean; pedido: number; nome?: string; config?: boolean }
export type BarraClique = { mod: string; n: number; abrir: boolean; motivo: 'clique' | 'troca' | 'config' }

declare module 'claude-code' {
  interface PluginState {
    barra: { presente: boolean; aberto: string | null; clique: BarraClique | null }
    dado: { barraIcone: BarraIcone | null; aberto: boolean; valor: number }
  }
}
```

`hooks/register.tsx`:

```tsx
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BarraClique, BarraIcone } from '../types'

const icone = atom({ plugin: 'dado', key: 'barraIcone' } as const, null as BarraIcone | null)
const aberto = atom({ plugin: 'dado', key: 'aberto' } as const, false)
const valor = atom({ plugin: 'dado', key: 'valor' } as const, 1)
const barraPresente = { plugin: 'barra', key: 'presente' } as const

// Keep `pedido` as it was: raising it asks the barra to open this mod.
async function publicarIcone($: EngineInterface): Promise<void> {
  await update($, icone, v => ({ rotulo: '🎲', apagado: false, pedido: v?.pedido ?? 0, nome: 'Dice', config: true }))
}

export const register: Register = on => {
  // Publish on every session start...
  on('session.start', async ($, e, next) => {
    await publicarIcone($)
    return next(e)
  })

  // ...and again if the barra loads after this mod.
  on('state.set', { plugin: 'barra', key: 'presente' }, async ($, e, next) => {
    const r = await next(e)
    if (e.value === true) await publicarIcone($)
    return r
  })

  // The barra asks this mod to open, close, or show its settings.
  on('state.set', { plugin: 'barra', key: 'clique' }, async ($, e, next) => {
    const r = await next(e)
    const pedido = e.value as BarraClique | null
    if (pedido?.mod === 'dado') {
      if (pedido.motivo === 'config') await $.ui.open({ id: 'dado', title: 'Dice' })
      else await update($, aberto, () => pedido.abrir)
    }
    return r
  })

  // The mod's row. With the barra, the 🎲 is on the barra's line, so show only the
  // open state. Without the barra, the mod draws its own icon.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const comBarra = (await $.state.get(barraPresente)).value === true
    const estaAberto = await read($, aberto)
    if (comBarra && !estaAberto) return next(e)
    return (
      <Box flexDirection="row" columnGap={1}>
        {!comBarra && <Button key="icone" plain label="🎲" onPress={() => update($, aberto, v => !v)} />}
        {estaAberto && <Text>{`Last roll: ${await read($, valor)}`}</Text>}
        {estaAberto && <Button key="rolar" label="Roll" onPress={() => update($, valor, () => 1 + Math.floor(Math.random() * 6))} />}
      </Box>
    )
  })
}
```

The `motivo: 'config'` branch opens a pane with `id: 'dado'`. Draw it with `on('ui.render', { component: 'Pane', requestId: 'dado' }, ...)`.

### Rules that are easy to miss

- **Don't change your icon while you answer `barra.clique`.** The app skips the barra's hooks in a chain the barra itself started, so the barra wouldn't see the change. To change the icon because of a click, write it a moment later (in a `$.clock.after`, for example).
- **Publish again when `barra.presente` turns `true`.** Otherwise a barra installed in the middle of a conversation won't see your icon until the next one.
- **Write `null` to `barraIcone` to leave the line.** If your mod is turned off mid-conversation without doing this, its icon stays until the next conversation.
- **Check `mod` in every request.** Requests for other mods arrive at your hook too.

## License

[MIT](LICENSE)
