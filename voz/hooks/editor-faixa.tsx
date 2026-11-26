import type { ClientModule, ClientPointerEvent } from 'claude-code'

// Editor da faixa, desenhado dentro do painel (Client): arrastar blocos entre as
// vagas da faixa e a área "Fora da faixa". Manda só o gesto ({ de, para }); a regra
// do que acontece mora em faixa.ts, no mod, e a disposição vem sempre das props.

type Lugar = { area: 'faixa' | 'fora'; i: number }
type Props = {
  /** As 6 vagas; null = vaga livre (também recebe blocos). */
  faixa: (string | null)[]
  fora: string[]
  nomes: Record<string, string>
  /** Largura do painel: reserva para antes do primeiro layout (surface.columns ainda 0). */
  largura: number
  titulos: { faixa: string; fora: string; vazio: string }
}
type Estado = { de?: Lugar; sobre?: Lugar }

const ALTURA = 3 // linhas por vaga (caixa com borda)
const VAGAS = 6
const TOPO_FAIXA = 1 // y=0 é o título "Na faixa"
const TITULO_FORA = TOPO_FAIXA + (VAGAS / 2) * ALTURA // y=10
const TOPO_FORA = TITULO_FORA + 1 // y=11

const mesmo = (a?: Lugar, b?: Lugar) => !!a && !!b && a.area === b.area && a.i === b.i

const Editor: ClientModule<Props, Estado> = (props, s) => {
  const { Box, Text } = s.elements
  const st: Estado = s.state ?? {}
  const colunas = s.columns || props.largura
  const meia = Math.max(1, Math.floor(colunas / 2))

  const lugarEm = (x: number, y: number): Lugar | undefined => {
    if (x < 0 || x >= colunas || y < TOPO_FAIXA) return undefined
    const col = x >= meia ? 1 : 0
    if (y < TITULO_FORA) return { area: 'faixa', i: Math.floor((y - TOPO_FAIXA) / ALTURA) * 2 + col }
    // O título de "Fora" também recebe o que é solto; para pegar, só os blocos.
    return { area: 'fora', i: y < TOPO_FORA ? -1 : Math.floor((y - TOPO_FORA) / ALTURA) * 2 + col }
  }
  const temBloco = (l: Lugar) => l.i >= 0 && !!(l.area === 'faixa' ? props.faixa : props.fora)[l.i]

  // Registrado a cada desenho: a closure vê o estado e as props atuais.
  s.onPointer((ev: ClientPointerEvent) => {
    const aqui = lugarEm(ev.x, ev.y)
    if (ev.type === 'down') {
      if (aqui && temBloco(aqui)) s.setState({ de: aqui, sobre: aqui })
    } else if (ev.type === 'move') {
      if (st.de && !mesmo(aqui, st.sobre)) s.setState({ de: st.de, sobre: aqui })
    } else if (ev.type === 'up' && st.de) {
      const para = aqui ?? st.sobre
      if (para && !mesmo(st.de, para) && !(st.de.area === 'fora' && para.area === 'fora')) {
        s.post({ gesto: { de: st.de, para } })
      }
      s.setState({})
    }
  })

  const arrastando = !!st.de
  const caixa = (area: Lugar['area'], i: number, id: string | undefined) => {
    const pego = mesmo(st.de, { area, i })
    const alvo = arrastando && !pego && mesmo(st.sobre, { area, i })
    return (
      <Box
        key={`${area}-${i}`}
        width="50%"
        height={ALTURA}
        paddingX={1}
        borderStyle={alvo ? 'double' : id ? (pego ? 'dashed' : 'round') : 'dashed'}
        borderDimColor={!id && !alvo}
      >
        <Text dimColor={!id || pego} bold={alvo}>
          {id ? `${pego ? '✥ ' : ''}${props.nomes[id] ?? id}` : '·'}
        </Text>
      </Box>
    )
  }
  const linhas = (area: Lugar['area'], ids: (string | undefined)[]) => {
    const out = []
    for (let i = 0; i < ids.length; i += 2) {
      out.push(
        <Box key={`${area}-linha-${i}`} flexDirection="row" width="100%">
          {caixa(area, i, ids[i])}
          {caixa(area, i + 1, ids[i + 1])}
        </Box>,
      )
    }
    return out
  }
  const vagas = Array.from({ length: VAGAS }, (_, i) => props.faixa[i] ?? undefined)
  const fora: (string | undefined)[] = props.fora.length ? props.fora : [undefined, undefined]
  return (
    <Box flexDirection="column" width="100%">
      <Text dimColor>{props.titulos.faixa}</Text>
      {linhas('faixa', vagas)}
      <Text dimColor>{props.fora.length ? props.titulos.fora : `${props.titulos.fora} ${props.titulos.vazio}`}</Text>
      {linhas('fora', fora.length % 2 ? [...fora, undefined] : fora)}
    </Box>
  )
}

export default Editor
