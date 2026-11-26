import { expect, test } from 'claude-code/testing'

import { alternar, compactar, foraDaFaixa, mover, soltar, validarFaixa } from '../hooks/faixa'

const _ = null

test('validarFaixa: 6 vagas, livres onde não há bloco (R1.6, R1.7)', () => {
  expect(validarFaixa(undefined)).toEqual(['aqui', 'parar', _, _, _, _])
  expect(validarFaixa('parar')).toEqual(['aqui', 'parar', _, _, _, _])
  expect(validarFaixa([])).toEqual([_, _, _, _, _, _]) // a pessoa tirou tudo
  expect(validarFaixa([_, _])).toEqual([_, _, _, _, _, _])
  expect(validarFaixa(['velocidade', 42])).toEqual(['aqui', 'parar', _, _, _, _]) // só lixo
  // Desconhecido e repetido viram vaga livre; o resto fica onde estava.
  expect(validarFaixa(['voz', 'velocidade', 'voz', 'idioma'])).toEqual(['voz', _, _, 'idioma', _, _])
  expect(validarFaixa([_, _, _, 'parar'])).toEqual([_, _, _, 'parar', _, _])
  expect(validarFaixa(['aqui', 'todas', 'idioma', 'voz', 'amostra', 'parar', 'aqui'])).toHaveLength(6)
})

test('compactar tira só as vagas livres do fim', () => {
  expect(compactar(['aqui', _, _, 'parar', _, _])).toEqual(['aqui', _, _, 'parar'])
  expect(compactar([_, _, _, _, _, _])).toEqual([])
})

test('foraDaFaixa segue a ordem do catálogo', () => {
  expect(foraDaFaixa(['parar', _, 'aqui'])).toEqual(['todas', 'idioma', 'voz', 'amostra'])
})

test('soltar: vaga ↔ vaga, inclusive vaga livre (R3.2, R3.5)', () => {
  const f = ['aqui', 'idioma', 'voz'] as const
  expect(soltar(f, { area: 'faixa', i: 0 }, { area: 'faixa', i: 2 })).toEqual(['voz', 'idioma', 'aqui', _, _, _])
  expect(soltar(f, { area: 'faixa', i: 1 }, { area: 'faixa', i: 1 })).toEqual([...f, _, _, _]) // mesmo lugar
  // Vaga livre: o bloco vai exatamente para ela, e a de origem fica livre.
  expect(soltar(f, { area: 'faixa', i: 0 }, { area: 'faixa', i: 5 })).toEqual([_, 'idioma', 'voz', _, _, 'aqui'])
  expect(soltar(f, { area: 'faixa', i: 9 }, { area: 'faixa', i: 0 })).toEqual([...f, _, _, _]) // de inválido
  expect(soltar(f, { area: 'faixa', i: 3 }, { area: 'faixa', i: 0 })).toEqual([...f, _, _, _]) // de é vaga livre
})

test('soltar: vaga → fora deixa a vaga livre (R3.3)', () => {
  expect(soltar(['aqui', 'idioma', 'voz'], { area: 'faixa', i: 0 }, { area: 'fora', i: 0 })).toEqual([_, 'idioma', 'voz', _, _, _])
})

test('soltar: fora → vaga, ocupada ou livre (R3.4)', () => {
  // fora de ['aqui','parar'] = ['todas','idioma','voz','amostra']
  expect(soltar(['aqui', 'parar'], { area: 'fora', i: 1 }, { area: 'faixa', i: 0 })).toEqual(['idioma', 'parar', _, _, _, _])
  expect(soltar(['aqui', 'parar'], { area: 'fora', i: 1 }, { area: 'faixa', i: 4 })).toEqual(['aqui', 'parar', _, _, 'idioma', _])
  expect(soltar(['aqui'], { area: 'fora', i: 0 }, { area: 'fora', i: 2 })).toEqual(['aqui', _, _, _, _, _]) // fora → fora
})

test('plano B: alternar e mover (R3.8, R3.9)', () => {
  expect(alternar(['aqui', 'parar'], 'aqui')).toEqual([_, 'parar', _, _, _, _])
  expect(alternar([_, 'parar'], 'voz')).toEqual(['voz', 'parar', _, _, _, _]) // primeira vaga livre
  expect(alternar(['aqui', 'todas', 'idioma', 'voz', 'amostra', 'parar'], 'aqui')).toEqual([_, 'todas', 'idioma', 'voz', 'amostra', 'parar'])
  expect(mover(['aqui', 'voz', 'parar'], 'parar', -1)).toEqual(['aqui', 'parar', 'voz', _, _, _])
  expect(mover(['aqui', _, _, 'voz'], 'voz', -1)).toEqual(['voz', _, _, 'aqui', _, _]) // pula vagas livres
  expect(mover(['aqui', 'voz'], 'aqui', -1)).toEqual(['aqui', 'voz', _, _, _, _]) // na ponta
})
