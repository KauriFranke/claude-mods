import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const MENU = { plugin: 'notas', surface: 'desktop', component: 'ContextMenu' } as const

const FAIXA = {
  plugin: 'notas',
  surface: 'desktop',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 6,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 6 },
    view: {},
  },
} as const

const PAINEL = {
  plugin: 'notas',
  surface: 'desktop',
  component: 'Pane',
  requestId: 'notas',
  props: {
    title: 'Notes',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

// A janela de resposta (Reply na faixa).
const JANELA = {
  ...PAINEL,
  requestId: 'notas-resposta',
  props: { ...PAINEL.props, title: 'Reply', bodyColumns: 50 },
} as const

// As props que o painel passa ao Client de uma fileira (o kit as devolve sem tipo).
type PropsDaPaleta = {
  campo: string
  opcoes: { valor: string; cor?: string; desenho?: string }[]
  atual: string
  vaga: { largura: number; altura: number }
  bolinha: string
}
const propsDa = (el: { props: Record<string, unknown> } | undefined) => el?.props.props as PropsDaPaleta | undefined

// O motor fica abaixo do mod: cada hook aqui responde como o Claude Code responderia.
function motorFalso(on: On, opcoes: { selecao?: { text: string; requestId?: string } } = {}) {
  const store = new Map<string, unknown>()
  const sessao = { id: 'sessao-1' }
  on('session.id', () => ({ value: sessao.id }))
  const enviados: string[] = []
  const copiados: string[] = []
  const avisos: string[] = []
  const paineis: string[] = []
  let agora = 1_700_000_000_000
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.delete', (_, e) => {
    store.delete(e.key)
    return { value: undefined }
  })
  on('clock.now', () => ({ value: (agora += 60_000) }))
  on('ui.selection', () => ({ value: opcoes.selecao }))
  on('ui.toast', (_, e) => {
    avisos.push(e.text)
    return { value: undefined }
  })
  on('ui.copy', (_, e) => {
    copiados.push(e.text)
    return { value: { isCopied: true } }
  })
  const caixa = { text: '' }
  on('prompt.submit', (_, e) => {
    enviados.push(e.text)
    return { text: e.text, origin: e.origin }
  })
  on('prompt.read', () => ({ value: { text: caixa.text, cursor: caixa.text.length } }))
  on('prompt.fill', (_, e) => {
    caixa.text = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  const fechados: string[] = []
  const abertos = new Set<string>()
  on('ui.open', (_, e) => {
    paineis.push(e.id)
    abertos.add(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.panes', () => ({
    value: [...abertos].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })),
  }))
  on('ui.close', (_, e) => {
    fechados.push(e.id)
    abertos.delete(e.id)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const notas = () => (store.get(`notas:${sessao.id}`) ?? []) as { id: string; texto: string; origem?: string }[]
  return { store, sessao, notas, enviados, copiados, avisos, paineis, fechados, caixa }
}

// Cita a nota pelo painel.
async function citar($: Engine, id: string) {
  const ui = await $.ui.mount(PAINEL)
  await ui.press({ key: `citar-${id}` })
  await ui.unmount()
}

const cmd = (command: string, args = '') => ({ command, args }) as never

test('botão direito num trecho selecionado guarda a nota e abre o painel', async ($, on) => {
  const m = motorFalso(on)
  const menu = await $.ui.mount({ ...MENU, props: { selection: { text: 'um trecho', requestId: 'msg-1' } } })
  await menu.press({ key: 'guardar' })
  await menu.unmount()

  expect(m.notas()).toHaveLength(1)
  expect(m.notas()[0]).toMatchObject({ texto: 'um trecho', origem: 'msg-1' })
  expect(m.avisos).toEqual(['Saved to notes'])
  expect(m.paineis).toEqual(['notas'])
})

test('sem seleção, o menu não ganha linha', async ($, on) => {
  motorFalso(on)
  const menu = await $.ui.mount({ ...MENU, props: { link: { href: 'https://example.com' } } })
  expect(await menu.find({ type: 'Button' })).toBeUndefined()
  await menu.unmount()
})

test('/nota guarda o texto escrito, ou a seleção, ou avisa que não há nada', async ($, on) => {
  const m = motorFalso(on, { selecao: { text: 'selecionado', requestId: 'msg-2' } })
  expect((await $.command.run(cmd('nota', 'escrito à mão'))).text).toBe('Saved to notes.')
  expect((await $.command.run(cmd('nota'))).text).toBe('Saved to notes.')
  expect(m.notas().map(n => [n.texto, n.origem])).toEqual([
    ['escrito à mão', undefined],
    ['selecionado', 'msg-2'],
  ])
})

test('/nota sem seleção nem texto não guarda nada', async ($, on) => {
  const m = motorFalso(on)
  expect((await $.command.run(cmd('nota'))).text).toMatch(/^Nothing to save/)
  expect(m.notas()).toEqual([])
  expect(m.paineis).toEqual([])
})

test('painel: a mais nova em cima; Copy e Delete em dois toques', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'primeira'))
  await $.command.run(cmd('nota', 'segunda\nlinha'))
  const [primeira] = m.notas()

  const ui = await $.ui.mount(PAINEL)
  expect((await ui.find({ type: 'Text', text: /notes$/ }))?.text).toBe('2 notes')
  const textos = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  expect(textos.indexOf('segunda\nlinha')).toBeLessThan(textos.indexOf('primeira'))

  await ui.press({ key: `copiar-${primeira!.id}` })
  expect(m.copiados).toEqual(['primeira'])
  expect(m.avisos.at(-1)).toBe('Copied')

  await ui.press({ key: `apagar-${primeira!.id}` })
  expect(m.notas()).toHaveLength(2) // o primeiro toque só pede confirmação
  expect((await ui.find({ key: `apagar-${primeira!.id}` }))?.props.label).toBe('Delete? Press again')
  await ui.press({ key: `apagar-${primeira!.id}` })
  expect(m.notas().map(n => n.texto)).toEqual(['segunda\nlinha'])
  await ui.unmount()
})

