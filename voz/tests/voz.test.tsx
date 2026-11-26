import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { escolherVozMac } from '../hooks/register'

const FAIXA = {
  plugin: 'voz',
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

const ENV: Record<string, string> = {
  LOCALAPPDATA: 'C:\\Users\\teste\\AppData\\Local',
  USERPROFILE: 'C:\\Users\\teste',
  TEMP: 'C:\\Temp',
  HOME: '/Users/teste',
}

// O motor fica abaixo do mod: cada hook aqui responde como o Claude Code responderia.
// Simula um Windows (ou um Mac, com `mac`); `kokoro` diz se o setup já foi feito.
// `rodar` responde a cada processo; sem ele, todo processo sai com 0 e sem saída.
type Saida = { exitCode: number; stdout?: string }
function motorFalso(
  on: On,
  opcoes: { kokoro?: boolean; idioma?: string; mac?: boolean; rodar?: (argv: string[]) => Saida; fora?: boolean } = {},
) {
  const { kokoro = true, idioma = 'pt-BR', mac = false, rodar } = opcoes
  // `fora`: o servidor do Kokoro começa fora do ar e sobe quando o mod roda o iniciar_servidor.py.
  let noAr = !opcoes.fora
  const store = new Map<string, unknown>([['idioma', idioma]])
  const pedidos: { url: string; body: string }[] = []
  const processos: string[][] = []
  const prompts: string[] = []
  const paineis: string[] = []
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('session.machine', () => ({
    value: mac
      ? { sysname: 'Darwin', release: '27.0', machine: 'arm64', packageManagers: [], runtimes: [] }
      : { sysname: 'Windows_NT', release: '10', machine: 'x86_64', packageManagers: [], runtimes: [] },
  }))
  on('env.get', (_, e) => ({ value: ENV[e.name] }))
  on('fs.stat', (_, e) =>
    kokoro && /python\.exe$|kokoro-v1\.0\.onnx$/.test(e.path)
      ? { value: { kind: 'file' as const, size: 1, mtimeMs: 0, isLink: false } }
      : { deny: 'ENOENT' },
  )
  on('fs.write', () => ({ value: undefined }))
  on('http.fetch', (_, e) => {
    pedidos.push({ url: e.url, body: String(e.init?.body ?? '') })
    if (!noAr) throw new Error('ECONNREFUSED')
    if (e.url.endsWith('/sair')) noAr = false
    return { value: { status: 200, ok: true, headers: {}, text: 'ok' } }
  })
  on('process.run', (_, e) => {
    processos.push([...e.argv])
    if (e.argv.some(a => a.endsWith('iniciar_servidor.py'))) noAr = true
    const { exitCode, stdout = '' } = rodar?.([...e.argv]) ?? { exitCode: 0 }
    return { value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('prompt.submit', (_, e) => {
    prompts.push(e.text)
    return { text: e.text }
  })
  on('tool.register', (_, e) => ({ value: { tool: `mcp__voz__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', (_, e) => {
    paineis.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return { store, pedidos, processos, prompts, paineis }
}

const voz = (args: string) => ({ command: 'voz', args }) as never
// O painel faz GET /ping a cada desenho: a fala é o último POST /falar.
const ultimaFala = (m: { pedidos: { url: string; body: string }[] }) => [...m.pedidos].reverse().find(p => p.url.endsWith('/falar'))
const falas = (m: { pedidos: { url: string }[] }) => m.pedidos.filter(p => p.url.endsWith('/falar')).length

const PAINEL = <S extends 'desktop' | 'terminal' | 'mobile' = 'desktop'>(placement: 'dock' | 'widget' = 'dock', surface?: S) =>
  ({
    plugin: 'voz',
    component: 'Pane',
    requestId: 'voz',
    surface: (surface ?? 'desktop') as S,
    props: { title: 'Voz', isFocused: false, bodyColumns: 36, placement, scroll: { offset: 0, bodyRows: 20 }, view: {} },
  }) as const

test('/voz off vale só nesta conversa; "off tudo" vale para todas', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect((await $.command.run(voz('off'))).text).toBe('Voz desligada nesta conversa.')
  expect(m.store.get('ligada')).toBe(undefined) // a global não mudou

  const calada = await $.tool.call({ tool: 'mcp__voz__falar', texto: 'oi', idioma: 'pt-BR' })
  expect(String(calada.result)).toMatch(/off in this conversation/)
  expect(m.pedidos.filter(p => p.url.endsWith('/falar')).length).toBe(0)

  expect((await $.command.run(voz('off tudo'))).text).toBe('Voz desligada em todas as conversas.')
  expect(m.store.get('ligada')).toBe(false)

  expect((await $.command.run(voz('on'))).text).toBe('Voz ligada nesta conversa.')
  expect(m.store.get('ligada')).toBe(false) // ligar aqui não religa as outras
})

test('falar manda texto, voz e idioma ao Kokoro, em ASCII', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const r = await $.tool.call({ tool: 'mcp__voz__falar', texto: 'Ação: você.', idioma: 'pt-BR' })
  expect(String(r.result)).toBe('Speaking.')
  const pedido = m.pedidos.find(p => p.url.endsWith('/falar'))
  expect(pedido?.body).toBe('{"texto":"A\\u00e7\\u00e3o: voc\\u00ea.","voz":"pf_dora","lang":"pt-br","ocioso":1800}')

  const longo = await $.tool.call({ tool: 'mcp__voz__falar', texto: 'x'.repeat(601), idioma: 'en-US' })
  expect(longo.isError || typeof longo.deny === 'string').toBe(true)
})

test('o idioma escolhido manda; sem escolha, a primeira fala grava o da conversa', async ($, on) => {
  const m = motorFalso(on) // escolheu pt-BR
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const outro = await $.tool.call({ tool: 'mcp__voz__falar', texto: 'Hello.', idioma: 'en-US' })
  expect(outro.isError).toBe(true)
  expect(String(outro.result)).toMatch(/chose to hear Português \(Brasil\).*idioma "pt-BR"/)
  expect(m.pedidos.filter(p => p.url.endsWith('/falar')).length).toBe(0)
  expect(m.store.get('idioma')).toBe('pt-BR') // a fala não apaga a escolha

  m.store.set('idioma', 'en-US') // trocou no seletor
  m.store.set('voz:en-US', 'af_bella')
  await $.tool.call({ tool: 'mcp__voz__falar', texto: 'Hello.', idioma: 'en-US' })
  expect(JSON.parse(ultimaFala(m)?.body ?? '{}')).toEqual({ texto: 'Hello.', voz: 'af_bella', lang: 'en-us', ocioso: 1800 })

  m.store.delete('idioma') // nunca escolheu
  await $.tool.call({ tool: 'mcp__voz__falar', texto: 'Hola.', idioma: 'es' })
  expect(JSON.parse(ultimaFala(m)?.body ?? '{}')).toEqual({ texto: 'Hola.', voz: 'ef_dora', lang: 'es', ocioso: 1800 })
  expect(m.store.get('idioma')).toBe('es')
})

test('sem Kokoro, fala com a voz do Windows e sugere /voz setup uma vez', async ($, on) => {
  const m = motorFalso(on, { kokoro: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const r1 = await $.tool.call({ tool: 'mcp__voz__falar', texto: 'Olá.', idioma: 'pt-BR' })
  expect(String(r1.result)).toMatch(/\/voz setup/)
  const sapi = m.processos.find(a => a.join(' ').includes('sapi.ps1'))
  expect(sapi?.join(' ')).toMatch(/-Culture.+pt-BR/)
  expect(m.pedidos.filter(p => p.url.endsWith('/falar')).length).toBe(0)

  const r2 = await $.tool.call({ tool: 'mcp__voz__falar', texto: 'De novo.', idioma: 'pt-BR' })
  expect(String(r2.result)).toBe('Speaking.')
})

test('/voz setup pede ao Claude para rodar o setup_voz.py', async ($, on) => {
  const m = motorFalso(on, { kokoro: false })
  const relogio = mock.clock(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const r = await $.command.run(voz('setup'))
  expect(r.text).toMatch(/Kokoro/)
  expect(m.prompts.length).toBe(0)
  await relogio.advance(100) // o pedido sai logo depois do comando
  expect(m.prompts.length).toBe(1)
  expect(m.prompts[0]).toMatch(/setup_voz\.py/)
  expect(m.prompts[0]).toMatch(/py -3/)
})

// Um Mac como o de teste: `python3` é o 3.9 do sistema; o 3.11 do Homebrew fora do PATH do app.
const pythonsDoMac = (versoes: Record<string, string>) => (argv: string[]): Saida =>
  argv[1] === '--version' && versoes[argv[0]!] ? { exitCode: 0, stdout: `Python ${versoes[argv[0]!]}` } : { exitCode: 127 }

test('/voz setup no Mac usa o Python 3.10+ mais novo, não o python3 3.9', async ($, on) => {
  const m = motorFalso(on, {
    kokoro: false,
    mac: true,
    rodar: pythonsDoMac({ python3: '3.9.6', '/opt/homebrew/bin/python3.11': '3.11.15' }),
  })
  const relogio = mock.clock(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.command.run(voz('setup'))
  await relogio.advance(100)
  expect(m.prompts[0]).toMatch(/`\/opt\/homebrew\/bin\/python3\.11`/)
  expect(m.prompts[0]).not.toMatch(/`python3`/)
  expect(m.prompts[0]).toMatch(/setup_voz\.py/)
})

test('/voz setup no Mac sem Python 3.10+ diz como instalar e não manda rodar', async ($, on) => {
  const m = motorFalso(on, { kokoro: false, mac: true, rodar: pythonsDoMac({ python3: '3.9.6' }) })
  const relogio = mock.clock(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.command.run(voz('setup'))
  await relogio.advance(100)
  expect(m.prompts[0]).toMatch(/brew install python/)
  expect(m.prompts[0]).toMatch(/do not run it with an older Python/)
  expect(m.prompts[0]).not.toMatch(/Run this script with/)
})

test('a voz do Mac pula as de efeito e usa a região do Kokoro', () => {
  // Trecho real de "say -v ?" num macOS 27, na ordem em que ele lista.
  const say = [
    'Albert              en_US    # Hello! My name is Albert.',
    'Amélie              fr_CA    # Bonjour! Je m’appelle Amélie.',
    'Bad News            en_US    # Hello! My name is Bad News.',
    'Eddy (English (US)) en_US    # Hello! My name is Eddy.',
    'Eddy (French (France)) fr_FR    # Bonjour, je m’appelle Eddy.',
    'Eddy (Portuguese (Brazil)) pt_BR    # Olá, meu nome é Eddy.',
    'Fred                en_US    # Hello! My name is Fred.',
    'Mónica              es_ES    # ¡Hola! Me llamo Mónica.',
    'Samantha (English (US)) en_US    # Hello! My name is Samantha.',
  ].join('\n')
  expect(escolherVozMac(say, 'en-US')).toBe('Eddy (English (US))')
  expect(escolherVozMac(say, 'fr')).toBe('Eddy (French (France))')
  expect(escolherVozMac(say, 'pt-BR')).toBe('Eddy (Portuguese (Brazil))')
  expect(escolherVozMac(say, 'es')).toBe('Mónica')
  expect(escolherVozMac(say, 'ja')).toBeUndefined()
  expect(escolherVozMac('Albert en_US # Hello!', 'en-US')).toBeUndefined()
})

const rotas = (m: { pedidos: { url: string }[] }) => m.pedidos.map(p => p.url.replace(/^.*\//, '/'))
const lancamentos = (m: { processos: string[][] }) => m.processos.filter(a => a.some(x => x.endsWith('iniciar_servidor.py')))

test('desligar, mesmo só nesta conversa, cala e descarrega o Kokoro', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...FAIXA, surface: 'desktop' })
  await ui.press({ key: 'icone' }) // abre a faixa
  await ui.select({ key: 'aqui', value: 'desligada' }) // desliga só aqui
  expect(rotas(m).filter(r => r !== '/ping')).toEqual(['/parar', '/sair'])
  await ui.unmount()

  m.pedidos.length = 0
  await $.tool.call({ tool: 'mcp__voz__ajustar', ligada: false, escopo: 'todas' })
  expect(rotas(m)).toContain('/sair')
})

test('ligar pré-carrega o Kokoro em segundo plano, com o tempo de espera', async ($, on) => {
  const m = motorFalso(on, { fora: true })
  const relogio = mock.clock(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(voz('off'))
  const ui = await $.ui.mount({ ...FAIXA, surface: 'desktop' })
  await ui.press({ key: 'icone' })
  await ui.select({ key: 'aqui', value: 'ligada' }) // liga: não espera o servidor subir
  await relogio.advance(1000)
  expect(lancamentos(m).length).toBe(1)
  expect(lancamentos(m)[0]?.at(-1)).toBe('1800')
  expect(rotas(m).filter(r => r === '/falar')).toEqual([]) // pré-carga não fala
  await ui.unmount()
})

test('sem o servidor no ar, falar sobe o Kokoro e fala; voz do sistema descarrega', async ($, on) => {
  const m = motorFalso(on, { fora: true })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = await $.tool.call({ tool: 'mcp__voz__falar', texto: 'Olá.', idioma: 'pt-BR' })
  expect(String(r.result)).toBe('Speaking.')
  expect(lancamentos(m).length).toBe(1)
  expect(rotas(m).at(-1)).toBe('/falar')

  m.pedidos.length = 0
  const painel = await $.ui.mount(PAINEL())
  await painel.select({ key: 'voz', value: 'sistema' })
  expect(rotas(m)).toContain('/sair')
  await painel.unmount()
})

test('a ferramenta ajustar respeita o escopo', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const r = await $.tool.call({ tool: 'mcp__voz__ajustar', ligada: false })
  expect(String(r.result)).toBe('Voz desligada nesta conversa.')
  expect(m.store.get('ligada')).toBe(undefined)

  const r2 = await $.tool.call({ tool: 'mcp__voz__ajustar', ligada: false, escopo: 'todas' })
  expect(String(r2.result)).toBe('Voz desligada em todas as conversas.')
  expect(m.store.get('ligada')).toBe(false)
})

test('o 🔊 abre e fecha a faixa; ⚙ sempre à vista; padrão: Esta conversa e Parar', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...FAIXA, surface })
    expect((await ui.find({ key: 'icone' }))?.props.label).toBe('\u{1F50A}')
    expect(await ui.find({ key: 'painel' })).not.toBe(undefined) // fechada: 🔊 e ⚙
    expect(await ui.find({ key: 'aqui' })).toBe(undefined)
    expect(await ui.find({ key: 'parar' })).toBe(undefined)

    await ui.press({ key: 'icone' }) // abre: não liga nem desliga
    expect((await ui.find({ key: 'icone' }))?.props.label).toBe('\u{1F50A}')
    expect((await ui.find({ key: 'aqui' }))?.props.value).toBe('padrao')
    expect(await ui.find({ key: 'painel' })).not.toBe(undefined)
    expect(m.pedidos.some(p => p.url.endsWith('/sair'))).toBe(false)

    const antes = m.pedidos.length
    await ui.press({ key: 'parar' })
    expect(m.pedidos.slice(antes).some(p => p.url.endsWith('/parar'))).toBe(true)

    await ui.press({ key: 'painel' })
    expect(m.paineis.at(-1)).toBe('voz')
    await ui.press({ key: 'icone' }) // fecha
    expect(await ui.find({ key: 'aqui' })).toBe(undefined)
    await ui.unmount()
  }
})

test('aberta, a faixa mostra todos os blocos escolhidos em vagas, 2 por linha (R1)', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const surface of ['terminal', 'desktop'] as const) {
    m.store.set('faixa', ['aqui', 'idioma', 'voz'])
    const ui = await $.ui.mount({ ...FAIXA, surface })
    expect(await ui.find({ key: 'voz' })).toBe(undefined) // fechada
    await ui.press({ key: 'icone' })
    expect((await ui.find({ key: 'aqui' }))?.props.value).toBe('padrao')
    expect(await ui.find({ key: 'idioma' })).not.toBe(undefined)
    expect((await ui.find({ key: 'voz' }))?.props.value).toBe('pf_dora') // linha 2 também
    expect(await ui.find({ key: 'parar' })).toBe(undefined) // fora da faixa
    expect(await ui.find({ type: 'Text', text: 'Esta conversa' })).not.toBe(undefined) // seletor com rótulo
    expect(await ui.find({ key: 'expandir' })).toBe(undefined) // sem ▾: o 🔊 abre e fecha
    await ui.press({ key: 'icone' })
    await ui.unmount()
  }
})

test('faixa vazia fica só com 🔊 e ⚙; disposição inválida volta ao padrão (R1.6, R1.7)', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  m.store.set('faixa', [])
  const vazia = await $.ui.mount({ ...FAIXA, surface: 'desktop' })
  await vazia.press({ key: 'icone' })
  expect(await vazia.find({ key: 'parar' })).toBe(undefined)
  expect(await vazia.find({ key: 'painel' })).not.toBe(undefined)
  await vazia.unmount()

  m.store.set('faixa', ['velocidade'])
  const lixo = await $.ui.mount({ ...FAIXA, surface: 'desktop' })
  expect(await lixo.find({ key: 'parar' })).not.toBe(undefined) // continua aberta nesta conversa
  expect(await lixo.find({ key: 'aqui' })).not.toBe(undefined)
  await lixo.unmount()
})

test('a faixa segue a escolha de todas as conversas', async ($, on) => {
  motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run(voz('off tudo'))
  const ui = await $.ui.mount({ ...FAIXA, surface: 'desktop' })
  expect((await ui.find({ key: 'icone' }))?.props.label).toBe('\u{1F507}')
  await ui.unmount()
})

test('trocar idioma muda a interface e as vozes oferecidas', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(PAINEL())

  expect(await ui.find({ type: 'Text', text: 'Esta conversa' })).not.toBe(undefined)
  await ui.select({ key: 'idioma', value: 'en-US' })
  expect(await ui.find({ type: 'Text', text: 'This conversation' })).not.toBe(undefined)
  expect(await ui.find({ type: 'Text', text: 'Esta conversa' })).toBe(undefined)
  expect((await ui.find({ key: 'voz' }))?.props.value).toBe('af_heart')

  // Trocar o idioma já toca a amostra nele.
  expect(JSON.parse(ultimaFala(m)?.body ?? '{}')).toEqual({
    texto: "Hi! I'm Heart. This is how I'll read Claude's replies to you.",
    voz: 'af_heart',
    lang: 'en-us',
    ocioso: 1800,
  })

  await ui.select({ key: 'voz', value: 'am_michael' })
  expect(m.store.get('voz:en-US')).toBe('am_michael')
  expect(JSON.parse(ultimaFala(m)?.body ?? '{}').voz).toBe('am_michael') // amostra da voz nova

  const antes = falas(m)
  await ui.press({ key: 'amostra' })
  expect(falas(m)).toBe(antes + 1)
  expect(JSON.parse(ultimaFala(m)?.body ?? '{}').texto).toMatch(/I'm Michael/)
  await ui.select({ key: 'voz', value: 'sistema' })
  expect(m.store.get('motor')).toBe('sistema')
  await ui.unmount()
})

test('o painel mostra o estado e os seletores; o widget só o estado; sem Kokoro avisa', async ($, on) => {
  motorFalso(on, { kokoro: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const painel = (placement: 'dock' | 'widget') => $.ui.mount(PAINEL(placement))

  const dock = await painel('dock')
  expect((await dock.find({ type: 'Text', text: /Falando nesta conversa/ }))?.text).toMatch(/Falando/)
  expect((await dock.find({ type: 'Text', text: /voz setup/ }))?.text).toMatch(/Kokoro/)
  expect((await dock.find({ key: 'voz' }))?.props.value).toBe('sistema')
  expect(await dock.find({ key: 'parar' })).not.toBe(undefined)
  await dock.unmount()

  const widget = await painel('widget')
  expect((await widget.find({ type: 'Text' }))?.text).toBe('\u{1F50A} Voz do sistema')
  expect(await widget.find({ key: 'aqui' })).toBe(undefined)
  await widget.unmount()
})

test('o painel tem as seções na ordem: Fala, Voz, Faixa, Kokoro (R2.1)', async ($, on) => {
  motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(PAINEL())
  for (const titulo of ['Fala', 'Voz', 'Faixa acima do chat', 'Kokoro na memória']) {
    expect(await ui.find({ type: 'Text', text: titulo })).not.toBe(undefined)
  }
  await ui.unmount()
})

test('arrastar no editor põe, tira e troca blocos da faixa (R3.1–R3.6)', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const surface of ['terminal', 'desktop'] as const) {
    m.store.set('faixa', ['parar']) // fora: Esta conversa, Todas, Idioma, Voz, Amostra
    const ui = await $.ui.mount(PAINEL('dock', surface))
    expect((await ui.find({ key: 'editor-faixa' }))?.props.module).toMatch(/editor-faixa\.tsx$/)
    const arrastar = async (de: [number, number], para: [number, number]) => {
      await ui.pointer({ type: 'down', x: de[0], y: de[1], button: 'left' })
      await ui.pointer({ type: 'move', x: para[0], y: para[1], button: 'left' })
      await ui.pointer({ type: 'up', x: para[0], y: para[1], button: 'left' })
    }
    // Painel de 36 colunas: vaga da esquerda x<18, da direita x≥18. Faixa: y 1–9; fora: y≥11.
    await arrastar([3, 12], [20, 2]) // "Esta conversa" (fora) → vaga vazia: fim da faixa
    expect(m.store.get('faixa')).toEqual(['parar', 'aqui'])
    await arrastar([3, 2], [20, 2]) // vaga ↔ vaga: troca
    expect(m.store.get('faixa')).toEqual(['aqui', 'parar'])
    await arrastar([20, 2], [3, 12]) // "Parar" → fora
    expect(m.store.get('faixa')).toEqual(['aqui'])
    await arrastar([3, 2], [4, 3]) // solto no mesmo lugar: nada muda
    expect(m.store.get('faixa')).toEqual(['aqui'])
    // fora agora: Todas, Idioma, Voz, Amostra, Parar → "Idioma" (x≥18, y 11–13) sobre a vaga de "Esta conversa"
    await arrastar([20, 12], [3, 2])
    expect(m.store.get('faixa')).toEqual(['idioma'])
    // Vagas livres: "Idioma" para a última vaga (linha 3, direita); a primeira fica livre.
    await arrastar([3, 2], [20, 8])
    expect(m.store.get('faixa')).toEqual([null, null, null, null, null, 'idioma'])
    // fora: Esta conversa, Todas, Voz, Amostra, Parar → "Esta conversa" na vaga 3 (linha 2, esquerda)
    await arrastar([3, 12], [3, 5])
    expect(m.store.get('faixa')).toEqual([null, null, 'aqui', null, null, 'idioma'])
    await ui.unmount()
  }
})

test('vaga livre guarda o lugar na faixa; linha toda livre não aparece', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  m.store.set('faixa', [null, 'parar', null, null, 'idioma'])
  const ui = await $.ui.mount({ ...FAIXA, surface: 'desktop' })
  await ui.press({ key: 'icone' })
  expect(await ui.find({ key: 'livre-0' })).not.toBe(undefined) // à esquerda do Parar
  expect(await ui.find({ key: 'parar' })).not.toBe(undefined)
  expect(await ui.find({ key: 'linha-1' })).toBe(undefined) // vagas 3 e 4 livres
  expect(await ui.find({ key: 'idioma' })).not.toBe(undefined)
  expect(await ui.find({ key: 'livre-5' })).not.toBe(undefined)
  await ui.unmount()
})

test('sem Client (celular), o editor é o plano B com ✓/○ e ↑ ↓ (R3.8)', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  m.store.set('faixa', ['parar'])
  const ui = await $.ui.mount(PAINEL('dock', 'mobile'))
  expect(await ui.find({ key: 'editor-faixa' })).toBe(undefined)
  await ui.press({ key: 'pb-marca-voz' })
  expect(m.store.get('faixa')).toEqual(['parar', 'voz'])
  await ui.press({ key: 'pb-sobe-voz' })
  expect(m.store.get('faixa')).toEqual(['voz', 'parar'])
  await ui.press({ key: 'pb-marca-parar' })
  expect(m.store.get('faixa')).toEqual(['voz'])
  await ui.unmount()
})

test('seção Kokoro: estado, Descarregar agora e Liberar memória após (R4.3, R4.6, R4.8, R2.2)', async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(PAINEL())
  expect(await ui.find({ type: 'Text', text: 'Carregado' })).not.toBe(undefined)
  expect((await ui.find({ key: 'ocioso' }))?.props.value).toBe('30m')

  await ui.press({ key: 'descarregar' })
  expect(rotas(m)).toContain('/sair')
  expect(await ui.find({ type: 'Text', text: 'Descarregado' })).not.toBe(undefined)

  await ui.select({ key: 'ocioso', value: '5m' })
  expect(m.store.get('ocioso')).toBe('5m')
  await ui.unmount()
  m.pedidos.length = 0
  await $.tool.call({ tool: 'mcp__voz__falar', texto: 'Oi.', idioma: 'pt-BR' }) // sobe de novo com 5 min
  expect(lancamentos(m).at(-1)?.at(-1)).toBe('300')
})

test('seção Kokoro sem o Kokoro instalado: não instalado, sem descarregar', async ($, on) => {
  motorFalso(on, { kokoro: false })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(PAINEL())
  expect(await ui.find({ type: 'Text', text: 'Não instalado' })).not.toBe(undefined)
  expect(await ui.find({ key: 'descarregar' })).toBe(undefined)
  await ui.unmount()
})

// A barra de mentira (roda à parte): avisa que está aqui e tem um botão que clica no 🔊.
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
      const pedir = async (motivo: 'clique' | 'config') => {
        const { value } = await $.state.get({ plugin: 'barra', key: 'clique' })
        await $.state.set({ plugin: 'barra', key: 'clique' }, { mod: 'voz', n: (value?.n ?? 0) + 1, abrir: true, motivo })
      }
      // O que a voz publicou para o painel da barra.
      const { value: icone } = await $.state.get({ plugin: 'voz', key: 'barraIcone' })
      return (
        <Box>
          <Button key="clicar-voz" label="🔊" onPress={() => pedir('clique')} />
          <Button key="config-voz" label="Settings" onPress={() => pedir('config')} />
          <Text>{`icone ${icone?.nome} ${icone?.config}`}</Text>
        </Box>
      )
    })
  },
}

test('com a barra: o 🔊 sai da faixa da voz, que só aparece aberta; o clique da barra abre e fecha', { plugins: [barraFalsa] }, async ($, on) => {
  motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const fechada = await $.ui.mount({ ...FAIXA, surface: 'desktop' })
  // Fechada: nada da voz na faixa (o que sobra é o botão da barra de mentira).
  expect((await fechada.findAll({ type: 'Button' })).map(b => b.props.key)).toEqual(['clicar-voz', 'config-voz'])
  await fechada.unmount()

  const barra = await $.ui.mount({ ...FAIXA, plugin: 'barra', surface: 'desktop' } as never)
  await barra.press({ key: 'clicar-voz' })
  await barra.unmount()
  const aberta = await $.ui.mount({ ...FAIXA, surface: 'desktop' })
  expect(await aberta.find({ key: 'icone' })).toBeUndefined() // o 🔊 está na barra
  expect(await aberta.find({ key: 'painel' })).toBeDefined()
  await aberta.unmount()
})

test('com a barra: o Settings do painel dela abre o painel da voz', { plugins: [barraFalsa] }, async ($, on) => {
  const m = motorFalso(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const barra = await $.ui.mount({ ...FAIXA, plugin: 'barra', surface: 'desktop' } as never)
  // A voz se apresenta à barra com nome e com configurações.
  expect(await barra.find({ type: 'Text', text: /^icone/ })).toMatchObject({ text: 'icone Voice true' })
  await barra.press({ key: 'config-voz' })
  expect(m.paineis).toEqual(['voz'])
  await barra.unmount()
})
