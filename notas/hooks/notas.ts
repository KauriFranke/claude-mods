// As notas guardadas: funções puras, a única fonte das regras.

export type Nota = {
  id: string
  /** O trecho, como a pessoa o selecionou. */
  texto: string
  /** Quando foi guardada (ms desde 1970). */
  quando: number
  /** A mensagem de onde saiu (o requestId da linha), quando se sabe. */
  origem?: string
}

export const MAX_NOTAS = 200
/** Quanto do trecho o painel mostra; o resto fica para Copy e Quote. */
export const MAX_MOSTRADO = 280

const ehNota = (v: unknown): v is Nota => {
  if (typeof v !== 'object' || v === null) return false
  const n = v as Record<string, unknown>
  return (
    typeof n.id === 'string' &&
    typeof n.texto === 'string' &&
    n.texto.trim() !== '' &&
    typeof n.quando === 'number' &&
    (n.origem === undefined || typeof n.origem === 'string')
  )
}

/** O que está gravado, limpo: só notas bem formadas, sem id repetido, no máximo MAX_NOTAS. */
export function validarNotas(v: unknown): Nota[] {
  if (!Array.isArray(v)) return []
  const vistos = new Set<string>()
  return v
    .filter(ehNota)
    .filter(n => !vistos.has(n.id) && !!vistos.add(n.id))
    .slice(-MAX_NOTAS)
}

/**
 * Acrescenta no fim (a mais nova por último). O mesmo trecho guardado duas vezes
 * seguidas não vira duas notas. Passou de MAX_NOTAS, sai a mais velha.
 */
export function adicionar(notas: readonly Nota[], nota: Nota): Nota[] {
  const texto = nota.texto.trim()
  if (texto === '') return [...notas]
  if (notas.at(-1)?.texto === texto) return [...notas]
  return [...notas, { ...nota, texto }].slice(-MAX_NOTAS)
}

export const remover = (notas: readonly Nota[], id: string): Nota[] => notas.filter(n => n.id !== id)

/**
 * A mensagem enviada com os trechos citados na frente, como o Citar do app
 * desktop manda a dele: o primeiro bloco abre com `<!-- reply N -->` (N = total
 * de citações) e os seguintes com `<!-- reply -->`; cada um traz o trecho com "> "
 * em cada linha, uma linha em branco e a resposta a ele. Depois, o que a pessoa
 * escreveu na caixa.
 */
export function comCitacoes(mensagem: string, citadas: readonly { texto: string; resposta?: string }[]): string {
  const blocos = citadas.map((c, i) => {
    const resposta = c.resposta?.trim()
    const marcador = i === 0 ? `<!-- reply ${citadas.length} -->` : '<!-- reply -->'
    return `${marcador}\n${c.texto.replace(/^/gm, '> ')}\n\n${resposta ? `${resposta}\n\n` : ''}`
  })
  return (blocos.join('') + mensagem).trimEnd()
}

/** O trecho numa linha só, curto, para a faixa acima da caixa de mensagem. */
export const linhaCurta = (texto: string, max = 60): string => {
  const uma = texto.replace(/\s+/g, ' ').trim()
  return uma.length > max ? `${uma.slice(0, max - 1).trimEnd()}…` : uma
}

/** O trecho como o painel mostra: cortado em MAX_MOSTRADO caracteres. */
export const resumo = (texto: string): string =>
  texto.length > MAX_MOSTRADO ? `${texto.slice(0, MAX_MOSTRADO - 1).trimEnd()}…` : texto

/**
 * As cores do Quote style, as mesmas para o fundo e para a borda. Cada uma tem a cor
 * em r, g, b (o fundo vai translúcido, então serve no tema claro e no escuro) e, na
 * borda, pode usar uma chave do tema do app, que segue o tema da pessoa: o cinza
 * escuro é o da borda da caixa de mensagem (`promptBorder`) e o laranja é o do Claude
 * (`claude`).
 */
export const CORES = ['cinza', 'cinzaEscuro', 'azul', 'verde', 'amarelo', 'laranja', 'vermelho', 'roxo'] as const
export type Cor = (typeof CORES)[number]
/**
 * `alfa`: a transparência do trecho e da resposta no fundo (padrão 0,12 e 0,22). O
 * cinza escuro quase some sobre o fundo escuro do app, então vai mais forte.
 */
const COR: Record<Cor, { nome: string; rgb: string; tema?: string; alfa?: readonly [number, number] }> = {
  cinza: { nome: 'Gray', rgb: '127, 127, 127' },
  // Fundo: um cinza escuro translúcido, perto do da caixa de mensagem (a chave do tema só vem cheia).
  cinzaEscuro: { nome: 'Dark gray', rgb: '85, 85, 85', tema: 'promptBorder', alfa: [0.3, 0.55] },
  azul: { nome: 'Blue', rgb: '90, 150, 220' },
  verde: { nome: 'Green', rgb: '80, 175, 115' },
  amarelo: { nome: 'Yellow', rgb: '215, 175, 60' },
  // Fundo: o laranja do Claude translúcido (a chave do tema só vem cheia).
  laranja: { nome: 'Orange', rgb: '215, 119, 87', tema: 'claude' },
  vermelho: { nome: 'Red', rgb: '215, 85, 95' },
  roxo: { nome: 'Purple', rgb: '150, 110, 215' },
}
export const NOME_DA_COR = (c: Cor): string => COR[c].nome