test('Quote: a nota aparece acima da caixa de mensagem e entra na próxima mensagem', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'um trecho\nem duas linhas'))
  await $.command.run(cmd('nota', 'outro'))
  const [um, outro] = m.notas()

  const faixaVazia = await $.ui.mount(FAIXA)
  // Nada citado: na faixa, só o 📝.
  expect((await faixaVazia.findAll({ type: 'Button' })).map(b => b.props.key)).toEqual(['icone'])
  await faixaVazia.unmount()

  const ui = await $.ui.mount(PAINEL)
  await ui.press({ key: `citar-${um!.id}` })
  await ui.press({ key: `citar-${outro!.id}` })
  expect((await ui.find({ key: `citar-${um!.id}` }))?.props.label).toBe('Quoted ✓')
  await ui.press({ key: `citar-${outro!.id}` }) // de novo: desfaz
  expect((await ui.find({ key: `citar-${outro!.id}` }))?.props.label).toBe('Quote')
  await ui.unmount()

  const faixa = await $.ui.mount(FAIXA)
  expect((await faixa.find({ type: 'Text', text: /trecho/ }))?.text).toBe('“um trecho em duas linhas”')
  expect(await faixa.find({ key: `tirar-${um!.id}` })).toBeDefined()
  // Reply abre a janela de resposta: o trecho em cima, o campo de várias linhas embaixo.
  await faixa.press({ key: `responder-${um!.id}` })
  expect(m.paineis.at(-1)).toBe('notas-resposta')
  expect((await faixa.find({ key: `responder-${um!.id}` }))?.props.label).toBe('Replying…')
  const janela = await $.ui.mount(JANELA)
  expect((await janela.find({ type: 'Text' }))?.text).toBe('um trecho\nem duas linhas')
  expect((await janela.find({ key: 'resposta' }))?.props.rows).toBe(6)
  // Enter no campo salva e fecha a janela; a resposta aparece embaixo da citação na faixa.
  await janela.input({ key: 'resposta', text: 'resposta a ele' })
  await janela.unmount()
  expect(m.fechados.at(-1)).toBe('notas-resposta')
  expect((await faixa.find({ type: 'Text', text: /resposta a ele/ }))?.text).toBe('  resposta a ele')
  // Edit reply reabre a janela com o que já estava escrito; Save guarda o que foi digitado.
  await faixa.press({ key: `responder-${um!.id}` })
  const deNovo = await $.ui.mount(JANELA)
  expect((await deNovo.find({ key: 'resposta' }))?.props.value).toBe('resposta a ele')
  await deNovo.input({ key: 'resposta', text: 'resposta editada', kind: 'change' })
  await deNovo.press({ key: 'salvar-resposta' })
  await deNovo.unmount()
  await faixa.unmount()

  // Ao enviar: no formato do Citar do app (trecho, resposta, caixa), e a faixa esvazia.
  await $.prompt.submit({ text: 'e mais isto', origin: { kind: 'composer' } } as never)
  expect(m.enviados).toEqual(['<!-- reply 1 -->\n> um trecho\n> em duas linhas\n\nresposta editada\n\ne mais isto'])
  await $.prompt.submit({ text: 'depois', origin: { kind: 'composer' } } as never)
  expect(m.enviados.at(-1)).toBe('depois')
})

