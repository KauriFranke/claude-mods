import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren, ResolveInput } from 'claude-code'

import type { BarraClique, BarraIcone, EscolhaAqui } from '../types'
import {
  type Bloco,
  type Lugar,
  type Vaga,
  alternar,
  blocosDaFaixa,
  compactar,
  foraDaFaixa,
  MAX_VAGAS,
  mover,
  POR_LINHA,
  soltar,
  validarFaixa,
} from './faixa'

const TOOL = 'mcp__voz__falar'
const TOOL_AJUSTAR = 'mcp__voz__ajustar'
const KOKORO = 'http://127.0.0.1:50721'
const PAINEL = 'voz'
const MAX_TEXTO = 600

// $.store (vale para todas as conversas)
const LIGADA = 'ligada'
const MOTOR = 'motor' // 'kokoro' | 'sistema'
// Quanto tempo o Kokoro fica na memória sem uso antes de fechar sozinho.
const OCIOSO = 'ocioso'
const OCIOSOS = { '5m': 300, '30m': 1800, '2h': 7200, nunca: 0 } as const
type Ocioso = keyof typeof OCIOSOS
const OCIOSO_PADRAO: Ocioso = '30m'
// Idioma em que a pessoa quer ouvir. Vazio até a primeira fala, que grava o idioma
// da conversa; depois disso só o seletor muda, e a fala segue a escolha.
const IDIOMA = 'idioma'
const vozKey = (idioma: Idioma) => `voz:${idioma}`

// $.state (só desta conversa)
const aqui = atom({ plugin: 'voz', key: 'aqui' } as const, null as EscolhaAqui, { shape: 'aqui-1' })
const avisouSetup = atom({ plugin: 'voz', key: 'avisouSetup' } as const, false)
// A faixa mostra todas as linhas (true) ou só a primeira.
const faixaAberta = atom({ plugin: 'voz', key: 'faixaAberta' } as const, false)

// A barra (mod opcional): com ela, o 🔊 vai para a linha de cima dela, que a voz
// alimenta publicando o ícone; o clique nele chega como barra.clique.
const icone = atom({ plugin: 'voz', key: 'barraIcone' } as const, null as BarraIcone | null)
const barraPresente = { plugin: 'barra', key: 'presente' } as const

// Os desenhos do 🔊/🔇 para a barra (só o app desktop desenha SVG): o alto-falante
// com as ondas, ou com um x, na cor do Claude; traço escuro no tema claro, claro no escuro.
const SVG_LIGADA =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  '<style>.t{stroke:#3D3929}@media (prefers-color-scheme: dark){.t{stroke:#E5E1D6}}.a{stroke:#D97757}.f{fill:#D97757}</style>' +
  '<path class="t" d="M3.5 9.5H7l5-4v13l-5-4H3.5z"/><path class="a" d="M15.5 9.3a3.8 3.8 0 0 1 0 5.4M18.2 6.8a7.5 7.5 0 0 1 0 10.4"/></svg>'
const SVG_MUDA =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  '<style>.t{stroke:#3D3929}@media (prefers-color-scheme: dark){.t{stroke:#E5E1D6}}.a{stroke:#D97757}.f{fill:#D97757}</style>' +
  '<path class="t" d="M3.5 9.5H7l5-4v13l-5-4H3.5z"/><path class="a" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>'

async function publicarIcone($: EngineInterface): Promise<void> {
  const ligada = (await read($, aqui)) ?? ((await $.store.get(LIGADA)) !== false)
  await update($, icone, v => ({ rotulo: ligada ? '\u{1F50A}' : '\u{1F507}', apagado: !ligada, pedido: v?.pedido ?? 0, nome: 'Voice', config: true, svg: ligada ? SVG_LIGADA : SVG_MUDA }))
}

// O 🔊 da própria faixa (sem a barra): abre e fecha.
async function alternarFaixa($: EngineInterface): Promise<void> {
  await update($, faixaAberta, v => !v)
}

// $.store: os blocos da faixa, na ordem (vale para todas as conversas).
const FAIXA = 'faixa'

// Idiomas do Kokoro. A chave é a tag BCP-47 que o modelo manda em `idioma`.
const IDIOMAS = {
  'pt-BR': { nome: 'Português (Brasil)', lang: 'pt-br', vozes: [['pf_dora', 'Dora'], ['pm_alex', 'Alex'], ['pm_santa', 'Santa']] },
  'en-US': { nome: 'English (US)', lang: 'en-us', vozes: [['af_heart', 'Heart'], ['af_bella', 'Bella'], ['am_michael', 'Michael'], ['am_fenrir', 'Fenrir']] },
  'en-GB': { nome: 'English (UK)', lang: 'en-gb', vozes: [['bf_emma', 'Emma'], ['bm_george', 'George']] },
  es: { nome: 'Español', lang: 'es', vozes: [['ef_dora', 'Dora'], ['em_alex', 'Alex']] },
  fr: { nome: 'Français', lang: 'fr-fr', vozes: [['ff_siwis', 'Siwis']] },
  it: { nome: 'Italiano', lang: 'it', vozes: [['if_sara', 'Sara'], ['im_nicola', 'Nicola']] },
  hi: { nome: 'हिन्दी', lang: 'hi', vozes: [['hf_alpha', 'Alpha'], ['hm_omega', 'Omega']] },
  ja: { nome: '日本語 (beta)', lang: 'ja', vozes: [['jf_alpha', 'Alpha'], ['jm_kumo', 'Kumo']] },
  zh: { nome: '中文 (beta)', lang: 'cmn', vozes: [['zf_xiaoxiao', 'Xiaoxiao'], ['zm_yunxi', 'Yunxi']] },
} as const satisfies Record<string, { nome: string; lang: string; vozes: readonly (readonly [string, string])[] }>
type Idioma = keyof typeof IDIOMAS
const IDIOMA_PADRAO: Idioma = 'en-US'

