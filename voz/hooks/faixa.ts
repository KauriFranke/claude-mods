// Disposição da faixa: quais blocos aparecem e em que vaga. Funções puras,
// a única fonte das regras (o editor por arraste e o plano B só mandam gestos).

export const BLOCOS = ['aqui', 'todas', 'idioma', 'voz', 'amostra', 'parar'] as const
export type Bloco = (typeof BLOCOS)[number]
export const MAX_VAGAS = 6
export const POR_LINHA = 2
// O 🔊 da faixa abre e fecha a faixa: ligar/desligar nesta conversa vem como bloco por padrão.
export const PADRAO: readonly Bloco[] = ['aqui', 'parar']

/** Uma vaga da faixa: um bloco, ou livre (null). A faixa tem sempre MAX_VAGAS vagas. */
export type Vaga = Bloco | null

const ehBloco = (v: unknown): v is Bloco => typeof v === 'string' && (BLOCOS as readonly string[]).includes(v)
const valida = (i: number) => Number.isInteger(i) && i >= 0 && i < MAX_VAGAS

/** Completa com vagas livres até MAX_VAGAS (e corta o excesso). */
const completar = (v: readonly Vaga[]): Vaga[] =>
  Array.from({ length: MAX_VAGAS }, (_, i) => v[i] ?? null)

/**
 * O que está gravado, limpo: MAX_VAGAS vagas, cada uma com um bloco conhecido (sem
 * repetir) ou livre. Nada gravado, ou só lixo, → padrão. Lista vazia ou só de vagas
 * livres foi a pessoa que tirou tudo: fica vazia. A lista antiga, sem vagas livres
 * (['aqui', 'parar']), continua valendo: vira as primeiras vagas.
 */
export function validarFaixa(v: unknown): Vaga[] {
  if (!Array.isArray(v)) return completar(PADRAO)
  const vistos = new Set<Bloco>()
  const vagas = v.slice(0, MAX_VAGAS).map((x): Vaga => {
    if (!ehBloco(x) || vistos.has(x)) return null
    vistos.add(x)
    return x
  })
  const soLixo = vistos.size === 0 && v.some(x => x !== null)
  return soLixo ? completar(PADRAO) : completar(vagas)
}

/** Para gravar: sem as vagas livres do fim. */
export const compactar = (faixa: readonly Vaga[]): Vaga[] => {
  const fim = faixa.reduce((ult, b, i) => (b ? i + 1 : ult), 0)
  return faixa.slice(0, fim)
}

/** Os blocos na faixa, na ordem das vagas. */
export const blocosDaFaixa = (faixa: readonly Vaga[]): Bloco[] => faixa.filter((b): b is Bloco => !!b)

/** Os blocos que não estão na faixa, na ordem do catálogo. */
export const foraDaFaixa = (faixa: readonly Vaga[]): Bloco[] => BLOCOS.filter(b => !faixa.includes(b))

export type Lugar = { area: 'faixa' | 'fora'; i: number }

/**
 * Solta o bloco que estava em `de` sobre `para`:
 * - vaga → vaga: troca com o que está lá; se a vaga era livre, a de origem fica livre;
 * - vaga → fora: sai da faixa e a vaga fica livre (os outros não se mexem);
 * - fora → vaga: entra nela; o que estava lá vai para fora;
 * - mesmo lugar, fora → fora, ou `de`/`para` inválido: nada muda.
 */
export function soltar(faixa: readonly Vaga[], de: Lugar, para: Lugar): Vaga[] {
  const nova = completar(faixa)
  if (de.area === 'faixa') {
    const bloco = valida(de.i) ? nova[de.i] : null
    if (!bloco) return nova
    if (para.area === 'fora') {
      nova[de.i] = null
      return nova
    }
    if (!valida(para.i) || para.i === de.i) return nova
    nova[de.i] = nova[para.i]!
    nova[para.i] = bloco
    return nova
  }
  const bloco = foraDaFaixa(nova)[de.i]
  if (!bloco || para.area === 'fora' || !valida(para.i)) return nova
  nova[para.i] = bloco
  return nova
}

/** Plano B: ✓/○ — tira da faixa (a vaga fica livre), ou põe na primeira vaga livre. */
export function alternar(faixa: readonly Vaga[], bloco: Bloco): Vaga[] {
  const nova = completar(faixa)
  const i = nova.indexOf(bloco)
  if (i >= 0) {
    nova[i] = null
    return nova
  }
  const livre = nova.indexOf(null)
  if (livre >= 0) nova[livre] = bloco
  return nova
}

/**
 * Plano B: ↑ (-1) e ↓ (+1) — troca com o bloco vizinho na ordem (pulando vagas
 * livres, que a lista não mostra); sem vizinho, nada muda.
 */
export function mover(faixa: readonly Vaga[], bloco: Bloco, passo: -1 | 1): Vaga[] {
  const nova = completar(faixa)
  const i = nova.indexOf(bloco)
  if (i < 0) return nova
  let j = i + passo
  while (valida(j) && !nova[j]) j += passo
  if (!valida(j)) return nova
  ;[nova[i], nova[j]] = [nova[j]!, bloco]
  return nova
}