test('Quote: ✕ na faixa tira a citação; mensagem de outro plugin não leva a citação', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const [n] = m.notas()
  const ui = await $.ui.mount(PAINEL)
  await ui.press({ key: `citar-${n!.id}` })
  await ui.unmount()

  // Citou: a janela de resposta já abre, como no Citar do app; Cancel fecha sem guardar.
  expect(m.paineis.at(-1)).toBe('notas-resposta')
  const janela = await $.ui.mount(JANELA)
  expect((await janela.find({ type: 'Text' }))?.text).toBe('trecho')
  await janela.input({ key: 'resposta', text: 'desisti', kind: 'change' })
  await janela.press({ key: 'cancelar-resposta' })
  await janela.unmount()
  expect(m.fechados.at(-1)).toBe('notas-resposta')

  await $.prompt.submit({ text: 'do plugin', origin: { kind: 'plugin', name: 'outro' } } as never)
  expect(m.enviados).toEqual(['do plugin'])

  const faixa = await $.ui.mount(FAIXA)
  await faixa.press({ key: `tirar-${n!.id}` })
  await faixa.unmount()
  await $.prompt.submit({ text: 'sem citação', origin: { kind: 'composer' } } as never)
  expect(m.enviados.at(-1)).toBe('sem citação')
})

test('painel vazio explica como guardar; lixo gravado não quebra', async ($, on) => {
  const m = motorFalso(on)
  m.store.set('notas:sessao-1', [{ id: 1 }, 'x'])
  const ui = await $.ui.mount(PAINEL)
  expect((await ui.find({ type: 'Text' }))?.text).toMatch(/^No notes yet/)
  await ui.unmount()
})

test('Send na faixa: envia a citação com a resposta digitada, mesmo com a caixa vazia', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const [n] = m.notas()
  await citar($, n!.id)

  const faixa = await $.ui.mount(FAIXA)
  await faixa.press({ key: `responder-${n!.id}` })
  // Digitou na janela e não salvou: o Send da janela leva assim mesmo, e a fecha.
  const janela = await $.ui.mount(JANELA)
  await janela.input({ key: 'resposta', text: 'só a resposta', kind: 'change' })
  await janela.press({ key: 'enviar-resposta' })
  await janela.unmount()
  await faixa.unmount()
  expect(m.fechados.at(-1)).toBe('notas-resposta')
  expect(m.enviados).toEqual(['<!-- reply 1 -->\n> trecho\n\nsó a resposta'])

  // Depois do Send, a faixa esvazia.
  const vazia = await $.ui.mount(FAIXA)
  expect(await vazia.find({ key: 'enviar' })).toBeUndefined()
  await vazia.unmount()
})

test('Send leva junto o que está na caixa e a limpa', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const [n] = m.notas()
  await citar($, n!.id)
  m.caixa.text = 'e isto'
  const faixa = await $.ui.mount(FAIXA)
  await faixa.press({ key: 'enviar' })
  await faixa.unmount()
  expect(m.enviados).toEqual(['<!-- reply 1 -->\n> trecho\n\ne isto'])
  expect(m.caixa.text).toBe('')
})

