import { describe, it, expect } from 'vitest'
import { stackTerms, siteTerms, cityPaths } from './queries.ts'

const w = (stackWeights: Record<string, number | string>) => ({ stackWeights })

describe('stackTerms: a stack configurada vira os termos de busca', () => {
  it('usa só as tecnologias com peso, das mais importantes para as menos', () => {
    expect(stackTerms(w({ _comment: 'x', Python: 6, Django: 10, Go: 0, PostgreSQL: 4 }))).toEqual(['Django', 'Python', 'PostgreSQL'])
  })
  it('empate mantém a ordem do arquivo', () => {
    expect(stackTerms(w({ React: 10, TypeScript: 10, Node: 6 }))).toEqual(['React', 'TypeScript', 'Node'])
  })
  it('limita a quantidade (cada termo é uma requisição por site)', () => {
    expect(stackTerms(w({ A: 9, B: 8, C: 7, D: 6, E: 5, F: 4 }), 3)).toEqual(['A', 'B', 'C'])
  })
  it('com Flutter, Dart não vira busca à parte', () => {
    expect(stackTerms(w({ Flutter: 8, Dart: 8, Kotlin: 3 }))).toEqual(['Flutter', 'Kotlin'])
  })
  it('sem nenhuma tecnologia com peso, não há termos', () => {
    expect(stackTerms(w({ React: 0 }))).toEqual([])
  })
})

describe('siteTerms: cada site escreve a tecnologia do seu jeito', () => {
  it('Catho', () => {
    expect(siteTerms('catho', ['.NET', 'C#', 'Node', 'Ruby on Rails', 'Python'])).toEqual(['dotnet', 'c-sharp', 'node-js', 'ruby-on-rails', 'python'])
  })
  it('Arc.dev junta o que cai no mesmo endereço', () => {
    expect(siteTerms('arc', ['React', 'Node', '.NET', 'C#', 'Go', 'Python'])).toEqual(['reactjs', 'nodejs', 'c-sharp', 'golang', 'python'])
  })
  it('InfoJobs e Sólides', () => {
    expect(siteTerms('infojobs', ['.NET', 'React Native', 'Python'])).toEqual(['desenvolvedor-.net', 'react-native', 'python'])
    expect(siteTerms('solides', ['.NET', 'React Native'])).toEqual(['.net', 'react-native'])
  })
  it('Remotive e Remote Rocketship buscam o texto', () => {
    expect(siteTerms('remotive', ['.NET', 'Node', 'React Native'])).toEqual(['.net', 'node', 'react native'])
    expect(siteTerms('rocketship', ['C#', 'Vue'])).toEqual(['c#', 'vue'])
  })
  it('tira acentos e símbolos que quebram o endereço', () => {
    expect(siteTerms('catho', ['Análise de Dados', 'C++'])).toEqual(['analise-de-dados', 'c-plus-plus'])
  })
})

describe('cityPaths: busca na cidade da pessoa', () => {
  it('com cidade e UF, monta o caminho de Catho e InfoJobs', () => {
    expect(cityPaths({ name: 'São José dos Campos', state: 'sp' })).toEqual({
      catho: 'desenvolvedor/sao-jose-dos-campos-sp', infojobs: 'desenvolvedor-em-sao-jose-dos-campos,-sp',
    })
  })
  it('sem UF ou sem cidade, não busca por cidade', () => {
    expect(cityPaths({ name: 'Recife' })).toBeNull()
    expect(cityPaths({ name: '', state: 'PE' })).toBeNull()
    expect(cityPaths(undefined)).toBeNull()
  })
})