/** As cores da borda: todas as da paleta. */
export const BORDAS = CORES
export type Borda = Cor
/** A cor que se pinta numa borda (e na bolinha dela): a do tema, se houver; senão a cor cheia. */
export const corDaBorda = (b: Borda): string => COR[b].tema ?? `rgb(${COR[b].rgb})`

/**
 * O tamanho de cada vaga da fileira de cores, em células. No desktop a borda é uma
 * linha fina e 4 × 2 fica quase quadrado; no terminal a borda ocupa células
 * inteiras, então a vaga precisa de 3 linhas para a bolinha caber dentro dela.
 */
export const VAGA = { largura: 4, altura: 2 }
export const VAGA_TERMINAL = { largura: 4, altura: 3 }

/**
 * Linhas que uma fileira de cores (o Client em paleta.tsx) ocupa numa largura: as
 * vagas que não cabem descem para outra linha.
 */
export const alturaDaPaleta = (colunas: number, cores: number, vaga = VAGA): number =>
  vaga.altura * Math.ceil(cores / Math.max(1, Math.floor(colunas / vaga.largura)))

/** Bordas gravadas por versões anteriores, para não perder a escolha: vão para a cor mais parecida. */
const BORDA_ANTIGA: Record<string, Borda> = {
  suave: 'cinza',
  forte: 'cinza',
  maxima: 'cinza',
  subtle: 'cinza',
  inactive: 'cinza',
  text: 'cinza',
  promptBorder: 'cinzaEscuro',
  claude: 'laranja',
  suggestion: 'azul',
}

/** Os fundos dos blocos de citação, na ordem da fileira: as cores da paleta e nenhum. */
export const FUNDOS = [...CORES, 'nenhum'] as const
export type Fundo = Cor | 'nenhum'
export const NOME_DO_FUNDO = (f: Fundo): string => (f === 'nenhum' ? 'None' : NOME_DA_COR(f))
/**
 * A bolinha de um fundo na fileira: a cor do bloco, cheia (no balão ela é
 * translúcida), para se ver sozinha. Nenhum fundo: sem cor (a fileira mostra ∅).
 */
export const amostraDoFundo = (f: Fundo): string | undefined => (f === 'nenhum' ? undefined : `rgb(${COR[f].rgb})`)

/**
 * A forma do contorno de cada bloco, como as bordas de célula de uma planilha: a
 * caixa toda, uma linha só de um lado (cima, direita, baixo ou esquerda) ou
 * nenhuma. Na fileira, cada uma aparece como um desenho dela.
 */
export const FORMAS = ['caixa', 'cima', 'direita', 'embaixo', 'esquerda', 'nenhuma'] as const
export type Forma = (typeof FORMAS)[number]
export const NOME_DA_FORMA: Record<Forma, string> = {
  caixa: 'Box',
  cima: 'Top line',
  direita: 'Right line',
  embaixo: 'Bottom line',
  esquerda: 'Left line',
  nenhuma: 'None',
}
export const DESENHO_DA_FORMA: Record<Forma, string | undefined> = {
  caixa: '\u25A2', // ▢
  cima: '\u2594', // ▔
  direita: '\u2595', // ▕
  embaixo: '\u2581', // ▁
  esquerda: '\u258F', // ▏
  nenhuma: undefined, // a fileira mostra ∅
}

/** Como o balão desenha os blocos de citação; escolhido na prévia do painel. */
export type Estilo = { fundo: Fundo; forma: Forma; borda: Borda }
export const ESTILO_PADRAO: Estilo = { fundo: 'cinza', forma: 'caixa', borda: 'cinza' }

const ehBorda = (v: unknown): v is Borda => typeof v === 'string' && (BORDAS as readonly string[]).includes(v)

/** O estilo gravado, ou o padrão no que faltar ou vier errado. */
export function validarEstilo(v: unknown): Estilo {
  const e = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>
  const fundo = (FUNDOS as readonly unknown[]).includes(e.fundo) ? (e.fundo as Fundo) : ESTILO_PADRAO.fundo
  const borda = ehBorda(e.borda)
    ? e.borda
    : typeof e.borda === 'string' && e.borda in BORDA_ANTIGA
      ? BORDA_ANTIGA[e.borda]!
      : ESTILO_PADRAO.borda
  const forma = (FORMAS as readonly unknown[]).includes(e.forma) ? (e.forma as Forma) : ESTILO_PADRAO.forma
  return { fundo, forma, borda }
}

/**
 * As cores de um estilo. Os fundos vão translúcidos: se misturam ao fundo do balão e
 * ficam leves tanto no tema claro quanto no escuro (o terminal ignora e fica só com
 * a borda). A resposta vai mais forte que o trecho, para os dois blocos se distinguirem.
 */
export function coresDoEstilo(e: Estilo): { trecho?: string; resposta?: string; corDaBorda: string } {
  const fundo = e.fundo === 'nenhum' ? undefined : COR[e.fundo]
  const [aTrecho, aResposta] = fundo?.alfa ?? [0.12, 0.22]
  return {
    trecho: fundo && `rgba(${fundo.rgb}, ${aTrecho})`,
    resposta: fundo && `rgba(${fundo.rgb}, ${aResposta})`,
    corDaBorda: corDaBorda(e.borda),
  }
}

/** Data e hora locais, curtas: 2026-11-23 14:05. */
export function dataCurta(ms: number): string {
  const d = new Date(ms)
  const dois = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())} ${dois(d.getHours())}:${dois(d.getMinutes())}`
}