test('origem unclassified (app desktop) leva a citação; outra origem avisa e guarda', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const [n] = m.notas()
  await citar($, n!.id)

  await $.prompt.submit({ text: 'de um par', origin: { kind: 'peer', from: 'x' } } as never)
  expect(m.enviados).toEqual(['de um par'])
  expect(m.avisos.at(-1)).toMatch(/^Quotes kept for your next message/)

  await $.prompt.submit({ text: 'minha', origin: { kind: 'unclassified' } } as never)
  expect(m.enviados.at(-1)).toBe('<!-- reply 1 -->\n> trecho\n\nminha')
})

test('o balão da mensagem enviada mostra as citações na hora', async ($, on) => {
  const m = motorFalso(on)
  // O motor desenha o balão com o texto que recebe.
  on('ui.render', { component: 'UserMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{e.props.text}</Text>
  })
  await $.command.run(cmd('nota', 'trecho'))
  const [n] = m.notas()
  await citar($, n!.id)
  await $.prompt.submit({ text: 'minha resposta', origin: { kind: 'composer' } } as never)

  const balao = (text: string, kind = 'composer') =>
    $.ui.mount({
      plugin: 'notas',
      surface: 'desktop',
      component: 'UserMessage',
      props: { text, origin: { kind }, isExpanded: true },
    } as never)
  const enviado = await balao('minha resposta')
  // O trecho numa caixa (o cartão), a mensagem embaixo.
  expect((await enviado.findAll({ type: 'Text' })).map(t => t.text)).toEqual(['trecho', 'minha resposta'])
  expect((await enviado.findAll({ type: 'Box' })).some(b => b.props.borderStyle === 'round')).toBe(true)
  await enviado.unmount()

  // Outra mensagem, ou a mesma de outro remetente, fica como está.
  const outra = await balao('outra coisa')
  expect((await outra.find({ type: 'Text' }))?.text).toBe('outra coisa')
  await outra.unmount()
  const dePar = await balao('minha resposta', 'peer')
  expect((await dePar.find({ type: 'Text' }))?.text).toBe('minha resposta')
  await dePar.unmount()
})

test('Enter na caixa leva a resposta digitada na janela, mesmo sem salvar', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const [n] = m.notas()
  await citar($, n!.id)
  const faixa = await $.ui.mount(FAIXA)
  await faixa.press({ key: `responder-${n!.id}` })
  await faixa.unmount()
  const janela = await $.ui.mount(JANELA)
  await janela.input({ key: 'resposta', text: 'sem salvar', kind: 'change' })
  await janela.unmount()
  await $.prompt.submit({ text: 'a', origin: { kind: 'composer' } } as never)
  expect(m.enviados).toEqual(['<!-- reply 1 -->\n> trecho\n\nsem salvar\n\na'])
})

test('painel: a prévia do estilo troca o fundo e grava a escolha', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const ui = await $.ui.mount(PAINEL)
  expect(await ui.find({ key: 'paleta-fundo' })).toBeUndefined() // fechada
  await ui.press({ key: 'estilo' })
  const fundo = await ui.find({ key: 'paleta-fundo' })
  expect(fundo?.props.module).toMatch(/paleta\.tsx$/)
  expect(fundo?.props.props).toEqual({
    campo: 'fundo',
    opcoes: [
      { valor: 'cinza', cor: 'rgb(127, 127, 127)' },
      { valor: 'cinzaEscuro', cor: 'rgb(85, 85, 85)' }, // perto do cinza escuro da caixa de mensagem
      { valor: 'azul', cor: 'rgb(90, 150, 220)' },
      { valor: 'verde', cor: 'rgb(80, 175, 115)' },
      { valor: 'amarelo', cor: 'rgb(215, 175, 60)' },
      { valor: 'laranja', cor: 'rgb(215, 119, 87)' }, // o laranja do Claude
      { valor: 'vermelho', cor: 'rgb(215, 85, 95)' },
      { valor: 'roxo', cor: 'rgb(150, 110, 215)' },
      { valor: 'nenhum' }, // sem cor: ∅
    ],
    atual: 'cinza',
    largura: 40,
    bolinha: '⬤',
    vaga: { largura: 4, altura: 2 },
  })
  expect(await ui.find({ type: 'Text', text: 'Background · Gray' })).not.toBe(undefined)
  // As duas fileiras ficam no mesmo painel: a de fundo vem primeiro (y 0–2 da sua região).
  await ui.pointer({ type: 'down', x: 9, y: 1, button: 'left', in: 'paleta-fundo' }) // a terceira vaga (x 8–11)
  await ui.pointer({ type: 'up', x: 9, y: 1, button: 'left', in: 'paleta-fundo' })
  expect(m.store.get('estilo')).toEqual({ fundo: 'azul', forma: 'caixa', borda: 'cinza' })
  expect(await ui.find({ type: 'Text', text: 'Background · Blue' })).not.toBe(undefined)
  expect((await ui.findAll({ type: 'Box' })).some(b => b.props.backgroundColor === 'rgba(90, 150, 220, 0.22)')).toBe(true)
  await ui.press({ key: 'estilo' })
  await ui.unmount()
})

