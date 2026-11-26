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
import type { ElementConstructor, EngineInterface, Register, SvgProps } from 'claude-code'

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
const LEGENDA_MAX = 6
const SVG_MAX = 16000

function validarSvg(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const s = v.trim()
  return s.length <= SVG_MAX && /^<svg[\s>]/.test(s) && s.endsWith('</svg>') ? s : undefined
}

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
  const svg = validarSvg(i.svg)
  const legenda = svg && typeof i.legenda === 'string' ? Array.from(i.legenda.trim()).slice(0, LEGENDA_MAX).join('') : ''
  return {
    rotulo,
    apagado: i.apagado === true,
    pedido: typeof i.pedido === 'number' && Number.isFinite(i.pedido) ? i.pedido : 0,
    ...(nome ? { nome } : {}),
    ...(i.config === true ? { config: true } : {}),
    ...(svg ? { svg } : {}),
    ...(legenda ? { legenda } : {}),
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

// Os ícones em SVG (só o app desktop desenha SVG; no terminal fica o emoji).
const TAMANHO = 20 // px
// O botão embaixo do desenho tem um rótulo só de espaços (da largura de um algarismo):
// três para o desenho e, com legenda, mais um e um por caractere dela. Assim ele fica
// do tamanho de um botão de emoji, e o número entra na mesma área de clique.
const ESPACO = ' '
const semTexto = (legenda?: string) => ESPACO.repeat(3 + (legenda ? 1 + Array.from(legenda).length : 0))
const apagarSvg = (svg: string) => svg.replace(/^<svg(?=[\s>])/, '<svg opacity="0.45"')
type Desenhar = ElementConstructor<SvgProps>
const svgDe = (ui: unknown, surface: string): Desenhar | undefined =>
  surface === 'desktop' ? (ui as { Svg?: Desenhar }).Svg : undefined

// O ⚙ da barra, no estilo dos ícones dos mods: traço escuro no tema claro e claro no escuro.
const SVG_CONFIG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linejoin="round">' +
  '<style>.t{stroke:#3D3929}@media (prefers-color-scheme: dark){.t{stroke:#E5E1D6}}</style>' +
  '<path class="t" d="M18.8 10.4L21.1 10.5L21.1 13.5L18.8 13.6L17.9 15.7L19.5 17.3L17.3 19.5L15.7 17.9L13.6 18.8L13.5 21.1L10.5 21.1L10.4 18.8L8.3 17.9L6.7 19.5L4.5 17.3L6.1 15.7L5.2 13.6L2.9 13.5L2.9 10.5L5.2 10.4L6.1 8.3L4.5 6.7L6.7 4.5L8.3 6.1L10.4 5.2L10.5 2.9L13.5 2.9L13.6 5.2L15.7 6.1L17.3 4.5L19.5 6.7L17.9 8.3z"/>' +
  '<circle class="t" cx="12" cy="12" r="3"/></svg>'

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
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const Svg = svgDe(ui, e.surface)
    const clicar = (mod: string) => abrir($, atual === mod ? null : mod, true)
    // O aberto ganha a moldura de botão; os outros ficam lisos (`plain` só aceita true).
    const botao = (key: string, label: string, destaque: boolean, apagado: boolean, onPress: () => unknown) =>
      destaque ? (
        <Button key={key} label={label} onPress={onPress} />
      ) : (
        <Button key={key} plain label={label} dimColor={apagado} onPress={onPress} />
      )
    // Com SVG (só no desktop; Button não aceita imagem dentro), três camadas:
    //   1. um molde: um botão liso com rótulo só de espaços, que dá o tamanho;
    //   2. o desenho e a legenda, centrados por cima do molde;
    //   3. o botão de verdade, com o mesmo rótulo, por cima de tudo: recebe o clique e
    //      acende inteiro, e o fundo dele é transparente, então o desenho aparece.
    // (Com o desenho por cima do botão, o clique às vezes passava, mas o botão só
    // acendia nas bordas.)
    const desenho = (key: string, svg: string, alt: string, destaque: boolean, onPress: () => unknown, legenda?: string, apagado = false) =>
      Svg && (
        <Box key={`caixa-${key}`} position="relative">
          <Button key={`molde-${key}`} plain label={semTexto(legenda)} onPress={onPress} />
          <Box position="absolute" top={0} bottom={0} left={0} right={0} flexDirection="row" alignItems="center" justifyContent="center" columnGap={1}>
            <Svg source={svg} alt={alt} width={TAMANHO} height={TAMANHO} />
            {legenda && <Text dimColor={apagado}>{legenda}</Text>}
          </Box>
          <Box position="absolute" top={0} left={0}>
            {botao(key, semTexto(legenda), destaque, false, onPress)}
          </Box>
        </Box>
      )
    return (
      <Box flexDirection="row" columnGap={1} alignItems="center">
        {/* Os ícones ocupam o que sobra da linha: o ⚙ fica na ponta da direita. */}
        <Box flexDirection="row" columnGap={1} alignItems="center" flexGrow={1}>
          {icones.map(({ mod, icone }) => {
            const estaAberto = mod === atual
            const svg = icone.svg && (icone.apagado ? apagarSvg(icone.svg) : icone.svg)
            return (
              (svg && desenho(`icone-${mod}`, svg, icone.rotulo, estaAberto, () => clicar(mod), icone.legenda, icone.apagado)) ||
              botao(`icone-${mod}`, icone.rotulo, estaAberto, icone.apagado, () => clicar(mod))
            )
          })}
        </Box>
        {desenho('config', SVG_CONFIG, 'Mods', false, () => alternarPainel($)) ?? (
          <Button key="config" plain dimColor label={'⚙'} onPress={() => alternarPainel($)} />
        )}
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
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const Svg = svgDe(ui, e.surface)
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
                {Svg && icone.svg ? (
                  <Svg source={escondido ? apagarSvg(icone.svg) : icone.svg} alt={icone.rotulo} width={TAMANHO} height={TAMANHO} />
                ) : (
                  <Text dimColor={escondido}>{icone.rotulo}</Text>
                )}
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
