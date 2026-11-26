import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren, ResolveInput } from 'claude-code'

import {
  BORDAS,
  DESENHO_DA_FORMA,
  FORMAS,
  FUNDOS,
  NOME_DA_FORMA,
  NOME_DA_COR,
  NOME_DO_FUNDO,
  VAGA,
  VAGA_TERMINAL,
  alturaDaPaleta,
  amostraDoFundo,
  adicionar,
  comCitacoes,
  coresDoEstilo,
  corDaBorda,
  dataCurta,
  linhaCurta,
  remover,
  resumo,
  validarEstilo,
  validarNotas,
} from './notas'
import type { Estilo, Nota } from './notas'
import type { BarraClique, BarraIcone, Citada } from '../types'

const PAINEL = 'notas'
// As notas são de cada conversa: a chave no $.store leva o id da sessão (o nome do
// arquivo da conversa, o mesmo ao reabrir; um /clear começa outra, sem notas).
// `notas` sozinha é de antes, quando valiam para todas: o painel as traz para a
// conversa em que for aberto primeiro.
const NOTAS_ANTIGAS = 'notas'
const chaveDasNotas = async ($: EngineInterface) => `notas:${await $.session.id()}`
const ESTILO = 'estilo' // chave no $.store: o estilo do balão, para todas as conversas

type Ui = ReturnType<EngineInterface['ui']['resolve']>

// Notas citadas (Quote) esperando a próxima mensagem desta conversa.
const citadas = atom({ plugin: 'notas', key: 'citadas' } as const, [], { shape: 'citadas-1' })

// Mensagens da própria pessoa: só nelas entra a citação. O app desktop pode chegar
// como `sdk` ou `unclassified` (canal que o motor não atesta), então essas também valem.
const DA_PESSOA = new Set(['composer', 'bridge', 'sdk', 'unclassified'])

// A nota cujo Delete foi tocado uma vez: o segundo toque apaga. Some num reload, e tudo bem.
let aApagar: string | null = null
// A citação com a janela de resposta aberta (Reply na faixa).
let editando: string | null = null
// O que já foi digitado na janela, antes de salvar: o Send e o Enter na caixa levam junto.
let rascunho = ''
// Mensagem como digitada → as citações que foram com ela. O balão da conversa mostra
// só o digitado; o UserMessage desenha as citações em cima, na hora. Depois de
// reabrir, o app já desenha o balão do arquivo, com os cartões dele.
const enviadas = new Map<string, Citada[]>()
// O que o Send do mod enviou (o texto inteiro, já com as citações) → as citações e
// o que estava na caixa. O app mostra essa mensagem embrulhada ("The notas plugin
// sent a message"); o mod a reconhece por esse texto e desenha o balão igual.
const enviadasPeloMod = new Map<string, { lista: Citada[]; mensagem: string }>()
// Se a prévia de estilo está aberta no painel.
let mostrarEstilo = false

const lerEstilo = async ($: EngineInterface): Promise<Estilo> => validarEstilo(await $.store.get(ESTILO))

/**
 * O balão de uma mensagem com citações: à direita, com borda, como o do app. Cada
 * citação é um bloco (o trecho e, colada embaixo, a resposta a ele); a mensagem da
 * caixa vem depois, fora dos blocos. Usado na conversa e na prévia do painel.
 */
/** Grossura das linhas de um lado só no desktop, em fração de coluna e de linha. */
const ESPESSURA = { pe: 0.3, deitada: 0.07 }