// Frase de amostra de cada idioma, com o nome da voz.
const AMOSTRAS: Record<Idioma, (nome: string) => string> = {
  'pt-BR': nome => `Olá! Eu sou a voz ${nome}. É assim que eu vou ler as respostas do Claude pra você.`,
  'en-US': nome => `Hi! I'm ${nome}. This is how I'll read Claude's replies to you.`,
  'en-GB': nome => `Hello! I'm ${nome}. This is how I'll read Claude's replies to you.`,
  es: nome => `¡Hola! Soy la voz ${nome}. Así voy a leerte las respuestas de Claude.`,
  fr: nome => `Bonjour ! Je suis la voix ${nome}. Voici comment je vais vous lire les réponses de Claude.`,
  it: nome => `Ciao! Sono la voce ${nome}. Ecco come ti leggerò le risposte di Claude.`,
  hi: nome => `नमस्ते! यह ${nome} की आवाज़ है।`,
  ja: nome => `こんにちは。${nome}の声です。`,
  zh: nome => `你好！这是${nome}的声音。`,
}

function idiomaValido(v: unknown): Idioma | undefined {
  if (typeof v !== 'string') return undefined
  if (v in IDIOMAS) return v as Idioma
  // "pt", "pt-pt", "en", "es-MX"...: cai na família do idioma
  const lingua = v.toLowerCase().split(/[-_]/)[0]
  if (lingua === 'pt') return 'pt-BR'
  if (lingua === 'en') return v.toLowerCase().endsWith('gb') ? 'en-GB' : 'en-US'
  return (Object.keys(IDIOMAS) as Idioma[]).find(k => k.toLowerCase() === lingua)
}

// Textos da interface: português para pt-BR, inglês para o resto.
const TEXTOS = {
  pt: {
    estaConversa: 'Esta conversa',
    seguirTodas: (ligada: boolean) => `Seguir todas (${ligada ? 'ligada' : 'desligada'})`,
    ligada: 'Ligada',
    desligada: 'Desligada',
    todas: 'Todas as conversas',
    idioma: 'Idioma',
    voz: 'Voz',
    vozSistema: 'Voz do sistema',
    parar: 'Parar a fala',
    painel: 'Painel',
    amostra: 'Ouvir amostra',
    falandoAqui: 'Falando nesta conversa',
    mudaAqui: 'Muda nesta conversa',
    semKokoro: 'Kokoro não instalado: rode /voz setup',
    ajustado: (ligar: boolean, todas: boolean) =>
      `Voz ${ligar ? 'ligada' : 'desligada'} ${todas ? 'em todas as conversas' : 'nesta conversa'}.`,
    painelAberto: 'Painel de voz aberto.',
    parado: 'Fala interrompida.',
    setup: 'Pedindo ao Claude para preparar o Kokoro (voz neural local)…',
    secaoFala: 'Fala',
    secaoVoz: 'Voz',
    secaoFaixa: 'Faixa acima do chat',
    dicaFaixa: 'Arraste os blocos entre as vagas e "Fora da faixa".',
    dicaPlanoB: 'Marque o que aparece na faixa e mude a ordem.',
    naFaixa: 'Na faixa (até 6, 2 por linha)',
    foraFaixa: 'Fora da faixa',
    vazio: '(solte aqui para tirar)',
    secaoKokoro: 'Kokoro na memória',
    kokoro: { ok: 'Carregado', carregando: 'Carregando…', fora: 'Descarregado', naoInstalado: 'Não instalado' },
    descarregar: 'Descarregar agora',
    liberarApos: 'Liberar memória após',
    ociosos: { '5m': '5 min', '30m': '30 min', '2h': '2 h', nunca: 'Nunca' },
  },
  en: {
    estaConversa: 'This conversation',
    seguirTodas: (ligada: boolean) => `Follow all (${ligada ? 'on' : 'off'})`,
    ligada: 'On',
    desligada: 'Off',
    todas: 'All conversations',
    idioma: 'Language',
    voz: 'Voice',
    vozSistema: 'System voice',
    parar: 'Stop speaking',
    painel: 'Panel',
    amostra: 'Play sample',
    falandoAqui: 'Speaking in this conversation',
    mudaAqui: 'Muted in this conversation',
    semKokoro: 'Kokoro not installed: run /voz setup',
    ajustado: (ligar: boolean, todas: boolean) =>
      `Voice ${ligar ? 'on' : 'off'} ${todas ? 'in all conversations' : 'in this conversation'}.`,
    painelAberto: 'Voice panel opened.',
    parado: 'Speech stopped.',
    setup: 'Asking Claude to set up Kokoro (local neural voice)…',
    secaoFala: 'Speech',
    secaoVoz: 'Voice',
    secaoFaixa: 'Band above the chat',
    dicaFaixa: 'Drag blocks between the slots and "Not in the band".',
    dicaPlanoB: 'Check what shows in the band and reorder it.',
    naFaixa: 'In the band (up to 6, 2 per row)',
    foraFaixa: 'Not in the band',
    vazio: '(drop here to remove)',
    secaoKokoro: 'Kokoro in memory',
    kokoro: { ok: 'Loaded', carregando: 'Loading…', fora: 'Unloaded', naoInstalado: 'Not installed' },
    descarregar: 'Unload now',
    liberarApos: 'Free memory after',
    ociosos: { '5m': '5 min', '30m': '30 min', '2h': '2 h', nunca: 'Never' },
  },
}
type Textos = (typeof TEXTOS)['pt']
const textosDe = (idioma: Idioma): Textos => (idioma === 'pt-BR' ? TEXTOS.pt : TEXTOS.en)

// Em que idioma escrever o texto falado: o escolhido, ou o da conversa enquanto não há escolha.
const emQueIdioma = (escolhido: Idioma | undefined) =>
  escolhido
    ? `in ${IDIOMAS[escolhido].nome}, the language the person chose to hear (even if the conversation is in another language). Pass "${escolhido}" as \`idioma\`.`
    : 'in the same language you are answering in. Pass that language as `idioma`.'

