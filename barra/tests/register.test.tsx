import { expect, test } from 'claude-code/testing'
import type { Engine, Plugin } from 'claude-code/testing'
import type { On } from 'claude-code'

const PROPS = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 6,
  bodyColumns: 100,
  scroll: { offset: 0, bodyRows: 6 },
  view: {},
}

// Voz e notas de mentira (cada uma roda à parte: nada de variável do teste lá dentro),
// e um mod de fora da biblioteca. O kit desenha a faixa inteira: a linha da barra e,
// embaixo, as linhas que ela deixar.
// A voz mostra na linha dela se a barra avisou que está aqui. Os pedidos da barra o
// teste vê direto em barra.clique (um mod que troca o ícone na resposta a um clique
// não é ouvido: o app pula os hooks da barra numa cadeia que ela começou).
const vozFalsa: Plugin = {
  name: 'voz',
  register: on => {
    on('session.start', async ($, e, next) => {
      await $.state.set({ plugin: 'voz', key: 'barraIcone' }, { rotulo: '\u{1F50A}', apagado: false, pedido: 0 })
      return next(e)
    })
    on('ui.render', { component: 'AbovePrompt' }, async ($, e) => {
      const { Text } = $.ui.resolve(e)
      const { value } = await $.state.get({ plugin: 'barra', key: 'presente' })
      return <Text>{value ? 'linha da voz, com barra' : 'linha da voz, sem barra'}</Text>
    })
  },
}
// O notas sobe o pedido do ícone a cada mensagem enviada (o de verdade sobe ao citar).
const notasFalso: Plugin = {
  name: 'notas',
  register: on => {
    on('session.start', async ($, e, next) => {
      await $.state.set({ plugin: 'notas', key: 'barraIcone' }, { rotulo: '\u{1F4DD}', apagado: true, pedido: 0 })
      return next(e)
    })
    on('prompt.submit', async ($, e, next) => {
      const { value } = await $.state.get({ plugin: 'notas', key: 'barraIcone' })
      await $.state.set({ plugin: 'notas', key: 'barraIcone' }, { rotulo: '\u{1F4DD} 1', apagado: false, pedido: (value?.pedido ?? 0) + 1 })
      return next(e)
    })
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>linha do notas</Text>
    })
  },
}
const outroMod: Plugin = {
  name: 'outro',
  register: on => {
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>linha do outro</Text>
    })
  },
}
const OPCOES = { plugins: [vozFalsa, notasFalso, outroMod] }

// Um mod de outra pessoa: a barra não sabe o nome dele. Entra só por publicar a chave
// barraIcone, com configurações; mostra na linha dele o último pedido que recebeu.
const deTerceiro: Plugin = {
  name: 'terceiro',
  register: on => {
    const meu = { plugin: 'terceiro', key: 'barraIcone' } as never
    on('session.start', async ($, e, next) => {
      await $.state.set(meu, { rotulo: 'T', apagado: false, pedido: 0, nome: 'Terceiro', config: true } as never)
      return next(e)
    })
    on('state.set', { plugin: 'barra', key: 'clique' }, async ($, e, next) => {
      const r = await next(e)
      const p = e.value as { mod: string; motivo: string } | null
      if (p?.mod === 'terceiro') await $.state.set({ plugin: 'terceiro', key: 'ultimo' } as never, p.motivo as never)
      return r
    })
    on('ui.render', { component: 'AbovePrompt' }, async ($, e) => {
      const { Text } = $.ui.resolve(e)
      const { value } = await $.state.get({ plugin: 'terceiro', key: 'ultimo' } as never)
      return <Text>{`linha do terceiro: ${String(value ?? 'nada')}`}</Text>
    })
  },
}

