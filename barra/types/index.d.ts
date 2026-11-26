// O combinado entre a barra e os mods. Ele é aberto: um mod de qualquer pessoa entra
// na linha seguindo estas regras, sem a barra saber o nome dele. Cada mod repete no
// próprio contrato a parte que usa, e os mods não dependem uns dos outros.
//
//   - <mod>.barraIcone: o ícone que o mod publica, no estado do próprio mod. A barra
//     ouve qualquer escrita com essa chave (de qualquer plugin) e põe o ícone na
//     linha. Só precisa estar declarado no PluginState do mod. A barra confere o
//     ícone: sem `rotulo` (texto não vazio) o mod sai da linha, o rótulo é cortado em
//     12 caracteres, e campo com tipo errado volta ao padrão. null tira o ícone. Um
//     `svg` torto é ignorado (fica o `rotulo`).
//   - barra.presente: a barra está carregada nesta conversa. Com ela, o mod tira o
//     ícone da linha dele. Se a barra entrar depois do mod, o mod publica de novo o
//     ícone quando `presente` muda.
//   - barra.aberto: o mod cuja linha aparece embaixo da linha de ícones; um só por
//     vez. A linha de um mod que publicou ícone só aparece enquanto ele está aberto.
//   - barra.clique: a barra pede a um mod para abrir, fechar ou mostrar as
//     configurações; o mod ouve esse state.set e faz o que é dele.
//   - `pedido` do ícone: o mod o sobe quando quer ficar aberto sozinho (o notas, ao
//     ganhar uma citação), e a barra o abre e fecha o que estava.
//   - Não troque o ícone dentro da resposta a barra.clique: o app pula os hooks da
//     barra numa cadeia que ela mesma começou, e ela não veria a troca. Para mudar o
//     ícone por causa de um clique, escreva depois (num $.clock.after, por exemplo).
//   - O ⚙ no fim da linha abre o painel da barra: a ordem dos ícones, quais
//     aparecem, e o botão de configurações de cada mod que publicou `config: true`.

/** O ícone que um mod publica para a linha de cima da barra. */
export type BarraIcone = {
  rotulo: string
  /** Desligado ou vazio: a barra o desenha apagado. */
  apagado: boolean
  /** Sobe quando o mod pede para ficar aberto (a barra fecha o que estava). */
  pedido: number
  /** O nome do mod no painel da barra; sem ele, o nome do plugin. */
  nome?: string
  /** O mod tem configurações: o painel da barra mostra um botão que pede para abri-las. */
  config?: boolean
  /**
   * O desenho do ícone, um documento SVG (`<svg ...>...</svg>`, até 16000 caracteres).
   * Só o app desktop desenha SVG; no terminal (ou se o SVG vier torto) vale o
   * `rotulo`, que também é o nome do ícone para leitor de tela. Apagado, a barra o
   * desenha mais fraco. Para seguir o tema do app, use `@media (prefers-color-scheme: dark)`
   * num `<style>` dentro do SVG.
   */
  svg?: string
  /** Um texto curto (até 6 caracteres) ao lado do desenho, como uma contagem; só com `svg`. */
  legenda?: string
}
/**
 * Um pedido da barra a um mod. `motivo` diz por quê: a pessoa clicou no ícone
 * (`clique`), outro mod abriu no lugar dele (`troca`; `abrir` é false), ou a pessoa
 * pediu as configurações dele no painel da barra (`config`; `abrir` é true).
 */
export type BarraClique = { mod: string; n: number; abrir: boolean; motivo: 'clique' | 'troca' | 'config' }
/** O que a pessoa escolheu no painel da barra (vale para todas as conversas). */
export type BarraPreferencias = { ordem: string[]; escondidos: string[] }

declare module 'claude-code' {
  interface PluginState {
    barra: {
      presente: boolean
      aberto: string | null
      clique: BarraClique | null
      /** Os ícones que chegaram, por plugin. */
      mods: Record<string, BarraIcone>
      preferencias: BarraPreferencias
    }
    voz: { barraIcone: BarraIcone | null }
    notas: { barraIcone: BarraIcone | null }
  }
}
