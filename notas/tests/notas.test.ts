import { expect, test } from 'claude-code/testing'

import {
  BORDAS,
  ESTILO_PADRAO,
  MAX_NOTAS,
  adicionar,
  comCitacoes,
  coresDoEstilo,
  linhaCurta,
  remover,
  resumo,
  validarEstilo,
  validarNotas,
} from '../hooks/notas'
import type { Nota } from '../hooks/notas'

const nota = (id: string, texto = `trecho ${id}`): Nota => ({ id, texto, quando: 1 })

test('validarNotas: só notas bem formadas, sem id repetido', () => {
  expect(validarNotas(undefined)).toEqual([])
  expect(validarNotas('lixo')).toEqual([])
  const boa = nota('a')
  expect(validarNotas([boa, { id: 'b' }, 42, { ...nota('c'), texto: '  ' }, boa, nota('d')])).toEqual([boa, nota('d')])
  expect(validarNotas([{ ...nota('e'), origem: 7 }])).toEqual([])
})

test('adicionar: no fim, sem repetir o mesmo trecho em seguida, até MAX_NOTAS', () => {
  expect(adicionar([], nota('a', '  oi  '))).toEqual([{ ...nota('a'), texto: 'oi' }])
  expect(adicionar([nota('a', 'oi')], nota('b', 'oi'))).toEqual([nota('a', 'oi')])
  expect(adicionar([nota('a', 'oi')], nota('b', '   '))).toEqual([nota('a', 'oi')])
  const cheia = Array.from({ length: MAX_NOTAS }, (_, i) => nota(String(i)))
  const depois = adicionar(cheia, nota('nova'))
  expect(depois).toHaveLength(MAX_NOTAS)
  expect(depois[0]!.id).toBe('1')
  expect(depois.at(-1)!.id).toBe('nova')
})

test('remover, comCitacoes, linhaCurta e resumo', () => {
  expect(remover([nota('a'), nota('b')], 'a')).toEqual([nota('b')])
  // Como o Citar do app desktop: marcador, "> " em cada linha, linha em branco, a mensagem.
  expect(comCitacoes('Demonstrando', [{ texto: 'um\ndois' }])).toBe('<!-- reply 1 -->\n> um\n> dois\n\nDemonstrando')
  // Várias: o primeiro marcador leva o total; os seguintes vêm sem número (como o app manda).
  expect(comCitacoes('oi', [{ texto: 'a' }, { texto: 'b' }])).toBe('<!-- reply 2 -->\n> a\n\n<!-- reply -->\n> b\n\noi')
  expect(comCitacoes('oi', [])).toBe('oi')
  // A resposta vem logo depois do trecho dela; a caixa vazia não deixa sobra no fim.
  expect(comCitacoes('', [{ texto: 'a', resposta: ' r1 ' }, { texto: 'b' }, { texto: 'c', resposta: 'r3' }])).toBe(
    '<!-- reply 3 -->\n> a\n\nr1\n\n<!-- reply -->\n> b\n\n<!-- reply -->\n> c\n\nr3',
  )
  expect(comCitacoes('fim', [{ texto: 'a', resposta: 'r1' }])).toBe('<!-- reply 1 -->\n> a\n\nr1\n\nfim')
  expect(linhaCurta('  um\n  dois  ')).toBe('um dois')
  expect(linhaCurta('x'.repeat(100))).toHaveLength(60)
  expect(resumo('curto')).toBe('curto')
  const longo = resumo('x'.repeat(500))
  expect(longo).toHaveLength(280)
  expect(longo.endsWith('…')).toBe(true)
})

test('estilo do balão: o gravado, ou o padrão no que vier errado; as cores dele', () => {
  expect(validarEstilo(undefined)).toEqual(ESTILO_PADRAO)
  expect(validarEstilo({ fundo: 'azul', borda: 'roxa' })).toEqual({ fundo: 'azul', forma: 'caixa', borda: ESTILO_PADRAO.borda })
  // Gravado antes de existir a forma: fica a caixa, como era.
  expect(validarEstilo({ fundo: 'nenhum', borda: 'azul' })).toEqual({ fundo: 'nenhum', forma: 'caixa', borda: 'azul' })
  expect(validarEstilo({ forma: 'esquerda' }).forma).toBe('esquerda')
  expect(validarEstilo({ fundo: 'roxo' }).fundo).toBe('roxo')
  expect(coresDoEstilo({ fundo: 'verde', forma: 'caixa', borda: 'azul' }).resposta).toBe('rgba(80, 175, 115, 0.22)')
  expect(validarEstilo({ forma: 'diagonal' }).forma).toBe('caixa')
  expect(coresDoEstilo({ fundo: 'nenhum', forma: 'caixa', borda: 'cinza' })).toEqual({ corDaBorda: 'rgb(127, 127, 127)' })
  const azul = coresDoEstilo({ fundo: 'azul', forma: 'caixa', borda: 'laranja' })
  expect(azul.corDaBorda).toBe('claude') // o laranja da borda é o do tema do Claude
  expect(azul.trecho).toBe('rgba(90, 150, 220, 0.12)')
  expect(azul.resposta).toBe('rgba(90, 150, 220, 0.22)')
  // O cinza escuro: na borda, a cor do tema; no fundo, translúcido e mais forte, com
  // o trecho e a resposta em tons diferentes.
  const escuro = coresDoEstilo({ fundo: 'cinzaEscuro', forma: 'caixa', borda: 'cinzaEscuro' })
  expect(escuro).toEqual({ trecho: 'rgba(85, 85, 85, 0.3)', resposta: 'rgba(85, 85, 85, 0.55)', corDaBorda: 'promptBorder' })
  // O laranja do fundo é o do Claude, translúcido.
  expect(coresDoEstilo({ fundo: 'laranja', forma: 'caixa', borda: 'cinza' }).trecho).toBe('rgba(215, 119, 87, 0.12)')
})

test('borda: uma cor da paleta; as escolhas das versões anteriores não se perdem', () => {
  for (const cor of BORDAS) expect(validarEstilo({ borda: cor }).borda).toBe(cor)
  for (const antiga of ['suave', 'forte', 'maxima', 'subtle', 'inactive', 'text'])
    expect(validarEstilo({ borda: antiga }).borda).toBe('cinza')
  expect(validarEstilo({ borda: 'promptBorder' }).borda).toBe('cinzaEscuro')
  expect(validarEstilo({ borda: 'claude' }).borda).toBe('laranja')
  expect(validarEstilo({ borda: 'suggestion' }).borda).toBe('azul')
})