const instrucao = (escolhido: Idioma | undefined) => `# Voice (plugin "voz")

The person hears your replies aloud through the tool ${TOOL}. They may not read everything on screen, so what you send to this tool is what they actually take in first.

- In every turn that ends with an answer to the person, call ${TOOL} exactly once, right before your final message.
- \`texto\` is a version written to be heard, not a copy: one to three short sentences with the essentials (the result, the conclusion, or the question waiting for their answer), ${emQueIdioma(escolhido)}
- Write for speech: no markdown, lists, code, file paths, URLs or commands. Say numbers, dates and acronyms the way they are spoken. If details matter, just say they are on screen.
- Do not call it in intermediate steps, nor twice in one turn. If the tool says the voice is off, do not call it again until the person turns it on.
- If the person asks to stop speaking, mute, or unmute the voice, use ${TOOL_AJUSTAR}. The default scope is "conversa" (this conversation only); use "todas" only when they say it applies to all conversations or chats.
- If a tool result suggests /voz setup, mention it to the person once, in your own words.`

type Sistema = 'windows' | 'mac' | 'linux'
type Motor = 'kokoro' | 'sistema'
type Estado = {
  /** Vai falar nesta conversa? (escolha daqui, ou a global) */
  ligadaAqui: boolean
  /** Escolha feita nesta conversa; null = segue a global. */
  escolhaAqui: EscolhaAqui
  ligadaEmTodas: boolean
  motor: Motor
  idioma: Idioma
  /** Voz do Kokoro escolhida para o idioma atual. */
  voz: string
  kokoroInstalado: boolean
}

async function sistema($: EngineInterface): Promise<Sistema> {
  const { sysname } = await $.session.machine()
  if (sysname === 'Windows_NT') return 'windows'
  return sysname === 'Darwin' ? 'mac' : 'linux'
}

// Mesmas pastas que bin/voz_comum.py.
async function caminhos($: EngineInterface) {
  const so = await sistema($)
  const sep = so === 'windows' ? '\\' : '/'
  const home = (so === 'windows' ? await $.env.get('USERPROFILE') : await $.env.get('HOME')) ?? ''
  let dados: string
  if (so === 'windows') dados = `${(await $.env.get('LOCALAPPDATA')) ?? `${home}\\AppData\\Local`}\\claude-voz`
  else if (so === 'mac') dados = `${home}/Library/Application Support/claude-voz`
  else dados = `${(await $.env.get('XDG_DATA_HOME')) ?? `${home}/.local/share`}/claude-voz`
  const kokoro = `${dados}${sep}kokoro`
  return {
    so,
    sep,
    bin: `${$.plugin.root}${sep}bin`,
    python: so === 'windows' ? `${kokoro}\\venv\\Scripts\\python.exe` : `${kokoro}/venv/bin/python`,
    modelo: `${kokoro}${sep}kokoro-v1.0.onnx`,
  }
}

async function existe($: EngineInterface, caminho: string): Promise<boolean> {
  return $.fs.stat(caminho).then(
    () => true,
    () => false,
  )
}

function vozDoIdioma(idioma: Idioma, escolhida: unknown): string {
  const vozes = IDIOMAS[idioma].vozes as readonly (readonly [string, string])[]
  return vozes.some(([id]) => id === escolhida) ? (escolhida as string) : vozes[0]![0]
}

async function lerEstado($: EngineInterface): Promise<Estado> {
  const ligadaEmTodas = (await $.store.get(LIGADA)) !== false
  const escolhaAqui = await read($, aqui)
  const motor: Motor = (await $.store.get(MOTOR)) === 'sistema' ? 'sistema' : 'kokoro'
  const idioma = idiomaValido(await $.store.get(IDIOMA)) ?? IDIOMA_PADRAO
  const voz = vozDoIdioma(idioma, await $.store.get(vozKey(idioma)))
  const c = await caminhos($)
  const kokoroInstalado = (await existe($, c.python)) && (await existe($, c.modelo))
  return { ligadaAqui: escolhaAqui ?? ligadaEmTodas, escolhaAqui, ligadaEmTodas, motor, idioma, voz, kokoroInstalado }
}

// Liga/desliga nesta conversa ou em todas; devolve a frase de confirmação.
async function ajustar($: EngineInterface, ligar: boolean, todas: boolean): Promise<string> {
  if (todas) {
    await $.store.set(LIGADA, ligar)
    await update($, aqui, () => null)
  } else {
    await update($, aqui, () => ligar)
  }
  $.ui.invalidate('ui.render') // o $.store não redesenha sozinho
  await publicarIcone($)
  await aposMudarLigada($, ligar)
  return textosDe((await lerEstado($)).idioma).ajustado(ligar, todas)
}

// Desligou (mesmo só aqui): cala e tira o Kokoro da memória. Ligou: já carrega, sem esperar.
async function aposMudarLigada($: EngineInterface, ligada: boolean): Promise<void> {
  if (!ligada) {
    await calar($)
    await descarregarKokoro($)
  } else {
    preCarregar($)
  }
}

async function guardar($: EngineInterface, chave: string, valor: unknown): Promise<void> {
  await $.store.set(chave, valor)
  $.ui.invalidate('ui.render')
}

async function escolherAqui($: EngineInterface, valor: string): Promise<void> {
  if (valor === 'padrao') {
    await update($, aqui, () => null)
    await aposMudarLigada($, (await lerEstado($)).ligadaAqui)
  } else {
    await ajustar($, valor === 'ligada', false)
  }
}

async function escolherVoz($: EngineInterface, idioma: Idioma, valor: string): Promise<void> {
  if (valor === 'sistema') {
    await guardar($, MOTOR, 'sistema')
    await descarregarKokoro($) // ninguém mais precisa dele
  } else {
    await $.store.set(MOTOR, 'kokoro')
    await guardar($, vozKey(idioma), valor)
  }
  await tocarAmostra($) // trocou de voz: já mostra como ela soa
}

// Fala a frase de amostra no idioma e na voz escolhidos, mesmo com a voz desligada.
async function tocarAmostra($: EngineInterface): Promise<void> {
  const st = await lerEstado($)
  const nome = st.motor === 'sistema' || !st.kokoroInstalado ? textosDe(st.idioma).vozSistema : nomeDaVoz(st.idioma, st.voz)
  await falar($, AMOSTRAS[st.idioma](nome), st.idioma)
}

function nomeDaVoz(idioma: Idioma, voz: string): string {
  return (IDIOMAS[idioma].vozes as readonly (readonly [string, string])[]).find(([id]) => id === voz)?.[1] ?? voz
}