test('painel: a borda é uma fileira de bolinhas clicáveis, nas mesmas cores do fundo', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const ui = await $.ui.mount(PAINEL)
  await ui.press({ key: 'estilo' })
  const paleta = await ui.find({ key: 'paleta-borda' })
  // O cinza escuro e o laranja são as cores do tema do app (caixa de mensagem e Claude).
  expect(propsDa(paleta)?.opcoes.map(o => o.cor)).toEqual([
    'rgb(127, 127, 127)', 'promptBorder', 'rgb(90, 150, 220)', 'rgb(80, 175, 115)',
    'rgb(215, 175, 60)', 'claude', 'rgb(215, 85, 95)', 'rgb(150, 110, 215)',
  ])
  expect(propsDa(paleta)?.atual).toBe('cinza') // o padrão
  expect(paleta?.props.height).toBe(2) // 40 colunas: as 8 vagas de 4 cabem numa linha
  expect(await ui.find({ type: 'Text', text: 'Border color · Gray' })).not.toBe(undefined)
  const clicar = async (x: number, y: number) => {
    await ui.pointer({ type: 'down', x, y, button: 'left', in: 'paleta-borda' })
    await ui.pointer({ type: 'up', x, y, button: 'left', in: 'paleta-borda' })
  }
  await clicar(21, 1) // a sexta vaga (x 20–23): Orange, o laranja do Claude
  expect(m.store.get('estilo')).toEqual({ fundo: 'cinza', forma: 'caixa', borda: 'laranja' })
  expect(propsDa(await ui.find({ key: 'paleta-borda' }))?.atual).toBe('laranja')
  expect(await ui.find({ type: 'Text', text: 'Border color · Orange' })).not.toBe(undefined)
  expect((await ui.findAll({ type: 'Box' })).some(b => b.props.borderColor === 'claude')).toBe(true)
  // Apertar numa cor e soltar em outra não escolhe nada.
  await ui.pointer({ type: 'down', x: 1, y: 1, button: 'left', in: 'paleta-borda' })
  await ui.pointer({ type: 'up', x: 6, y: 1, button: 'left', in: 'paleta-borda' })
  expect(m.store.get('estilo')).toEqual({ fundo: 'cinza', forma: 'caixa', borda: 'laranja' })
  await ui.unmount()
})

test('painel no terminal: vaga de 3 linhas, para a bolinha caber dentro do contorno', async ($, on) => {
  motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const ui = await $.ui.mount({ ...PAINEL, surface: 'terminal' })
  await ui.press({ key: 'estilo' })
  const paleta = await ui.find({ key: 'paleta-borda' })
  expect(propsDa(paleta)?.vaga).toEqual({ largura: 4, altura: 3 })
  expect(propsDa(paleta)?.bolinha).toBe('●')
  expect(paleta?.props.height).toBe(3) // as 8 cores numa linha de 3
  await ui.unmount()
})