const PAINEL = {
  plugin: 'barra',
  surface: 'desktop',
  component: 'Pane',
  requestId: 'barra',
  props: { title: 'Mods', isFocused: false, bodyColumns: 44, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

async function comecar($: Engine, on: On, guardado: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(guardado))
  const abertos = new Set<string>()
  const cliques: string[] = []
  on('state.set', { plugin: 'barra', key: 'clique' }, (_, e, next) => {
    const c = e.value as { mod: string; abrir: boolean; motivo: string } | null
    if (c) cliques.push(`${c.mod} ${c.abrir ? 'abrir' : 'fechar'} ${c.motivo}`)
    return next(e)
  })
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('ui.open', (_, e) => {
    abertos.add(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.panes', () => ({
    value: [...abertos].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })),
  }))
  on('ui.close', (_, e) => {
    abertos.delete(e.id)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  return { store, abertos, cliques }
}

// O molde (o botão de baixo, que só dá o tamanho do desenho) não conta como ícone.
const semMolde = <T extends { props: { key?: unknown } }>(bs: T[]) => bs.filter(b => !String(b.props.key).startsWith('molde-'))

const faixa = ($: Engine) => $.ui.mount({ plugin: 'barra', surface: 'desktop', component: 'AbovePrompt', props: PROPS } as never)

test('sem ícone publicado, a barra não desenha linha', async ($, on) => {
  await comecar($, on)
  const ui = await faixa($)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('um só aberto: o clique abre, o pedido de outro mod troca, o clique no aberto fecha', OPCOES, async ($, on) => {
  const { cliques } = await comecar($, on)
  const ui = await faixa($)
  const icones = async () =>
    (await ui.findAll({ type: 'Button' }))
      .filter(b => String(b.props.key).startsWith('icone-'))
      .map(b => [b.props.label, b.props.plain ? 'liso' : 'destaque', b.props.dimColor ? 'apagado' : ''])
  const linhas = async () => (await ui.findAll({ type: 'Text' })).map(t => t.text).filter(t => t.startsWith('linha'))

  // Nenhum aberto: embaixo, só a linha de fora da biblioteca.
  expect(await icones()).toEqual([
    ['\u{1F50A}', 'liso', ''],
    ['\u{1F4DD}', 'liso', 'apagado'],
  ])
  expect(await linhas()).toEqual(['linha do outro'])

  // Clicou no 🔊: a voz abre, em destaque, e a linha dela aparece (a barra avisou que está aqui).
  await ui.press({ key: 'icone-voz' })
  expect(await icones()).toEqual([
    ['\u{1F50A}', 'destaque', ''],
    ['\u{1F4DD}', 'liso', 'apagado'],
  ])
  expect(cliques).toEqual(['voz abrir clique'])
  expect(await linhas()).toEqual(['linha da voz, com barra', 'linha do outro'])

  // O notas pediu para abrir: a voz fecha, o notas fica em destaque e só a linha dele aparece.
  await $.prompt.submit({ text: 'oi', origin: { kind: 'composer' } } as never)
  expect(await icones()).toEqual([
    ['\u{1F50A}', 'liso', ''],
    ['\u{1F4DD} 1', 'destaque', ''],
  ])
  expect(cliques).toEqual(['voz abrir clique', 'voz fechar troca'])
  expect(await linhas()).toEqual(['linha do notas', 'linha do outro'])

  // Clicou no aberto: fecha; nenhum em destaque.
  await ui.press({ key: 'icone-notas' })
  expect((await icones()).map(([, d]) => d)).toEqual(['liso', 'liso'])
  expect(cliques.at(-1)).toBe('notas fechar clique')
  expect(await linhas()).toEqual(['linha do outro'])
  await ui.unmount()
})

test('mod de terceiro entra pela chave; o ⚙ abre o painel que ordena, esconde e pede as configurações', { plugins: [vozFalsa, deTerceiro] }, async ($, on) => {
  const { store, abertos } = await comecar($, on)
  const ui = await faixa($)
  const linha = async () =>
    (await ui.findAll({ type: 'Button' })).map(b => String(b.props.key)).filter(k => k.startsWith('icone-') || k === 'config')
  const textos = async () => (await ui.findAll({ type: 'Text' })).map(t => t.text).filter(t => t.startsWith('linha'))
  expect(await linha()).toEqual(['icone-voz', 'icone-terceiro', 'config'])
  // A linha do terceiro só aparece aberto, como a dos mods daqui.
  expect(await textos()).toEqual([])
  await ui.press({ key: 'icone-terceiro' })
  expect(await textos()).toEqual(['linha do terceiro: clique'])

  // O ⚙ abre o painel da barra.
  await ui.press({ key: 'config' })
  expect([...abertos]).toEqual(['barra'])
  const painel = await $.ui.mount(PAINEL as never)
  const nomes = async () => (await painel.findAll({ type: 'Text' })).map(t => t.text).filter(t => ['Voice', 'voz', 'Terceiro'].includes(t))
  expect(await nomes()).toEqual(['voz', 'Terceiro'])
  // Nas pontas, a seta que não anda some.
  expect(await painel.find({ key: 'subir-voz' })).toBeUndefined()
  expect(await painel.find({ key: 'descer-terceiro' })).toBeUndefined()
  // A voz de mentira não tem configurações; o terceiro tem.
  expect(await painel.find({ key: 'config-voz' })).toBeUndefined()

  // Sobe o terceiro: a ordem muda na linha e fica guardada para as outras conversas.
  await painel.press({ key: 'subir-terceiro' })
  expect(await nomes()).toEqual(['Terceiro', 'voz'])
  expect(await linha()).toEqual(['icone-terceiro', 'icone-voz', 'config'])
  expect(store.get('preferencias')).toEqual({ ordem: ['terceiro', 'voz'], escondidos: [] })

  // Esconde a voz: some da linha (o ⚙ fica, para trazê-la de volta).
  await painel.press({ key: 'ver-voz' })
  expect(await linha()).toEqual(['icone-terceiro', 'config'])
  expect(store.get('preferencias')).toEqual({ ordem: ['terceiro', 'voz'], escondidos: ['voz'] })

  // Settings: o pedido chega ao mod com o motivo config.
  await painel.press({ key: 'config-terceiro' })
  expect(await textos()).toEqual(['linha do terceiro: config'])
  await painel.unmount()
  await ui.unmount()
})

// Mods mal feitos: um manda o ícone sem rótulo de texto, outro um rótulo enorme e
// campos com o tipo errado.
const ruim: Plugin = {
  name: 'ruim',
  register: on => {
    on('session.start', async ($, e, next) => {
      await $.state.set({ plugin: 'ruim', key: 'barraIcone' } as never, { rotulo: 42, pedido: 'x' } as never)
      return next(e)
    })
  },
}
const longo: Plugin = {
  name: 'longo',
  register: on => {
    on('session.start', async ($, e, next) => {
      const torto = { rotulo: '  ABCDEFGHIJKLMNOP ', apagado: 'sim', pedido: 'x', nome: 7, config: 'sim' }
      await $.state.set({ plugin: 'longo', key: 'barraIcone' } as never, torto as never)
      return next(e)
    })
  },
}

test('um ícone torto não quebra a linha: sem rótulo sai, o resto volta ao padrão', { plugins: [vozFalsa, ruim, longo] }, async ($, on) => {
  await comecar($, on)
  const ui = await faixa($)
  const botoes = semMolde(await ui.findAll({ type: 'Button' })).map(b => [String(b.props.key), b.props.label, b.props.dimColor ? 'apagado' : ''])
  expect(botoes).toEqual([
    ['icone-voz', '\u{1F50A}', ''],
    ['icone-longo', 'ABCDEFGHIJKL', ''],
    ['config', ' '.repeat(3), ''], // no desktop, o ⚙ é um desenho por cima de um botão sem texto
  ])
  await ui.unmount()
  // No painel, sem nome de texto vale o do plugin; sem config: true, nada de Settings.
  const painel = await $.ui.mount(PAINEL as never)
  expect((await painel.findAll({ type: 'Text' })).map(t => t.text)).toContain('longo')
  expect(await painel.find({ key: 'config-longo' })).toBeUndefined()
  await painel.unmount()
})

// Um mod com desenho: o SVG, uma legenda (a contagem) e, desligado, o desenho mais fraco.
const comDesenho: Plugin = {
  name: 'desenho',
  register: on => {
    on('session.start', async ($, e, next) => {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>'
      await $.state.set({ plugin: 'desenho', key: 'barraIcone' } as never, { rotulo: 'D', apagado: true, pedido: 0, svg, legenda: '3' } as never)
      return next(e)
    })
  },
}
const svgTorto: Plugin = {
  name: 'torto',
  register: on => {
    on('session.start', async ($, e, next) => {
      await $.state.set({ plugin: 'torto', key: 'barraIcone' } as never, { rotulo: 'X', apagado: false, pedido: 0, svg: '<div>não é svg</div>', legenda: '9' } as never)
      return next(e)
    })
  },
}

test('ícone com SVG: o desenho e a legenda por cima de um botão sem texto, uma área de clique só; SVG torto fica no rótulo', { plugins: [comDesenho, svgTorto] }, async ($, on) => {
  const { cliques } = await comecar($, on)
  const ui = await faixa($)
  const svgs = (await ui.findAll({ type: 'Svg' })).map(s => [s.props.alt, String(s.props.source).startsWith('<svg opacity="0.45"') ? 'apagado' : 'normal'])
  expect(svgs).toEqual([['D', 'apagado'], ['Mods', 'normal']])
  const botoes = semMolde(await ui.findAll({ type: 'Button' })).map(b => [String(b.props.key), b.props.label])
  // O botão do desenho tem espaço para ele e para a legenda (3 + 1 + 1).
  expect(botoes).toEqual([
    ['icone-desenho', ' '.repeat(5)],
    ['icone-torto', 'X'], // sem SVG válido: o rótulo, e nada de legenda
    ['config', ' '.repeat(3)],
  ])
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).toContain('3')
  await ui.press({ key: 'icone-desenho' })
  expect(cliques).toEqual(['desenho abrir clique'])
  await ui.unmount()
})

test('a ordem e os escondidos guardados valem na conversa seguinte', { plugins: [vozFalsa, deTerceiro] }, async ($, on) => {
  await comecar($, on, { preferencias: { ordem: ['terceiro'], escondidos: ['voz'] } })
  const ui = await faixa($)
  const linha = semMolde(await ui.findAll({ type: 'Button' })).map(b => String(b.props.key))
  expect(linha).toEqual(['icone-terceiro', 'config'])
  await ui.unmount()
})

