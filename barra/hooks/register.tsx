// A faixa acima da caixa de mensagem com a barra: em cima, sempre, uma linha com o
// ícone de cada mod e o ⚙; embaixo, a linha de um mod só, o aberto (os blocos da
// voz, ou as citações do notas). Abrir um fecha o outro.
//
// O combinado é aberto (types/index.d.ts): qualquer mod entra publicando
// <mod>.barraIcone. A barra ouve essa chave de qualquer plugin, sem lista de nomes,
// guarda os ícones em barra.mods e manda abrir, fechar ou mostrar as configurações
// por barra.clique, que o mod ouve. O ⚙ abre o painel da barra: a ordem dos ícones,
// quais aparecem e o atalho para as configurações de cada mod.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BarraClique, BarraIcone, BarraPreferencias } from '../types'

const presente = atom({ plugin: 'barra', key: 'presente' } as const, false)
const aberto = atom({ plugin: 'barra', key: 'aberto' } as const, null)
const clique = atom({ plugin: 'barra', key: 'clique' } as const, null)
const mods = atom({ plugin: 'barra', key: 'mods' } as const, {} as Record<string, BarraIcone>)
const SEM_PREFERENCIAS: BarraPreferencias = { ordem: [], escondidos: [] }
const preferencias = atom({ plugin: 'barra', key: 'preferencias' } as const, SEM_PREFERENCIAS)

const PAINEL = 'barra'
const PREFERENCIAS = 'preferencias' // chave no $.store: vale para todas as conversas

function validarPreferencias(v: unknown): BarraPreferencias {
  const p = (v ?? {}) as Partial<Record<keyof BarraPreferencias, unknown>>
  const nomes = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [])
  return { ordem: nomes(p.ordem), escondidos: nomes(p.escondidos) }
}

async function gravarPreferencias($: EngineInterface, muda: (p: BarraPreferencias) => BarraPreferencias): Promise<void> {
  const nova = await update($, preferencias, p => muda(p ?? SEM_PREFERENCIAS))
  await $.store.set(PREFERENCIAS, nova)
}

const ROTULO_MAX = 12 // caracteres: um ícone, ou um ícone e um número curto

/**
 * O ícone como a barra o desenha, ou null se não dá para desenhar. O combinado é
 * aberto: um mod mal feito não pode quebrar a linha dos outros. Sem `rotulo` (texto
 * não vazio), o mod sai da linha; o resto volta ao padrão.
 */
function validarIcone(v: unknown): BarraIcone | null {
  if (typeof v !== 'object' || v === null) return null
  const i = v as Record<string, unknown>
  const rotulo = typeof i.rotulo === 'string' ? Array.from(i.rotulo.trim()).slice(0, ROTULO_MAX).join('') : ''
  if (!rotulo) return null
  const nome = typeof i.nome === 'string' && i.nome.trim() ? i.nome.trim() : undefined
  return {
    rotulo,
    apagado: i.apagado === true,
    pedido: typeof i.pedido === 'number' && Number.isFinite(i.pedido) ? i.pedido : 0,
    ...(nome ? { nome } : {}),
    ...(i.config === true ? { config: true } : {}),
  }
}

/** Os mods na ordem da pessoa; os que ela ainda não ordenou vão para o fim, na ordem em que chegaram. */
function ordenar(ids: string[], ordem: string[]): string[] {
  const conhecidos = ordem.filter(id => ids.includes(id))
  return [...conhecidos, ...ids.filter(id => !conhecidos.includes(id))]
}

/** A ordem com `mod` uma casa para trás (-1) ou para a frente (+1). */
function mover(lista: string[], mod: string, passo: -1 | 1): string[] {
  const i = lista.indexOf(mod)
  const j = i + passo
  if (i < 0 || j < 0 || j >= lista.length) return lista
  const nova = lista.filter(id => id !== mod)
  nova.splice(j, 0, mod)
  return nova
}

async function pedir($: EngineInterface, mod: string, abrir: boolean, motivo: BarraClique['motivo']): Promise<void> {
  await update($, clique, c => ({ mod, n: (c?.n ?? 0) + 1, abrir, motivo }))
}

/**
 * Deixa `mod` aberto (ou nenhum, com null) e fecha o que estava. `avisar`: o mod que
 * abre também recebe o pedido (quando foi a pessoa que clicou; quando foi o próprio
 * mod que pediu, ele já está aberto).
 */
async function abrir($: EngineInterface, mod: string | null, avisar: boolean): Promise<void> {
  const antes = await read($, aberto)
  if (antes === mod) return
  await update($, aberto, () => mod)
  if (antes) await pedir($, antes, false, mod ? 'troca' : 'clique')
  if (mod && avisar) await pedir($, mod, true, 'clique')
}

const painelAVista = async ($: EngineInterface) => (await $.ui.panes()).some(p => p.id === PAINEL && p.isShown)

async function alternarPainel($: EngineInterface): Promise<void> {
  if (await painelAVista($)) await $.ui.close({ id: PAINEL })
  else await $.ui.open({ id: PAINEL, title: 'Mods', columns: 44 })
}