test('painel sem Client (celular): fundo e borda viram botões com o nome', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const ui = await $.ui.mount({ ...PAINEL, surface: 'mobile' })
  await ui.press({ key: 'estilo' })
  expect(await ui.find({ key: 'paleta-borda' })).toBe(undefined)
  expect((await ui.find({ key: 'estilo-fundo-cinza' }))?.props.label).toBe('Gray ✓')
  expect((await ui.find({ key: 'estilo-borda-cinza' }))?.props.label).toBe('Gray ✓')
  await ui.press({ key: 'estilo-borda-cinzaEscuro' })
  await ui.press({ key: 'estilo-fundo-nenhum' })
  expect(m.store.get('estilo')).toEqual({ fundo: 'nenhum', forma: 'caixa', borda: 'cinzaEscuro' })
  expect((await ui.find({ key: 'estilo-borda-cinzaEscuro' }))?.props.label).toBe('Dark gray ✓')
  await ui.unmount()
})

test('painel: a forma do contorno (como numa planilha) muda os blocos do balão', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'trecho'))
  const ui = await $.ui.mount(PAINEL)
  await ui.press({ key: 'estilo' })
  const formas = await ui.find({ key: 'paleta-forma' })
  expect(propsDa(formas)?.opcoes).toEqual([
    { valor: 'caixa', desenho: '▢' },
    { valor: 'cima', desenho: '▔' },
    { valor: 'direita', desenho: '▕' },
    { valor: 'embaixo', desenho: '▁' },
    { valor: 'esquerda', desenho: '▏' },
    { valor: 'nenhuma' }, // ∅
  ])
  expect(await ui.find({ type: 'Text', text: 'Outline · Box' })).not.toBe(undefined)
  const clicar = async (x: number) => {
    await ui.pointer({ type: 'down', x, y: 1, button: 'left', in: 'paleta-forma' })
    await ui.pointer({ type: 'up', x, y: 1, button: 'left', in: 'paleta-forma' })
  }
  // Vagas de 4 colunas: caixa 0–3, cima 4–7, direita 8–11, embaixo 12–15, esquerda 16–19, nenhuma 20–23.
  // Uma linha de um lado só, no desktop: uma faixa fina pintada na cor escolhida.
  const faixas = async () => (await ui.findAll({ type: 'Box' })).filter(b => b.props.backgroundColor === 'rgb(127, 127, 127)')
  await clicar(17)
  expect(m.store.get('estilo')).toEqual({ fundo: 'cinza', forma: 'esquerda', borda: 'cinza' })
  expect((await faixas()).map(b => b.props.width)).toContain(0.3)
  expect((await ui.findAll({ type: 'Box' })).some(b => b.props.borderColor === 'rgb(127, 127, 127)')).toBe(false)
  await clicar(13)
  expect(m.store.get('estilo')).toEqual({ fundo: 'cinza', forma: 'embaixo', borda: 'cinza' })
  expect((await faixas()).map(b => b.props.height)).toContain(0.07)
  await clicar(5)
  expect(m.store.get('estilo')).toEqual({ fundo: 'cinza', forma: 'cima', borda: 'cinza' })
  await clicar(9)
  expect(m.store.get('estilo')).toEqual({ fundo: 'cinza', forma: 'direita', borda: 'cinza' })
  // Nenhuma: a cor da borda não serve, e a fileira dela some.
  expect(await ui.find({ key: 'paleta-borda' })).not.toBe(undefined)
  await clicar(21)
  expect(m.store.get('estilo')).toEqual({ fundo: 'cinza', forma: 'nenhuma', borda: 'cinza' })
  expect(await ui.find({ key: 'paleta-borda' })).toBe(undefined)
  await ui.unmount()
})

test('faixa: o 📝 mostra quantas notas há e abre e fecha o painel', async ($, on) => {
  const m = motorFalso(on)
  const vazia = await $.ui.mount(FAIXA)
  expect((await vazia.find({ key: 'icone' }))?.props).toMatchObject({ label: '\u{1F4DD}', dimColor: true })
  await vazia.unmount()

  await $.command.run(cmd('nota', 'um'))
  await $.command.run(cmd('nota', 'dois'))
  const faixa = await $.ui.mount(FAIXA)
  expect((await faixa.find({ key: 'icone' }))?.props).toMatchObject({ label: '\u{1F4DD} 2', dimColor: false })
  // /nota deixou o painel à vista: o 📝 fecha; de novo, abre.
  const abertos = m.paineis.length
  await faixa.press({ key: 'icone' })
  expect(m.fechados).toEqual(['notas'])
  await faixa.press({ key: 'icone' })
  expect(m.paineis).toHaveLength(abertos + 1)
  expect(m.fechados).toEqual(['notas'])
  await faixa.unmount()
})

