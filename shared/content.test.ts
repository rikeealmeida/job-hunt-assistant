import { describe, it, expect } from 'vitest'
import { forbiddenHits } from './content.ts'

describe('forbiddenHits', () => {
  it('flags whole-word pattern giveaways', () => {
    expect(forbiddenHits('Guarde num Map o que já viu?', 'hashmap')).toEqual(['map'])
    expect(forbiddenHits('Use uma pilha.', 'stack')).toEqual(['pilha'])
    expect(forbiddenHits('Isso é DP clássico', 'dp')).toEqual(['dp'])
  })
  it('ignores words that only contain the term', () => {
    expect(forbiddenHits('Como mapear cada valor?', 'hashmap')).toEqual([])
    expect(forbiddenHits('Qual o tamanho da entrada?', 'heap')).toEqual([])
    expect(forbiddenHits('O que já foi visto antes?', 'dp')).toEqual([])
  })
})
