/** Uma nota citada que ainda não foi enviada, com a resposta da pessoa a ela, se houver. */
export type Citada = { id: string; texto: string; resposta?: string }

/**
 * O ícone que este mod publica para a linha de cima da barra (mod barra, opcional):
 * `pedido` sobe quando o mod quer ficar aberto; `nome` e `config` são para o painel
 * da barra (este mod tem configurações, e o painel mostra o botão que as abre).
 */
export type BarraIcone = { rotulo: string; apagado: boolean; pedido: number; nome?: string; config?: boolean; svg?: string; legenda?: string }
/**
 * Um pedido da barra: abrir ou fechar este mod, ou mostrar as configurações dele.
 * `motivo`: a pessoa clicou no ícone, outro mod abriu no lugar, ou a pessoa pediu as
 * configurações no painel da barra.
 */
export type BarraClique = { mod: string; n: number; abrir: boolean; motivo: 'clique' | 'troca' | 'config' }

declare module 'claude-code' {
  interface PluginState {
    /** Da barra (outro mod): este mod ouve `presente` e `clique`. */
    barra: { presente: boolean; aberto: string | null; clique: BarraClique | null }
    notas: {
      /** O ícone para a linha de cima da barra, quando ela está carregada. */
      barraIcone: BarraIcone | null
      /**
       * As notas citadas (Quote) nesta conversa, esperando a próxima mensagem:
       * aparecem acima da caixa de mensagem e entram nela quando a pessoa envia.
       */
      citadas: Shaped<Citada[]>
    }
  }
}