// ---------------------------------------------------------------- fala

// A fala da voz do sistema no macOS/Linux ($.audio.speak), para poder parar.
let falaDoSistema: AbortController | undefined

// Pedido ao servidor residente do Kokoro; false se ele não está no ar.
async function pedirKokoro(
  $: EngineInterface,
  rota: 'falar' | 'parar' | 'sair' | 'ocioso',
  corpo: Record<string, string | number> = {},
): Promise<boolean> {
  // Acentos viram \uXXXX: o JSON chega em ASCII puro, sem depender de charset.
  const json = JSON.stringify(corpo).replace(
    /[\u007f-\uffff]/g,
    c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )
  try {
    const r = await $.http.fetch(`${KOKORO}/${rota}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: json,
    })
    return r.ok
  } catch {
    return false
  }
}

type Ping = 'ok' | 'carregando' | 'saindo' | 'fora'

// O servidor responde ao ping desde que abre a porta, antes de carregar o modelo:
// nunca fica preso (o $.http.fetch não tem tempo limite).
async function pingKokoro($: EngineInterface): Promise<Ping> {
  try {
    const r = await $.http.fetch(`${KOKORO}/ping`)
    const t = r.text.trim()
    return r.ok && (t === 'ok' || t === 'carregando' || t === 'saindo') ? t : 'fora'
  } catch {
    return 'fora'
  }
}

async function lerOcioso($: EngineInterface): Promise<Ocioso> {
  const v = await $.store.get(OCIOSO)
  return typeof v === 'string' && v in OCIOSOS ? (v as Ocioso) : OCIOSO_PADRAO
}

const segundosOciosos = async ($: EngineInterface) => OCIOSOS[await lerOcioso($)]

// Um carregamento por vez: quem chega durante um, espera o mesmo.
let carregando: Promise<boolean> | undefined

/** Põe o servidor no ar (não espera o modelo: ele atende "carregando" e segura as falas). */
function carregarKokoro($: EngineInterface): Promise<boolean> {
  carregando ??= (async () => {
    const c = await caminhos($)
    const ocioso = String(await segundosOciosos($))
    let lancou = 0
    let desde = 0
    // ~12 s no máximo. "saindo": o anterior ainda está fechando, espera a porta.
    for (let i = 0; i < 40; i++) {
      const p = await pingKokoro($)
      if (p === 'ok' || p === 'carregando') return true
      // Fora: lança. Se seguir fora 1,5 s depois, o novo perdeu a porta para o que saía: lança de novo.
      if (p === 'fora' && lancou < 3 && (lancou === 0 || i - desde >= 5)) {
        const r = await $.process
          .run([c.python, '-I', `${c.bin}${c.sep}iniciar_servidor.py`, ocioso], { timeoutMs: 15000 })
          .catch(() => undefined)
        if (r?.exitCode !== 0) return false
        lancou++
        desde = i
        continue // confere já: um servidor que sobe rápido não espera a pausa
      }
      await $.clock.sleep(300)
    }
    return false
  })().finally(() => {
    carregando = undefined
  })
  return carregando
}

/** Fecha o servidor: o modelo sai da memória. Nada no disco muda. */
async function descarregarKokoro($: EngineInterface): Promise<void> {
  await pedirKokoro($, 'sair')
}

// Carrega em segundo plano, sem atrasar quem chamou; só se o Kokoro vai ser usado.
function preCarregar($: EngineInterface): void {
  void (async () => {
    const st = await lerEstado($)
    if (st.motor === 'kokoro' && st.kokoroInstalado && (await carregarKokoro($))) $.ui.invalidate('ui.render')
  })().catch(() => undefined)
}

// Kokoro: manda ao servidor; fora do ar, sobe ele e tenta de novo (ele segura a fala até o modelo carregar).
async function falarKokoro($: EngineInterface, texto: string, idioma: Idioma, voz: string): Promise<boolean> {
  const corpo = { texto, voz, lang: IDIOMAS[idioma].lang, ocioso: await segundosOciosos($) }
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    if (await pedirKokoro($, 'falar', corpo)) return true
    if (!(await carregarKokoro($))) return false
  }
  return pedirKokoro($, 'falar', corpo)
}

async function escolherOcioso($: EngineInterface, valor: string): Promise<void> {
  const ocioso = valor in OCIOSOS ? (valor as Ocioso) : OCIOSO_PADRAO
  await guardar($, OCIOSO, ocioso)
  await pedirKokoro($, 'ocioso', { segundos: OCIOSOS[ocioso] }) // fora do ar: vale no próximo
}

// Script de PowerShell desanexado: volta na hora e a fala segue sozinha.
async function rodarSapi($: EngineInterface, args: string[]): Promise<void> {
  const c = await caminhos($)
  const lista = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${c.bin}\\sapi.ps1`, ...args]
    .map(a => `'"${a.replace(/'/g, "''")}"'`)
    .join(',')
  const ran = await $.process.run(
    [
      'powershell.exe',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Start-Process -WindowStyle Hidden -FilePath powershell.exe -ArgumentList ${lista}`,
    ],
    { timeoutMs: 15000 },
  )
  if (ran.exitCode !== 0) throw new Error(ran.stderr.trim() || `powershell: ${ran.exitCode}`)
}

// Vozes de efeito do macOS e as antigas, robóticas: nunca para ler uma resposta.
// "say -v ?" lista várias delas primeiro (a primeira en_US é o Albert).
const VOZES_DE_EFEITO = new Set([
  'Albert', 'Bad News', 'Bahh', 'Bells', 'Boing', 'Bubbles', 'Cellos', 'Good News', 'Jester', 'Organ',
  'Superstar', 'Trinoids', 'Whisper', 'Wobble', 'Zarvox', 'Fred', 'Junior', 'Kathy', 'Ralph',
])
// Região de cada idioma sem região, a mesma do Kokoro (fr → fr_FR, não fr_CA).
const LOCALE_MAC: Partial<Record<Idioma, string>> = { es: 'es_ES', fr: 'fr_FR', it: 'it_IT', hi: 'hi_IN', ja: 'ja_JP', zh: 'zh_CN' }

/** A voz do macOS para o idioma, lida da saída de "say -v ?" ("Luciana  pt_BR  # ..."). */
export function escolherVozMac(saidaSay: string, idioma: Idioma): string | undefined {
  const vozes = saidaSay
    .split('\n')
    .map(l => /^(.+?)\s+([a-z]{2,3}_[A-Za-z0-9]+)\s+#/.exec(l))
    .flatMap(m => (m ? [{ nome: m[1]!.trim(), locale: m[2]!.toLowerCase() }] : []))
    .filter(v => !VOZES_DE_EFEITO.has(v.nome.replace(/\s*\(.*$/, '')))
  const alvo = (LOCALE_MAC[idioma] ?? idioma.replace('-', '_')).toLowerCase()
  const lingua = alvo.split('_')[0]!
  return (vozes.find(v => v.locale === alvo) ?? vozes.find(v => v.locale.startsWith(`${lingua}_`)))?.nome
}

let saidaSay: string | undefined
async function vozMac($: EngineInterface, idioma: Idioma): Promise<string | undefined> {
  saidaSay ??= (await $.process.run(['say', '-v', '?']).catch(() => undefined))?.stdout ?? ''
  return escolherVozMac(saidaSay, idioma)
}

async function falarSistema($: EngineInterface, texto: string, idioma: Idioma): Promise<void> {
  const c = await caminhos($)
  if (c.so === 'windows') {
    const temp = (await $.env.get('TEMP')) ?? (await $.session.cwd())
    const arquivo = `${temp}\\claude-voz-${Date.now()}.txt`
    await $.fs.write(arquivo, texto)
    await rodarSapi($, ['-TextFile', arquivo, '-Culture', idioma])
    return
  }
  if (c.so === 'linux') {
    const r = await $.process.run(['spd-say', '-l', idioma.split('-')[0]!, texto]).catch(() => undefined)
    if (r?.exitCode === 0) return
  }
  falaDoSistema?.abort()
  const controle = new AbortController()
  falaDoSistema = controle
  const voice = c.so === 'mac' ? await vozMac($, idioma) : undefined
  // Não espera a fala acabar: a ferramenta volta na hora.
  void $.audio.speak(texto, { signal: controle.signal, ...(voice ? { voice } : {}) }).catch(() => undefined)
}

async function calar($: EngineInterface): Promise<void> {
  await pedirKokoro($, 'parar')
  falaDoSistema?.abort()
  falaDoSistema = undefined
  const { so } = await caminhos($)
  try {
    if (so === 'windows') await rodarSapi($, ['-Parar'])
    if (so === 'linux') await $.process.run(['spd-say', '-C'])
  } catch {
    // sem voz do sistema à mão: nada a parar
  }
}

/** Fala e diz por qual motor saiu. */
async function falar($: EngineInterface, texto: string, idioma: Idioma): Promise<Motor> {
  const st = await lerEstado($)
  const voz = vozDoIdioma(idioma, await $.store.get(vozKey(idioma)))
  if (st.motor === 'kokoro' && st.kokoroInstalado && (await falarKokoro($, texto, idioma, voz))) return 'kokoro'
  await falarSistema($, texto, idioma)
  return 'sistema'
}

// ---------------------------------------------------------------- /voz setup

// O Python 3.10+ mais novo desta máquina (macOS/Linux). O `python3` do macOS
// costuma ser 3.9, então os versionados vêm antes; o app pode não ter o
// Homebrew no PATH, então também procura nas pastas dele.
async function pythonDoSetup($: EngineInterface): Promise<string | undefined> {
  const nomes = ['python3.14', 'python3.13', 'python3.12', 'python3.11', 'python3.10', 'python3']
  for (const nome of nomes) {
    for (const pasta of ['', '/opt/homebrew/bin/', '/usr/local/bin/']) {
      const r = await $.process.run([`${pasta}${nome}`, '--version'], { timeoutMs: 5000 }).catch(() => undefined)
      const versao = /Python 3\.(\d+)/.exec(`${r?.stdout ?? ''} ${r?.stderr ?? ''}`)
      if (r?.exitCode === 0 && versao && Number(versao[1]) >= 10) return `${pasta}${nome}`
    }
  }
  return undefined
}

async function pedirSetup($: EngineInterface): Promise<void> {
  const c = await caminhos($)
  const script = `${c.bin}${c.sep}setup_voz.py`
  const achado = c.so === 'windows' ? undefined : await pythonDoSetup($)
  const comoRodar =
    c.so === 'windows'
      ? ['Run this script with `py -3` (or `python` if the py launcher is missing), using the Bash tool, in the background if it can take minutes:']
      : achado
        ? [`Run this script with \`${achado}\` (Python 3.10+ found on this machine), using the Bash tool, in the background if it can take minutes:`]
        : [
            'No Python 3.10 or newer was found on this machine, and the script needs it: do not run it with an older Python.',
            `Tell the person to install it (${c.so === 'mac' ? 'macOS: `brew install python`' : 'with their package manager'}) and then run /voz setup again. The script is:`,
          ]
  await $.prompt.submit({
    text: [
      'Set up the voice for the "voz" plugin (Kokoro, a local neural text-to-speech model).',
      ...comoRodar,
      `"${script}"`,
      'It creates a private Python environment in the plugin data folder, installs kokoro-onnx, sounddevice and soundfile from PyPI,',
      'and downloads the Kokoro model (about 340 MB) from the kokoro-onnx GitHub releases, checking SHA-256.',
      'Tell the person what it is about to download before running it.',
      'When it finishes, report the result briefly.',
    ].join('\n'),
  })
}

// ---------------------------------------------------------------- interface

// Os controles, sem rótulo: a faixa e o painel põem os rótulos no lugar deles.
function controles($: EngineInterface, e: ResolveInput, st: Estado) {
  const { Button, Select } = $.ui.resolve(e)
  const t = textosDe(st.idioma)
  const vozes = IDIOMAS[st.idioma].vozes as readonly (readonly [string, string])[]
  return {
    aqui: (
    <Select
      key="aqui"
      value={st.escolhaAqui === null ? 'padrao' : st.escolhaAqui ? 'ligada' : 'desligada'}
      options={[
        { value: 'padrao', label: t.seguirTodas(st.ligadaEmTodas) },
        { value: 'ligada', label: t.ligada },
        { value: 'desligada', label: t.desligada },
      ]}
      onSelect={v => escolherAqui($, v)}
    />
    ),
    todas: (
    <Select
      key="todas"
      value={st.ligadaEmTodas ? 'ligada' : 'desligada'}
      options={[
        { value: 'ligada', label: t.ligada },
        { value: 'desligada', label: t.desligada },
      ]}
      onSelect={v => ajustar($, v === 'ligada', true)}
    />
    ),
    idioma: (
    <Select
      key="idioma"
      value={st.idioma}
      options={(Object.keys(IDIOMAS) as Idioma[]).map(k => ({ value: k, label: IDIOMAS[k].nome }))}
      onSelect={async v => {
        await guardar($, IDIOMA, idiomaValido(v) ?? IDIOMA_PADRAO)
        await tocarAmostra($)
      }}
    />
    ),
    voz: (
    <Select
      key="voz"
      value={st.motor === 'sistema' || !st.kokoroInstalado ? 'sistema' : st.voz}
      options={[
        ...(st.kokoroInstalado ? vozes.map(([id, nome]) => ({ value: id, label: `${nome} (Kokoro)` })) : []),
        { value: 'sistema', label: t.vozSistema },
      ]}
      onSelect={v => escolherVoz($, st.idioma, v)}
    />
    ),
    amostra: <Button key="amostra" label={t.amostra} onPress={() => tocarAmostra($)} />,
    parar: <Button key="parar" label={t.parar} onPress={() => calar($)} />,
  }
}

// Rótulo de cada bloco (os seletores mostram rótulo; os botões já dizem o que fazem).
function nomeDoBloco(t: Textos, b: Bloco): string {
  return { aqui: t.estaConversa, todas: t.todas, idioma: t.idioma, voz: t.voz, amostra: t.amostra, parar: t.parar }[b]
}
const ehSeletor = (b: Bloco) => b !== 'amostra' && b !== 'parar'

// As 6 vagas da faixa; null = vaga livre.
async function lerFaixa($: EngineInterface): Promise<Vaga[]> {
  return validarFaixa(await $.store.get(FAIXA))
}

async function gravarFaixa($: EngineInterface, faixa: Vaga[]): Promise<void> {
  await guardar($, FAIXA, compactar(faixa))
}

// O Client do editor falhou nesta superfície (ui.fault): o editor passa a ser o plano B.
let clientFalhou = false

const ehLugar = (v: unknown): v is Lugar =>
  !!v &&
  typeof v === 'object' &&
  ((v as Lugar).area === 'faixa' || (v as Lugar).area === 'fora') &&
  Number.isInteger((v as Lugar).i)

// O editor da faixa: arraste (Client) onde há Client; senão, ✓/○ e ↑ ↓.
async function editorDaFaixa($: EngineInterface, e: ResolveInput, t: Textos, largura: number) {
  const { Box, Button, Text } = $.ui.resolve(e)
  const faixa = await lerFaixa($)
  const naFaixa = blocosDaFaixa(faixa)
  const fora = foraDaFaixa(faixa)
  if ((e.surface === 'desktop' || e.surface === 'terminal') && !clientFalhou) {
    const { Client } = $.ui.resolve(e as ResolveInput & { surface: 'desktop' })
    const nomes = Object.fromEntries([...naFaixa, ...fora].map(b => [b, nomeDoBloco(t, b)]))
    return (
      <Box flexDirection="column" rowGap={1}>
        <Text dimColor>{t.dicaFaixa}</Text>
        <Client
          key="editor-faixa"
          module="./editor-faixa.tsx"
          props={{ faixa, fora, nomes, largura, titulos: { faixa: t.naFaixa, fora: t.foraFaixa, vazio: t.vazio } }}
          width="100%"
          height={11 + 3 * Math.max(1, Math.ceil(fora.length / 2))}
        />
      </Box>
    )
  }
  const linha = (b: Bloco, na: boolean) => (
    <Box key={`pb-${b}`} flexDirection="row" columnGap={1} alignItems="center">
      <Button
        key={`pb-marca-${b}`}
        plain
        label={`${na ? '\u2713' : '\u25CB'} ${nomeDoBloco(t, b)}`}
        dimColor={!na}
        onPress={() => gravarFaixaDe($, f => alternar(f, b))}
      />
      {na && <Button key={`pb-sobe-${b}`} plain label="\u2191" onPress={() => gravarFaixaDe($, f => mover(f, b, -1))} />}
      {na && <Button key={`pb-desce-${b}`} plain label="\u2193" onPress={() => gravarFaixaDe($, f => mover(f, b, 1))} />}
    </Box>
  )
  return (
    <Box flexDirection="column">
      <Text dimColor>{t.dicaPlanoB}</Text>
      {naFaixa.map(b => linha(b, true))}
      {naFaixa.length < MAX_VAGAS && fora.map(b => linha(b, false))}
    </Box>
  )
}

async function gravarFaixaDe($: EngineInterface, mudar: (f: Vaga[]) => Vaga[]): Promise<void> {
  await gravarFaixa($, mudar(await lerFaixa($)))
}

// A seção do Kokoro: estado na memória, descarregar e quanto tempo ele fica sem uso.
async function secaoKokoro($: EngineInterface, e: ResolveInput, st: Estado, t: Textos) {
  const { Box, Button, Select, Text } = $.ui.resolve(e)
  const ping = st.kokoroInstalado ? await pingKokoro($) : 'fora'
  const estado = !st.kokoroInstalado ? t.kokoro.naoInstalado : ping === 'ok' ? t.kokoro.ok : ping === 'carregando' ? t.kokoro.carregando : t.kokoro.fora
  const ocioso = await lerOcioso($)
  return (
    <Box flexDirection="column" rowGap={1}>
      <Text>{estado}</Text>
      {st.kokoroInstalado && (ping === 'ok' || ping === 'carregando') && (
        <Button
          key="descarregar"
          label={t.descarregar}
          onPress={async () => {
            await calar($)
            await descarregarKokoro($)
            $.ui.invalidate('ui.render')
          }}
        />
      )}
      <Box flexDirection="column">
        <Text dimColor>{t.liberarApos}</Text>
        <Select
          key="ocioso"
          value={ocioso}
          options={(Object.keys(OCIOSOS) as Ocioso[]).map(k => ({ value: k, label: t.ociosos[k] }))}
          onSelect={v => escolherOcioso($, v)}
        />
      </Box>
    </Box>
  )
}

// Abre o painel lateral (o mesmo do /voz painel).
async function abrirPainel($: EngineInterface): Promise<void> {
  await $.ui.open({ id: PAINEL, title: 'Voz', columns: 36 })
}

// ---------------------------------------------------------------- registro

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'falar',
      description:
        'Speaks a text aloud to the person. Use once per reply, right before your final message, with a short version written to be heard (no markdown, code or paths), in the language the person chose to hear (see the voice instructions).',
      inputSchema: {
        type: 'object',
        properties: {
          texto: { type: 'string', description: 'What to say: one to three short sentences.' },
          idioma: {
            type: 'string',
            enum: Object.keys(IDIOMAS),
            description: 'Language of the text (BCP-47). Picks a matching voice.',
          },
        },
        required: ['texto', 'idioma'],
      },
      isDeferred: false,
    })
    await $.tool.register({
      name: 'ajustar',
      description:
        'Turns the voice on or off when the person asks. scope "conversa" (default) applies to this conversation only; "todas" applies to all conversations.',
      inputSchema: {
        type: 'object',
        properties: {
          ligada: { type: 'boolean', description: 'true turns it on, false turns it off.' },
          escopo: { type: 'string', enum: ['conversa', 'todas'], description: 'Default: conversa.' },
        },
        required: ['ligada'],
      },
      isDeferred: false,
    })
    await $.command.register({
      name: 'voz',
      description: 'Voice: on/off (this conversation), "on all"/"off all", panel, stop, setup',
      argumentHint: '[on|off] [all] | painel | parar | setup',
      immediate: true,
    })
    await publicarIcone($)
    return next(e)
  })

  // A barra manda abrir ou fechar a faixa da voz (clique no 🔊 dela, ou outro mod
  // abrindo no lugar), ou pede as configurações (o painel da voz).
  on('state.set', { plugin: 'barra', key: 'clique' }, async ($, e, next) => {
    const r = await next(e)
    const pedido = e.value as BarraClique | null
    if (pedido?.mod === 'voz') {
      if (pedido.motivo === 'config') await abrirPainel($)
      else await update($, faixaAberta, () => pedido.abrir)
    }
    return r
  })

  // A barra entrou depois da voz (instalada ou recarregada no meio da conversa): o
  // ícone vai de novo, para ela ver.
  on('state.set', { plugin: 'barra', key: 'presente' }, async ($, e, next) => {
    const r = await next(e)
    if (e.value === true) await publicarIcone($)
    return r
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    const escolhido = idiomaValido(await $.store.get(IDIOMA))
    return {
      sections: [...composed.sections, { id: 'voz:instrucao', text: instrucao(escolhido), scope: 'session' }],
    }
  })

  on('tool.run', { tool: TOOL }, async ($, e) => {
    if (!(await lerEstado($)).ligadaAqui) {
      return { result: 'The voice is off in this conversation. Do not call this tool again until the person turns it on.' }
    }
    const { texto: bruto, idioma: pedido } = e as { texto?: unknown; idioma?: unknown }
    if (typeof bruto !== 'string' || !bruto.trim()) return { deny: 'texto must be a non-empty string' }
    if (bruto.length > MAX_TEXTO) {
      return { deny: `texto is too long to speak: send one to three short sentences (under ${MAX_TEXTO} characters)` }
    }
    const escolhido = idiomaValido(await $.store.get(IDIOMA))
    const doTexto = idiomaValido(pedido)
    // A escolha da pessoa manda: texto em outro idioma volta para ser reescrito.
    if (escolhido && doTexto && doTexto !== escolhido) {
      return {
        deny: `The person chose to hear ${IDIOMAS[escolhido].nome}. Rewrite texto in ${IDIOMAS[escolhido].nome}, pass idioma "${escolhido}", and call again. Keep speaking in it until they change it.`,
      }
    }
    const idioma = escolhido ?? doTexto ?? IDIOMA_PADRAO
    if (!escolhido) await guardar($, IDIOMA, idioma)
    try {
      const motor = await falar($, bruto.trim(), idioma)
      if (motor === 'sistema' && !(await lerEstado($)).kokoroInstalado && !(await read($, avisouSetup))) {
        await update($, avisouSetup, () => true)
        return {
          result:
            'Speaking with the system voice. A much better local voice (Kokoro) is not installed yet: suggest the person run /voz setup (once per conversation).',
        }
      }
      return { result: 'Speaking.' }
    } catch (err) {
      return { deny: `could not speak: ${err instanceof Error ? err.message : String(err)}` }
    }
  }).catch(() => ({ deny: 'the voz plugin failed to speak' }))

  on('tool.run', { tool: TOOL_AJUSTAR }, async ($, e) => {
    const { ligada, escopo } = e as { ligada?: unknown; escopo?: unknown }
    if (typeof ligada !== 'boolean') return { deny: 'ligada must be true or false' }
    return { result: await ajustar($, ligada, escopo === 'todas') }
  }).catch(() => ({ deny: 'the voz plugin failed to adjust' }))

  on('command.run', { command: 'voz' }, async ($, e) => {
    const [acao = '', alcance = ''] = e.args.trim().toLowerCase().split(/\s+/)
    const t = textosDe((await lerEstado($)).idioma)
    if (acao === 'painel' || acao === 'panel') {
      await abrirPainel($)
      return { text: t.painelAberto }
    }
    if (acao === 'parar' || acao === 'stop') {
      await calar($)
      return { text: t.parado }
    }
    if (acao === 'setup') {
      // Um comando não pode abrir turno do modelo enquanto roda: o pedido sai logo depois.
      $.clock.after(50, () => void pedirSetup($).catch(() => undefined))
      return { text: t.setup }
    }
    const todas = ['tudo', 'todas', 'todos', 'all', 'global'].includes(alcance)
    const ligar = ['on', 'ligar'].includes(acao)
      ? true
      : ['off', 'desligar'].includes(acao)
        ? false
        : !(await lerEstado($)).ligadaAqui
    return { text: await ajustar($, ligar, todas) }
  })

  // Faixa acima da caixa de mensagem: 🔊 e ⚙ fixos. O 🔊 (que mostra se a voz está
  // ligada aqui) abre e fecha a faixa; aberta, mostra ao lado os blocos que a pessoa
  // escolheu no painel, 2 por linha.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const st = await lerEstado($)
    const t = textosDe(st.idioma)
    const faixa = await lerFaixa($)
    const aberta = await read($, faixaAberta)
    // Com a barra, o 🔊 está na linha de cima dela: aqui só o que está aberto.
    const comBarra = (await $.state.get(barraPresente)).value === true
    if (comBarra && !aberta) return next(e)
    const c = controles($, e, st)
    // Linhas de 2 vagas; uma linha toda livre não aparece, uma vaga livre guarda o lugar.
    const linhas: { n: number; vagas: Vaga[] }[] = []
    for (let i = 0; aberta && i < faixa.length; i += POR_LINHA) {
      const vagas = faixa.slice(i, i + POR_LINHA)
      if (vagas.some(b => b)) linhas.push({ n: i / POR_LINHA, vagas })
    }
    // Cada vaga tem metade da largura: nada depende do tamanho do texto (que muda com o idioma).
    // Rótulo e seletor são filhos diretos da linha da vaga: um fragmento (<>) no meio vira,
    // no app desktop, um bloco em coluna, e o seletor cai para baixo do rótulo.
    const vaga = (b: Vaga, i: number) =>
      b && ehSeletor(b) ? (
        <Box key={`vaga-${b}`} width="50%" flexDirection="row" alignItems="center" columnGap={1}>
          <Box width="42%" flexShrink={0}>
            <Text dimColor>{nomeDoBloco(t, b)}</Text>
          </Box>
          <Box flexGrow={1}>{c[b]}</Box>
        </Box>
      ) : (
        <Box key={b ? `vaga-${b}` : `livre-${i}`} width="50%" flexDirection="row" alignItems="center">
          {b ? c[b] : null}
        </Box>
      )
    return (
      <Box flexDirection="row" alignItems="flex-start" columnGap={2}>
        {!comBarra && (
          <Box flexShrink={0}>
            <Button
              key="icone"
              plain
              label={st.ligadaAqui ? '\u{1F50A}' : '\u{1F507}'}
              dimColor={!st.ligadaAqui}
              onPress={() => alternarFaixa($)}
            />
          </Box>
        )}
        <Box flexDirection="column" flexGrow={1} rowGap={1}>
          {linhas.map(({ n, vagas }) => (
            <Box key={`linha-${n}`} flexDirection="row" alignItems="center" width="100%">
              {vagas.map((b, j) => vaga(b, n * POR_LINHA + j))}
            </Box>
          ))}
        </Box>
        <Box flexShrink={0}>
          <Button key="painel" label={`\u2699 ${t.painel}`} onPress={() => abrirPainel($)} />
        </Box>
      </Box>
    )
  })

  // Painel lateral (⚙ na faixa, ou /voz painel): o lugar das configurações, em seções.
  on('ui.render', { component: 'Pane', requestId: PAINEL }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const st = await lerEstado($)
    const t = textosDe(st.idioma)
    const nomeVoz = st.motor === 'sistema' || !st.kokoroInstalado ? t.vozSistema : nomeDaVoz(st.idioma, st.voz)
    if (e.props.placement === 'widget') {
      return <Text>{`${st.ligadaAqui ? '\u{1F50A}' : '\u{1F507}'} ${nomeVoz}`}</Text>
    }
    const c = controles($, e, st)
    // Painel estreito: rótulo em cima, seletor embaixo.
    const campo = (rotulo: string, controle: RenderChildren) => (
      <Box flexDirection="column">
        <Text dimColor>{rotulo}</Text>
        {controle}
      </Box>
    )
    const secao = (titulo: string, ...filhos: RenderChildren[]) => (
      <Box flexDirection="column" rowGap={1}>
        <Text bold>{titulo}</Text>
        {filhos}
      </Box>
    )
    return (
      <Box flexDirection="column" rowGap={2}>
        <Box flexDirection="column">
          <Text bold>{st.ligadaAqui ? `\u{1F50A} ${t.falandoAqui}` : `\u{1F507} ${t.mudaAqui}`}</Text>
          {!st.kokoroInstalado && <Text dimColor>{t.semKokoro}</Text>}
        </Box>
        {secao(t.secaoFala, campo(t.estaConversa, c.aqui), campo(t.todas, c.todas))}
        {secao(
          t.secaoVoz,
          campo(t.idioma, c.idioma),
          campo(t.voz, c.voz),
          <Box key="botoes-voz" flexDirection="row" columnGap={1}>
            {c.amostra}
            {c.parar}
          </Box>,
        )}
        {secao(t.secaoFaixa, await editorDaFaixa($, e, t, e.props.bodyColumns))}
        {secao(t.secaoKokoro, await secaoKokoro($, e, st, t))}
      </Box>
    )
  })

  // O editor da faixa (Client) mandou um gesto: aplica a regra e grava.
  on('ui.message', async ($, e, next) => {
    const gesto = (e.data as { gesto?: { de?: unknown; para?: unknown } } | null)?.gesto
    if (gesto && ehLugar(gesto.de) && ehLugar(gesto.para)) {
      const faixa = await lerFaixa($)
      const nova = soltar(faixa, gesto.de, gesto.para)
      if (JSON.stringify(nova) !== JSON.stringify(faixa)) await gravarFaixa($, nova)
    }
    return next(e)
  })

  // O Client falhou nesta superfície: o editor cai no plano B (botões).
  on('ui.fault', ($, e, next) => {
    clientFalhou = true
    $.ui.invalidate('ui.render')
    return next(e)
  })
}