test('faixa: cede a vez a uma pesquisa do app', async ($, on) => {
  motorFalso(on)
  const faixa = await $.ui.mount({ ...FAIXA, props: { ...FAIXA.props, hasSurvey: true } })
  expect(await faixa.find({ key: 'icone' })).toBeUndefined()
  await faixa.unmount()
})

test('as notas são de cada conversa', async ($, on) => {
  const m = motorFalso(on)
  await $.command.run(cmd('nota', 'desta conversa'))
  m.sessao.id = 'sessao-2'
  expect(m.notas()).toEqual([])
  const faixa = await $.ui.mount(FAIXA)
  expect((await faixa.find({ key: 'icone' }))?.props.label).toBe('\u{1F4DD}')
  await faixa.unmount()
  await $.command.run(cmd('nota', 'da outra'))
  expect(m.notas().map(n => n.texto)).toEqual(['da outra'])
  m.sessao.id = 'sessao-1'
  expect(m.notas().map(n => n.texto)).toEqual(['desta conversa'])
})

test('as notas de antes (de todas as conversas) vão para a conversa onde o painel abre', async ($, on) => {
  const m = motorFalso(on)
  m.store.set('notas', [{ id: 'velha', texto: 'antiga', quando: 1 }])
  await $.command.run(cmd('nota', 'nova'))
  expect(m.notas().map(n => n.texto)).toEqual(['antiga', 'nova'])
  expect(m.store.has('notas')).toBe(false)
  m.sessao.id = 'sessao-2'
  await $.command.run(cmd('notas'))
  expect(m.notas()).toEqual([])
})

// A barra de mentira (roda à parte): avisa que está aqui e tem um botão que clica no 📝.
const barraFalsa = {
  name: 'barra',
  register: (on: On) => {
    on('session.start', async ($, e, next) => {
      await $.state.set({ plugin: 'barra', key: 'presente' }, true)
      return next(e)
    })
    on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
      if (e.plugin !== 'barra') return next(e)
      const { Box, Button, Text } = $.ui.resolve(e)
      // Cada clique alterna: fechar, abrir, fechar…
      const clicar = async () => {
        const { value } = await $.state.get({ plugin: 'barra', key: 'clique' })
        const abrir = value ? !value.abrir : false
        await $.state.set({ plugin: 'barra', key: 'clique' }, { mod: 'notas', n: (value?.n ?? 0) + 1, abrir, motivo: 'clique' })
      }
      // Outro mod abrindo no lugar: o notas não mexe no painel.
      const troca = async () => {
        const { value } = await $.state.get({ plugin: 'barra', key: 'clique' })
        await $.state.set({ plugin: 'barra', key: 'clique' }, { mod: 'notas', n: (value?.n ?? 0) + 1, abrir: false, motivo: 'troca' })
      }
      // O Settings do painel da barra.
      const config = async () => {
        const { value } = await $.state.get({ plugin: 'barra', key: 'clique' })
        await $.state.set({ plugin: 'barra', key: 'clique' }, { mod: 'notas', n: (value?.n ?? 0) + 1, abrir: true, motivo: 'config' })
      }
      const { value: icone } = await $.state.get({ plugin: 'notas', key: 'barraIcone' })
      return (
        <Box>
          <Button key="clicar-notas" label="📝" onPress={clicar} />
          <Button key="troca-notas" label="troca" onPress={troca} />
          <Button key="config-notas" label="Settings" onPress={config} />
          <Text>{`pedido ${icone?.pedido ?? 0}`}</Text>
          <Text>{`icone ${icone?.nome} ${icone?.config}`}</Text>
        </Box>
      )
    })
  },
}