function balao(
  { Box, Text }: Pick<Ui, 'Box' | 'Text'>,
  lista: readonly Pick<Citada, 'id' | 'texto' | 'resposta'>[],
  mensagem: RenderChildren,
  estilo: Estilo,
  superficie: string,
) {
  const cores = coresDoEstilo(estilo)
  const cor = cores.corDaBorda
  // Uma linha de um lado só: uma faixa pintada na cor da borda, que estica até o
  // tamanho do bloco. No desktop ela aceita fração de célula: 0,3 de coluna (de pé)
  // e 0,07 de linha (deitada) dão um traço fino, escolhidos olhando no app (a
  // linha é bem mais alta que a coluna). No terminal a célula é a menor unidade:
  // uma coluna pintada (de pé) ou um traço de ─ (deitada).
  const fina = superficie === 'desktop'
  const linha = (de: 'pe' | 'deitada') =>
    fina ? (
      <Box {...(de === 'pe' ? { width: ESPESSURA.pe } : { height: ESPESSURA.deitada })} backgroundColor={cor} />
    ) : de === 'pe' ? (
      <Box width={1} backgroundColor={cor} />
    ) : (
      <Box height={1} overflow="hidden">
        <Text color={cor}>{'\u2500'.repeat(400)}</Text>
      </Box>
    )
  // Um bloco (o trecho ou a resposta) no contorno escolhido, como a borda de uma célula.
  const bloco = (key: string, fundo: string | undefined, conteudo: RenderChildren) => {
    const miolo = (
      <Box paddingX={1} flexGrow={1}>
        {conteudo}
      </Box>
    )
    switch (estilo.forma) {
      case 'cima':
      case 'embaixo':
        return (
          <Box key={key} flexDirection="column" backgroundColor={fundo}>
            {estilo.forma === 'cima' && linha('deitada')}
            {miolo}
            {estilo.forma === 'embaixo' && linha('deitada')}
          </Box>
        )
      case 'esquerda':
      case 'direita':
        return (
          <Box key={key} flexDirection="row" backgroundColor={fundo}>
            {estilo.forma === 'esquerda' && linha('pe')}
            {miolo}
            {estilo.forma === 'direita' && linha('pe')}
          </Box>
        )
      case 'nenhuma':
        return (
          <Box key={key} paddingX={1} backgroundColor={fundo}>
            {conteudo}
          </Box>
        )
      default:
        return (
          <Box key={key} borderStyle="round" borderColor={cor} paddingX={1} backgroundColor={fundo}>
            {conteudo}
          </Box>
        )
    }
  }
  // O cartão das citações à direita, como o balão do app (que para em ~3/4 da
  // largura); embaixo, a mensagem: a linha do próprio app (com imagens e tudo) ou,
  // para o que o mod enviou, um balão do mod.
  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="row" justifyContent="flex-end">
        <Box flexDirection="column" rowGap={1} borderStyle="round" borderDimColor paddingX={1} width="75%">
          {lista.map(c => (
            <Box key={`balao-${c.id}`} flexDirection="column">
              {bloco(`trecho-${c.id}`, cores.trecho, <Text dimColor>{c.texto}</Text>)}
              {c.resposta?.trim() && bloco(`resposta-${c.id}`, cores.resposta, <Text>{c.resposta.trim()}</Text>)}
            </Box>
          ))}
        </Box>
      </Box>
      {mensagem}
    </Box>
  )
}

/** A mensagem que o mod enviou (Send), num balão à direita, como a linha do app. */
function balaoDoMod({ Box, Text }: Pick<Ui, 'Box' | 'Text'>, mensagem: string) {
  if (!mensagem.trim()) return null
  return (
    <Box flexDirection="row" justifyContent="flex-end">
      <Box borderStyle="round" borderDimColor paddingX={1}>
        <Text>{mensagem}</Text>
      </Box>
    </Box>
  )
}