export const register: Register = on => {
  // A cada conversa (e a cada recarga do mod): avisa os mods que a barra está aqui
  // e traz o que a pessoa escolheu no painel.
  on('session.start', async ($, e, next) => {
    const guardadas = validarPreferencias(await $.store.get(PREFERENCIAS))
    await update($, preferencias, () => guardadas)
    await update($, presente, () => true)
    return next(e)
  })

  // Qualquer plugin que escreve a chave barraIcone entra na linha. O pedido subiu:
  // o mod quer ficar aberto.
  on('state.set', { key: 'barraIcone' }, async ($, e, next) => {
    const r = await next(e)
    const mod = e.plugin
    const icone = validarIcone(e.value)
    await update($, mods, m => {
      const resto = { ...m }
      delete resto[mod]
      return icone ? { ...resto, [mod]: icone } : resto
    })
    const velho = validarIcone(e.previous)?.pedido ?? 0
    if ((icone?.pedido ?? 0) > velho) await abrir($, mod, false)
    if (!icone && (await read($, aberto)) === mod) await update($, aberto, () => null)
    return r
  })

  // A linha da própria barra: os ícones e o ⚙. É uma linha como a de qualquer mod,
  // então aparece mesmo quando nenhum mod está aberto.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const todos = await read($, mods)
    const ids = Object.keys(todos)
    if (ids.length === 0) return next(e)
    const { ordem, escondidos } = await read($, preferencias)
    const atual = await read($, aberto)
    // Um escondido só aparece enquanto está aberto (quando ele mesmo pediu para abrir).
    const icones = ordenar(ids, ordem).flatMap(mod => {
      const icone = todos[mod]
      return icone && (mod === atual || !escondidos.includes(mod)) ? [{ mod, icone }] : []
    })
    const { Box, Button } = $.ui.resolve(e)
    const clicar = (mod: string) => abrir($, atual === mod ? null : mod, true)
    return (
      <Box flexDirection="row" columnGap={1} alignItems="center">
        {/* Os ícones ocupam o que sobra da linha: o ⚙ fica na ponta da direita. */}
        <Box flexDirection="row" columnGap={1} alignItems="center" flexGrow={1}>
          {icones.map(({ mod, icone }) =>
            // O aberto ganha a moldura de botão; os outros ficam lisos (`plain` só aceita true).
            mod === atual ? (
              <Button key={`icone-${mod}`} label={icone.rotulo} onPress={() => clicar(mod)} />
            ) : (
              <Button
                key={`icone-${mod}`}
                plain
                label={icone.rotulo}
                dimColor={icone.apagado}
                onPress={() => clicar(mod)}
              />
            ),
          )}
        </Box>
        <Button key="config" plain dimColor label={'⚙'} onPress={() => alternarPainel($)} />
      </Box>
    )
  })

  // A linha da barra sempre em cima; embaixo, só a do mod aberto (e as de mods que
  // não publicaram ícone).
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    const { rows } = e.props
    const daBarra = rows.filter(r => r.plugin === 'barra')
    if (daBarra.length === 0) return next(e)
    const comIcone = await read($, mods)
    const atual = await read($, aberto)
    const embaixo = rows.filter(r => r.plugin !== 'barra' && (!(r.plugin in comIcone) || r.plugin === atual))
    return next({ ...e, props: { ...e.props, rows: [...daBarra, ...embaixo] } })
  })

  // O painel do ⚙: um mod por linha, na ordem da barra, com subir e descer, mostrar
  // ou esconder, e o atalho para as configurações do mod.
  on('ui.render', { component: 'Pane', requestId: PAINEL }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const todos = await read($, mods)
    const { ordem, escondidos } = await read($, preferencias)
    const lista = ordenar(Object.keys(todos), ordem)
    if (lista.length === 0) return <Text dimColor>No mod has put an icon on the bar yet.</Text>
    const moverMod = (mod: string, passo: -1 | 1) => gravarPreferencias($, p => ({ ...p, ordem: mover(lista, mod, passo) }))
    const alternarEscondido = (mod: string) =>
      gravarPreferencias($, p => ({
        ...p,
        escondidos: p.escondidos.includes(mod) ? p.escondidos.filter(m => m !== mod) : [...p.escondidos, mod],
      }))
    return (
      <Box flexDirection="column" rowGap={1}>
        <Text bold>Mods on the bar</Text>
        {lista.map((mod, i) => {
          const icone = todos[mod]
          if (!icone) return null
          const escondido = escondidos.includes(mod)
          return (
            <Box key={`mod-${mod}`} flexDirection="column">
              <Box flexDirection="row" columnGap={1}>
                <Text dimColor={escondido}>{icone.rotulo}</Text>
                <Text bold={!escondido} dimColor={escondido}>
                  {icone.nome ?? mod}
                </Text>
              </Box>
              <Box flexDirection="row" columnGap={1}>
                {/* Button não tem 'disabled': nas pontas a seta some. */}
                {i > 0 && <Button key={`subir-${mod}`} label={'↑'} onPress={() => moverMod(mod, -1)} />}
                {i < lista.length - 1 && (
                  <Button key={`descer-${mod}`} label={'↓'} onPress={() => moverMod(mod, 1)} />
                )}
                <Button key={`ver-${mod}`} label={escondido ? 'Show' : 'Hide'} onPress={() => alternarEscondido(mod)} />
                {icone.config && (
                  <Button key={`config-${mod}`} label="Settings" onPress={() => pedir($, mod, true, 'config')} />
                )}
              </Box>
            </Box>
          )
        })}
      </Box>
    )
  })
}