test('com a barra: o 📝 sai da faixa do notas (só as citações ficam); o clique da barra abre e fecha o painel', { plugins: [barraFalsa] }, async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(cmd('nota', 'um trecho'))
  const sem = await $.ui.mount(FAIXA)
  // Sem citação: nada do notas na faixa (o que sobra é o botão da barra de mentira).
  expect((await sem.findAll({ type: 'Button' })).map(b => b.props.key)).toEqual(['clicar-notas', 'troca-notas', 'config-notas'])
  expect(await sem.find({ type: 'Text', text: /^pedido/ })).toMatchObject({ text: 'pedido 0' })
  await sem.unmount()

  const [n] = m.notas()
  await citar($, n!.id)
  const comCitacao = await $.ui.mount(FAIXA)
  expect(await comCitacao.find({ key: 'icone' })).toBeUndefined()
  expect(await comCitacao.find({ key: `tirar-${n!.id}` })).toBeDefined()
  // Citar subiu o pedido do ícone: a barra deixa o notas aberto e recolhe o resto.
  expect(await comCitacao.find({ type: 'Text', text: /^pedido/ })).toMatchObject({ text: 'pedido 1' })
  await comCitacao.unmount()

  // Outro mod abriu no lugar: o painel fica como está.
  const barra = await $.ui.mount({ ...FAIXA, plugin: 'barra' } as never)
  await barra.press({ key: 'troca-notas' })
  expect(m.fechados).toEqual([])
  // /nota deixou o painel à vista: abrir não reabre; fechar fecha; abrir de novo abre.
  const antes = m.paineis.length
  await barra.press({ key: 'clicar-notas' })
  expect(m.paineis).toHaveLength(antes)
  await barra.press({ key: 'clicar-notas' })
  expect(m.fechados).toEqual(['notas'])
  const abertos = m.paineis.length
  await barra.press({ key: 'clicar-notas' })
  expect(m.paineis).toHaveLength(abertos + 1)
  await barra.unmount()
})

test('com a barra: o Settings do painel dela abre o painel Notes com o estilo à mostra', { plugins: [barraFalsa] }, async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const barra = await $.ui.mount({ ...FAIXA, plugin: 'barra' } as never)
  // O notas se apresenta à barra com nome e com configurações.
  expect(await barra.find({ type: 'Text', text: /^icone/ })).toMatchObject({ text: 'icone Notes true' })
  await barra.press({ key: 'config-notas' })
  await barra.unmount()
  expect(m.paineis).toEqual(['notas'])
  const painel = await $.ui.mount(PAINEL)
  expect((await painel.find({ key: 'estilo' }))?.props.label).toBe('Quote style ▾')
  await painel.unmount()
})

test('o balão fica igual nos três jeitos de enviar: com texto, só com imagem, e pelo Send do mod', async ($, on) => {
  const m = motorFalso(on)
  // O motor desenha a linha da mensagem com o texto que recebe.
  on('ui.render', { component: 'UserMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>{`linha do app: ${e.props.text}`}</Text>
  })
  const balao = (text: string, kind = 'composer') =>
    $.ui.mount({ plugin: 'notas', surface: 'desktop', component: 'UserMessage', props: { text, origin: { kind }, isExpanded: true } } as never)
  const textos = async (ui: Awaited<ReturnType<typeof balao>>) => (await ui.findAll({ type: 'Text' })).map(t => t.text)

  // Só com imagem: a caixa vai vazia (a marca da imagem não conta); a linha do app fica embaixo do cartão.
  await $.command.run(cmd('nota', 'um'))
  await citar($, m.notas()[0]!.id)
  await $.prompt.submit({ text: '', origin: { kind: 'composer' } } as never)
  const soImagem = await balao('[Image #1]')
  expect(await textos(soImagem)).toEqual(['um', 'linha do app: [Image #1]'])
  await soImagem.unmount()

  // Pelo Send do mod: o app embrulha a mensagem; o mod a reconhece e desenha o mesmo cartão.
  await $.command.run(cmd('nota', 'dois'))
  await citar($, m.notas()[1]!.id)
  m.caixa.text = 'e isto'
  const faixa = await $.ui.mount(FAIXA)
  await faixa.press({ key: 'enviar' })
  await faixa.unmount()
  const embrulhada = `The notas plugin sent a message:\n${m.enviados.at(-1)}\n\nAddress the message above.`
  const doMod = await balao(embrulhada, 'unclassified') // o mod tira a origem dele ao enviar
  expect(await textos(doMod)).toEqual(['dois', 'e isto'])
  await doMod.unmount()
})