/** A chave de uma mensagem enviada: o texto sem marcas de imagem e sem espaços sobrando. */
const chaveDaMensagem = (texto: string) =>
  texto
    .replace(/\[(?:image|imagem|img)[^\]]*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()

// O Client das fileiras de cores falhou nesta superfície (ui.fault): voltam a ser botões de texto.
let paletaFalhou = false

type Fileira = {
  campo: keyof Estilo
  titulo: string
  opcoes: { valor: string; nome: string; cor?: string; desenho?: string }[]
}

/** As duas fileiras do Quote style: o fundo dos blocos e a cor da borda. */
const FILEIRAS: Fileira[] = [
  {
    campo: 'fundo',
    titulo: 'Background',
    opcoes: FUNDOS.map(f => ({ valor: f, nome: NOME_DO_FUNDO(f), cor: amostraDoFundo(f) })),
  },
  {
    campo: 'forma',
    titulo: 'Outline',
    opcoes: FORMAS.map(f => ({ valor: f, nome: NOME_DA_FORMA[f], desenho: DESENHO_DA_FORMA[f] })),
  },
  {
    campo: 'borda',
    titulo: 'Border color',
    opcoes: BORDAS.map(b => ({ valor: b, nome: NOME_DA_COR(b), cor: corDaBorda(b) })),
  },
]

/**
 * Uma fileira: bolinhas pintadas (Client, onde há: terminal e desktop), a
 * escolhida com contorno. Sem Client, botões com o nome de cada opção.
 */
function fileira(
  $: EngineInterface,
  e: ResolveInput,
  largura: number,
  f: Fileira,
  estilo: Estilo,
  mudarEstilo: (parte: Partial<Estilo>) => Promise<void>,
) {
  const { Box, Button, Text } = $.ui.resolve(e)
  const atual = estilo[f.campo]
  const nome = f.opcoes.find(o => o.valor === atual)?.nome ?? atual
  if ((e.surface === 'desktop' || e.surface === 'terminal') && !paletaFalhou) {
    const { Client } = $.ui.resolve(e as ResolveInput & { surface: 'desktop' })
    const vaga = e.surface === 'desktop' ? VAGA : VAGA_TERMINAL
    return (
      <Box key={`fileira-${f.campo}`} flexDirection="column">
        <Text dimColor>{`${f.titulo} · ${nome}`}</Text>
        <Client
          key={`paleta-${f.campo}`}
          module="./paleta.tsx"
          props={{
            campo: f.campo,
            opcoes: f.opcoes.map(({ valor, cor, desenho }) => ({ valor, ...(cor ? { cor } : {}), ...(desenho ? { desenho } : {}) })),
            atual,
            largura,
            bolinha: e.surface === 'desktop' ? '\u2B24' : '\u25CF',
            vaga,
          }}
          width="100%"
          height={alturaDaPaleta(largura, f.opcoes.length, vaga)}
        />
      </Box>
    )
  }
  return (
    <Box key={`fileira-${f.campo}`} flexDirection="row" columnGap={1} flexWrap="wrap">
      <Text dimColor>{f.titulo}</Text>
      {f.opcoes.map(o => (
        <Button
          key={`estilo-${f.campo}-${o.valor}`}
          label={atual === o.valor ? `${o.nome} ✓` : o.nome}
          onPress={() => mudarEstilo({ [f.campo]: o.valor } as Partial<Estilo>)}
        />
      ))}
    </Box>
  )
}

async function lerNotas($: EngineInterface): Promise<Nota[]> {
  return validarNotas(await $.store.get(await chaveDasNotas($)))
}

async function gravarNotas($: EngineInterface, notas: Nota[]): Promise<void> {
  await $.store.set(await chaveDasNotas($), notas)
  $.ui.invalidate('ui.render') // o $.store não redesenha sozinho
  await publicarIcone($)
}

// A barra (mod opcional): com ela, o 📝 vai para a linha de cima dela, que o notas
// alimenta publicando o ícone; o clique nele chega como barra.clique.
const icone = atom({ plugin: 'notas', key: 'barraIcone' } as const, null as BarraIcone | null)
const barraPresente = { plugin: 'barra', key: 'presente' } as const

// O desenho do 📝 para a barra (só o app desktop desenha SVG): uma folha com a
// ponta dobrada e aspas na cor do Claude; traço escuro no tema claro, claro no escuro.
const SVG_NOTAS =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  '<style>.t{stroke:#3D3929}@media (prefers-color-scheme: dark){.t{stroke:#E5E1D6}}.a{stroke:#D97757}.f{fill:#D97757}</style>' +
  '<path class="t" d="M6 3.5h8.5L19 8v12.5H6z"/><path class="t" d="M14.5 3.5V8H19"/>' +
  '<circle class="f" cx="10" cy="13.6" r="1.5"/><path class="a" stroke-width="1.5" d="M8.6 13.4c0-1.9 1-3.1 2.7-3.5"/>' +
  '<circle class="f" cx="14.3" cy="13.6" r="1.5"/><path class="a" stroke-width="1.5" d="M12.9 13.4c0-1.9 1-3.1 2.7-3.5"/>' +
  '<path class="t" d="M9 17.6h6.5"/></svg>'

/**
 * Publica o 📝 com quantas notas há. `pedir`: sobe o pedido, para a barra deixar o
 * notas aberto (e fechar o que estava), como ao ganhar uma citação.
 */
async function publicarIcone($: EngineInterface, pedir = false): Promise<void> {
  const total = (await lerNotas($)).length
  const rotulo = total ? `\u{1F4DD} ${total}` : '\u{1F4DD}'
  await update($, icone, v => ({
    rotulo,
    apagado: total === 0,
    pedido: (v?.pedido ?? 0) + (pedir ? 1 : 0),
    nome: 'Notes',
    config: true,
    svg: SVG_NOTAS,
    ...(total ? { legenda: String(total) } : {}),
  }))
}

/** As notas de antes (de todas as conversas) passam para esta, uma vez só. */
async function trazerAntigas($: EngineInterface): Promise<void> {
  const antigas = validarNotas(await $.store.get(NOTAS_ANTIGAS))
  if (antigas.length > 0) {
    const daqui = await lerNotas($)
    const ids = new Set(daqui.map(n => n.id))
    await gravarNotas($, validarNotas([...antigas.filter(n => !ids.has(n.id)), ...daqui]))
  }
  if (await $.store.get(NOTAS_ANTIGAS) !== undefined) await $.store.delete(NOTAS_ANTIGAS)
}

const abrirPainel = async ($: EngineInterface) => {
  await trazerAntigas($)
  return $.ui.open({ id: PAINEL, title: 'Notes', columns: 40 })
}

/** O 📝 da faixa: abre o painel Notes, ou fecha se ele já está à vista. */
async function alternarPainel($: EngineInterface): Promise<void> {
  const aVista = (await $.ui.panes()).some(p => p.id === PAINEL && p.isShown)
  if (aVista) await $.ui.close({ id: PAINEL })
  else await abrirPainel($)
}

/** Guarda o trecho; devolve false quando não havia o que guardar. */
async function guardar($: EngineInterface, texto: string, origem?: string): Promise<boolean> {
  if (texto.trim() === '') return false
  const quando = await $.clock.now()
  const nota: Nota = { id: `${quando}-${Math.random().toString(36).slice(2, 8)}`, texto, quando, origem }
  await gravarNotas($, adicionar(await lerNotas($), nota))
  return true
}

/** Quote: cita a nota na próxima mensagem e abre a janela de resposta; de novo, desfaz. */
async function alternarCitada($: EngineInterface, n: Nota): Promise<void> {
  const ja = (await read($, citadas)).some(c => c.id === n.id)
  if (ja && editando === n.id) await fecharResposta($)
  await update($, citadas, lista =>
    ja ? lista.filter(c => c.id !== n.id) : [...lista, { id: n.id, texto: n.texto }],
  )
  if (!ja) {
    await publicarIcone($, true) // com a barra: as citações ficam à vista, o resto recolhe
    await abrirResposta($, n.id) // como o Citar do app: já pronto para responder
  }
}

// A janela de resposta: um painel só para escrever a resposta a uma citação, com
// campo de várias linhas (na faixa não cabe). `editando` diz a qual citação.
const RESPOSTA = 'notas-resposta'

async function abrirResposta($: EngineInterface, id: string): Promise<void> {
  editando = id
  rascunho = (await read($, citadas)).find(c => c.id === id)?.resposta ?? ''
  await $.ui.open({ id: RESPOSTA, title: 'Reply', columns: 50, rows: 16, focus: true, closeOnEscape: true })
  $.ui.invalidate('ui.render')
}

async function fecharResposta($: EngineInterface): Promise<void> {
  editando = null
  rascunho = ''
  if ((await $.ui.panes()).some(p => p.id === RESPOSTA)) await $.ui.close({ id: RESPOSTA })
}

/** Guarda a resposta da citação aberta na janela e a fecha. */
async function salvarResposta($: EngineInterface, valor: string): Promise<void> {
  const id = editando
  const resposta = valor.trim() || undefined
  await fecharResposta($)
  if (id) await update($, citadas, l => l.map(x => (x.id === id ? { ...x, resposta } : x)))
}

/**
 * Send (da faixa ou da janela): como o Citar do app, envia as citações com as
 * respostas mesmo com a caixa de mensagem vazia; o que estiver nela vai junto, no fim.
 * A resposta escrita na janela e ainda não salva vai junto.
 */
async function enviarCitadas($: EngineInterface): Promise<void> {
  const aberto = editando
  const escrito = rascunho
  const atuais = (await read($, citadas)).map(c => (c.id === aberto && escrito.trim() ? { ...c, resposta: escrito } : c))
  const caixa = await $.prompt.read()
  await fecharResposta($)
  await update($, citadas, () => [])
  if (caixa.text) await $.prompt.fill({ text: '', mode: 'replace' })
  const texto = comCitacoes(caixa.text, atuais)
  enviadasPeloMod.set(texto, { lista: atuais, mensagem: caixa.text })
  await $.prompt.submit({ text: texto })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'nota',
      description: 'Save the selected text, or the text after the command, to your notes',
    })
    await $.command.register({ name: 'notas', description: 'Open the Notes pane' })
    await publicarIcone($)
    return next(e)
  })

  // A barra manda abrir ou fechar o notas. Pelo clique no 📝 dela: abre ou fecha o
  // painel. Quando outro mod abre no lugar: o painel fica como está (a barra só
  // recolhe as citações no ícone). Pelas configurações: o painel, com o estilo à mostra.
  on('state.set', { plugin: 'barra', key: 'clique' }, async ($, e, next) => {
    const r = await next(e)
    const pedido = e.value as BarraClique | null
    if (pedido?.mod === 'notas' && pedido.motivo === 'clique') {
      const aVista = (await $.ui.panes()).some(p => p.id === PAINEL && p.isShown)
      if (pedido.abrir && !aVista) await abrirPainel($)
      if (!pedido.abrir && aVista) await $.ui.close({ id: PAINEL })
    }
    // As configurações do notas são o estilo das citações, no próprio painel.
    if (pedido?.mod === 'notas' && pedido.motivo === 'config') {
      mostrarEstilo = true
      await abrirPainel($)
      $.ui.invalidate('ui.render')
    }
    return r
  })

  // A barra entrou depois do notas (instalada ou recarregada no meio da conversa): o
  // ícone vai de novo, para ela ver.
  on('state.set', { plugin: 'barra', key: 'presente' }, async ($, e, next) => {
    const r = await next(e)
    if (e.value === true) await publicarIcone($)
    return r
  })

  on('command.run', { command: 'nota' }, async ($, e) => {
    const escrito = (e.args ?? '').trim()
    const selecao = escrito ? undefined : await $.ui.selection()
    const ok = await guardar($, escrito || (selecao?.text ?? ''), selecao?.requestId)
    if (!ok) return { text: 'Nothing to save. Select a passage first, or type /nota followed by the text.' }
    await abrirPainel($)
    return { text: 'Saved to notes.' }
  })

  on('command.run', { command: 'notas' }, async $ => {
    await abrirPainel($)
    return { text: 'Notes pane opened.' }
  })

  // Botão direito sobre um trecho selecionado (app desktop).
  on('ui.render', { component: 'ContextMenu' }, ($, e, next) => {
    const selecionado = e.props.selection
    if (!selecionado || selecionado.text.trim() === '') return next(e)
    const { Button } = $.ui.resolve(e)
    const salvar = async () => {
      await guardar($, selecionado.text, selecionado.requestId ?? e.props.row?.requestId)
      $.ui.toast('Saved to notes')
      await abrirPainel($)
    }
    return <Button key="guardar" label="Save to notes" onPress={salvar} />
  })

  // Faixa acima da caixa de mensagem: o 📝 fixo (com quantas notas há), que abre e
  // fecha o painel Notes, como o 🔊 da voz; ao lado, as notas citadas (como o cartão
  // do Citar do app), cada uma com a resposta a ela (Reply / Edit reply) e ✕ para tirar.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const lista = await read($, citadas)
    // Com a barra, o 📝 está na linha de cima dela: aqui só as citações.
    const comBarra = (await $.state.get(barraPresente)).value === true
    if (comBarra && lista.length === 0) return next(e)
    const total = (await lerNotas($)).length
    const { Box, Text, Button } = $.ui.resolve(e)
    const icone = (
      <Box flexShrink={0}>
        <Button
          key="icone"
          plain
          label={total ? `\u{1F4DD} ${total}` : '\u{1F4DD}'}
          dimColor={total === 0}
          onPress={() => alternarPainel($)}
        />
      </Box>
    )
    if (lista.length === 0) return icone
    const tirar = async (id: string) => {
      if (editando === id) await fecharResposta($)
      await update($, citadas, l => l.filter(x => x.id !== id))
    }
    return (
      <Box flexDirection="row" alignItems="flex-start" columnGap={2}>
        {!comBarra && icone}
        <Box flexDirection="column" flexGrow={1}>
          {lista.map(c => (
            <Box key={`citada-${c.id}`} flexDirection="column">
              <Box flexDirection="row" columnGap={1}>
                <Text dimColor>{'↩'}</Text>
                <Text>{`“${linhaCurta(c.texto)}”`}</Text>
                <Button
                  key={`responder-${c.id}`}
                  label={editando === c.id ? 'Replying…' : c.resposta ? 'Edit reply' : 'Reply'}
                  onPress={() => abrirResposta($, c.id)}
                />
                <Button key={`tirar-${c.id}`} label={'✕'} onPress={() => tirar(c.id)} />
              </Box>
              {c.resposta && <Text dimColor>{`  ${linhaCurta(c.resposta, 80)}`}</Text>}
            </Box>
          ))}
          <Box flexDirection="row">
            <Button
              key="enviar"
              label={lista.length === 1 ? 'Send quote' : `Send ${lista.length} quotes`}
              onPress={() => enviarCitadas($)}
            />
          </Box>
        </Box>
      </Box>
    )
  })

  // Ao enviar: as citadas entram na frente da mensagem, no formato do Citar do app.
  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind === 'plugin') {
      if (e.origin.name !== 'notas') return next(e)
      // O Send da faixa: a mensagem é da pessoa, então sai sem a origem do mod.
      const r = await next(e)
      if ('drop' in r && r.drop !== undefined) return r
      const { origin: _origem, ...daPessoa } = r
      return daPessoa
    }
    // A resposta digitada no campo aberto e ainda não salva (sem Enter nele) vai junto.
    const aberto = editando
    const lista = (await read($, citadas)).map(c =>
      c.id === aberto && rascunho.trim() ? { ...c, resposta: rascunho } : c,
    )
    if (lista.length === 0) return next(e)
    if (e.command || !DA_PESSOA.has(e.origin.kind)) {
      // Avisos, agentes e comandos passam sem a citação; a pessoa fica sabendo
      // quando era uma mensagem dela que o mod não reconheceu.
      if (!e.command && e.origin.kind !== 'task-notification' && e.origin.kind !== 'auto-continuation') {
        $.ui.toast(`Quotes kept for your next message (this one came as "${e.origin.kind}")`)
      }
      return next(e)
    }
    // Grava antes: o app pode desenhar o balão enquanto a mensagem segue.
    enviadas.set(chaveDaMensagem(e.text), lista)
    const r = await next({ ...e, text: comCitacoes(e.text, lista) })
    if ('drop' in r) {
      enviadas.delete(chaveDaMensagem(e.text))
      return r
    }
    await fecharResposta($)
    await update($, citadas, () => [])
    $.ui.invalidate('ui.render') // o balão já desenhado com o digitado se redesenha
    return r
  })

  // A janela de resposta: o trecho em cima, o campo de várias linhas, e os botões.
  // Enter no campo salva; Esc ou o ✕ da janela desistem (a resposta salva antes fica).
  on('ui.render', { component: 'Pane', requestId: RESPOSTA }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const lista = await read($, citadas)
    const c = lista.find(x => x.id === editando)
    if (!c) return <Text dimColor>Nothing to reply to. Quote a note first.</Text>
    return (
      <Box flexDirection="column" rowGap={1}>
        <Box borderStyle="round" borderDimColor paddingX={1}>
          <Text dimColor>{resumo(c.texto)}</Text>
        </Box>
        <Input
          key="resposta"
          rows={6}
          autoFocus
          placeholder="Your reply to this passage"
          value={c.resposta ?? ''}
          submitLabel="save"
          onInput={valor => {
            rascunho = valor
          }}
          onSubmit={valor => salvarResposta($, valor)}
        />
        <Box flexDirection="row" columnGap={1}>
          <Button key="salvar-resposta" label="Save" onPress={() => salvarResposta($, rascunho)} />
          <Button
            key="enviar-resposta"
            label={lista.length === 1 ? 'Send quote' : `Send ${lista.length} quotes`}
            onPress={() => enviarCitadas($)}
          />
          <Button key="cancelar-resposta" label="Cancel" onPress={() => fecharResposta($)} />
        </Box>
      </Box>
    )
  })

  // A janela fechada pela pessoa (Esc, ✕): desiste do que não foi salvo.
  on('ui.close', async ($, e, next) => {
    const r = await next(e)
    if (e.id === RESPOSTA && e.origin.kind !== 'plugin') {
      editando = null
      rascunho = ''
      $.ui.invalidate('ui.render')
    }
    return r
  })

  // O balão da mensagem enviada com citação: o app mostra só o que foi digitado (e
  // desenha como texto cru o que um mod lhe passa), então o mod desenha o balão.
  // Igual pela caixa e pelo Send do mod: em cima o cartão das citações; embaixo a
  // mensagem (a linha do próprio app). Mensagem só com imagem, sem texto: o app não
  // pede essa linha ao mod (conferido 2026-11-24), então ali o cartão não aparece.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const ui = $.ui.resolve(e)
    // O que o Send do mod enviou chega embrulhado (e, sem a origem do mod que o
    // prompt.submit tira, como se fosse da pessoa): reconhece pelo texto de dentro.
    for (const [texto, { lista, mensagem }] of enviadasPeloMod) {
      if (e.props.text.includes(texto)) return balao(ui, lista, balaoDoMod(ui, mensagem), await lerEstilo($), e.surface)
    }
    if (DA_PESSOA.has(e.props.origin.kind)) {
      const lista = enviadas.get(chaveDaMensagem(e.props.text))
      if (lista) return balao(ui, lista, await next(e), await lerEstilo($), e.surface)
    }
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PAINEL }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const notas = await lerNotas($)
    const ids = new Set((await read($, citadas)).map(c => c.id))
    if (e.props.placement === 'widget') {
      return <Text>{`\u{1F4DD} ${notas.length}`}</Text>
    }
    const apagar = async (id: string) => {
      if (aApagar !== id) {
        aApagar = id
        $.ui.invalidate('ui.render')
        return
      }
      aApagar = null
      await update($, citadas, l => l.filter(c => c.id !== id))
      await gravarNotas($, remover(await lerNotas($), id))
    }

    // Prévia do estilo do balão: troca fundo e borda e vê na hora, sem enviar nada.
    const estilo = await lerEstilo($)
    const mudarEstilo = async (parte: Partial<Estilo>) => {
      await $.store.set(ESTILO, { ...estilo, ...parte })
      $.ui.invalidate('ui.render') // redesenha a prévia e os balões da conversa
    }
    // Sem notas, a prévia usa um trecho de exemplo (o Settings da barra abre o estilo mesmo assim).
    const exemplo = notas.at(-1)?.texto ?? 'A passage you quoted from the conversation'
    const amostra = [{ id: 'amostra', texto: linhaCurta(exemplo, 120), resposta: 'Your reply to it' }]
    const secaoEstilo = (
      <Box flexDirection="column" rowGap={1}>
        <Button
          key="estilo"
          label={mostrarEstilo ? 'Quote style ▾' : 'Quote style ▸'}
          onPress={() => {
            mostrarEstilo = !mostrarEstilo
            $.ui.invalidate('ui.render')
          }}
        />
        {mostrarEstilo && (
          <Box flexDirection="column" rowGap={1}>
            {FILEIRAS.filter(f => !(f.campo === 'borda' && estilo.forma === 'nenhuma')).map(f =>
              fileira($, e, e.props.bodyColumns, f, estilo, mudarEstilo),
            )}
            {balao({ Box, Text }, amostra, balaoDoMod({ Box, Text }, 'Your message'), estilo, e.surface)}
          </Box>
        )}
      </Box>
    )

    if (notas.length === 0) {
      return (
        <Box flexDirection="column" rowGap={1}>
          {secaoEstilo}
          <Text dimColor>
            No notes yet. Select a passage in the conversation, right-click it and pick Save to notes, or type /nota.
          </Text>
        </Box>
      )
    }

    // A mais nova em cima.
    return (
      <Box flexDirection="column" rowGap={1}>
        {secaoEstilo}
        <Text dimColor>{notas.length === 1 ? '1 note' : `${notas.length} notes`}</Text>
        {[...notas].reverse().map(n => (
          <Box key={`nota-${n.id}`} flexDirection="column">
            <Text dimColor>{dataCurta(n.quando)}</Text>
            <Text>{resumo(n.texto)}</Text>
            <Box flexDirection="row" columnGap={1} flexWrap="wrap">
              <Button
                key={`citar-${n.id}`}
                label={ids.has(n.id) ? 'Quoted ✓' : 'Quote'}
                onPress={() => alternarCitada($, n)}
              />
              <Button
                key={`copiar-${n.id}`}
                label="Copy"
                onPress={async press => {
                  const r = await $.ui.copy({ text: n.texto, surface: press.surface })
                  $.ui.toast(r.isCopied ? 'Copied' : 'Could not copy')
                }}
              />
              <Button
                key={`apagar-${n.id}`}
                label={aApagar === n.id ? 'Delete? Press again' : 'Delete'}
                onPress={() => apagar(n.id)}
              />
            </Box>
          </Box>
        ))}
      </Box>
    )
  })

  // Uma fileira de cores (Client) mandou o que foi clicado: grava no estilo.
  on('ui.message', async ($, e, next) => {
    const msg = e.data as { campo?: unknown; valor?: unknown } | null
    const f = FILEIRAS.find(x => x.campo === msg?.campo)
    if (f && f.opcoes.some(o => o.valor === msg?.valor)) {
      await $.store.set(ESTILO, { ...(await lerEstilo($)), [f.campo]: msg!.valor })
      $.ui.invalidate('ui.render') // redesenha a prévia e os balões da conversa
    }
    return next(e)
  })

  // O Client falhou nesta superfície: as fileiras voltam a ser botões de texto.
  on('ui.fault', ($, e, next) => {
    paletaFalhou = true
    $.ui.invalidate('ui.render')
    return next(e)
  })
}
