import type { ClientModule, ClientPointerEvent } from 'claude-code'

// Uma fileira de opções (cores ou desenhos), desenhada dentro do painel (Client): o botão do app desktop
// apaga a cor do que vai dentro dele, então as bolinhas são texto pintado e o
// clique vem do ponteiro. Manda só o que foi clicado ({ campo, valor }); quem grava
// é o mod, e a escolha atual vem sempre das props.

type Opcao = {
  valor: string
  /** A cor da bolinha. */
  cor?: string
  /** Ou um desenho (um caractere, na cor do texto) no lugar da bolinha. Sem os dois: ∅. */
  desenho?: string
}
type Props = {
  campo: string
  opcoes: Opcao[]
  atual: string
  /** Largura do painel: reserva para antes do primeiro layout (surface.columns ainda 0). */
  largura: number
  /** O caractere da bolinha: ⬤ no desktop (maior), ● no terminal (cabe numa célula). */
  bolinha: string
  /** Tamanho de cada vaga em células (alturaDaPaleta, em notas.ts, conta igual). */
  vaga: { largura: number; altura: number }
}
type Estado = { apertado?: number }

/**
 * Cada vaga tem a bolinha no centro. A bolinha é um caractere, então o tamanho dela
 * não depende da caixa: só a escolhida ganha contorno (quadrado, de cantos retos),
 * e nada muda de tamanho.
 */
const Paleta: ClientModule<Props, Estado> = (props, s) => {
  const { Box, Text } = s.elements
  const st: Estado = s.state ?? {}
  const { largura: LARGURA_VAGA, altura: ALTURA_VAGA } = props.vaga
  const n = Math.max(1, Math.floor((s.columns || props.largura) / LARGURA_VAGA))

  const vagaEm = (x: number, y: number): number | undefined => {
    if (x < 0 || y < 0) return undefined
    const col = Math.floor(x / LARGURA_VAGA)
    if (col >= n) return undefined
    const i = Math.floor(y / ALTURA_VAGA) * n + col
    return i < props.opcoes.length ? i : undefined
  }

  // Registrado a cada desenho: a closure vê o estado e as props atuais.
  s.onPointer((ev: ClientPointerEvent) => {
    if (ev.type === 'down') {
      const i = vagaEm(ev.x, ev.y)
      if (i !== undefined) s.setState({ apertado: i })
    } else if (ev.type === 'up' && st.apertado !== undefined) {
      // Clique: soltou na mesma cor em que apertou.
      const i = vagaEm(ev.x, ev.y)
      const valor = i === st.apertado ? props.opcoes[i]?.valor : undefined
      if (valor !== undefined && valor !== props.atual) s.post({ campo: props.campo, valor })
      s.setState({})
    }
  })

  const vaga = (o: Opcao) => (
    <Box
      key={`cor-${o.valor}`}
      width={LARGURA_VAGA}
      height={ALTURA_VAGA}
      alignItems="center"
      justifyContent="center"
      {...(o.valor === props.atual ? { borderStyle: 'single', borderColor: 'text' } : {})}
    >
      {o.cor ? (
        <Text color={o.cor}>{props.bolinha}</Text>
      ) : o.desenho ? (
        <Text>{o.desenho}</Text>
      ) : (
        <Text dimColor>{'∅'}</Text>
      )}
    </Box>
  )
  const linhas = []
  for (let i = 0; i < props.opcoes.length; i += n) {
    linhas.push(
      <Box key={`linha-${i}`} flexDirection="row">
        {props.opcoes.slice(i, i + n).map(vaga)}
      </Box>,
    )
  }
  return <Box flexDirection="column">{linhas}</Box>
}

export default Paleta
