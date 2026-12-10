# Conteúdo de estudo

Tudo aqui é lido pelo app em tempo real. Valide sempre com:

```bash
pnpm validate          # schemas + roda as soluções de referência (TS, Dart e C#) contra todos os testes
pnpm validate problems/two-sum   # só um problema (prefixo do caminho)
```

## Idiomas
- Aulas, dicas, pistas, explicações e orientações: **português** (termos técnicos em inglês).
- Enunciados de problemas, de reconhecimento e de System Design, e perguntas comportamentais: **inglês** (como numa entrevista real).
- Texto próprio, nunca copiado do LeetCode. Problemas clássicos são permitidos, desde que escritos com suas palavras.

## IDs de padrões (fixos)
`hashmap`, `two-pointers`, `sliding-window`, `binary-search`, `stack`, `dfs`, `bfs`, `backtracking`, `heap`, `intervals`, `graphs`, `dp`

## `patterns/<id>/meta.json` + `patterns/<id>/lesson.md`
```jsonc
{
  "id": "sliding-window",
  "title": "Sliding Window",
  "order": 3,                  // ordem na trilha (1..12)
  "core": true,                // um dos 6 do vídeo: hashmap, two-pointers, sliding-window, dfs, bfs, backtracking
  "summary": "Uma frase.",
  "clues": ["subarray/substring **contíguo**", "maior/menor janela que satisfaz X", "..."], // pistas no enunciado (4-7)
  "template": { "ts": "...", "dart": "...", "cs": "..." },   // template genérico comentado (C#: métodos dentro de uma classe, PascalCase)
  "bigO": "O(n) tempo, O(k) espaço",
  "bigOWhy": "Cada elemento entra e sai da janela no máximo uma vez.",
  "quiz": [ { "q": "...", "options": ["a","b","c","d"], "answer": 1, "why": "..." } ],  // exatamente 3
  "trace": {                   // OPCIONAL: animação passo a passo em array
    "title": "Maior soma de janela k=3",
    "array": [2, 1, 5, 1, 3, 2],
    "steps": [ { "pointers": { "L": 0, "R": 2 }, "range": [0, 2], "note": "janela inicial soma=8" } ]
  }
}
```
`lesson.md`: ~400-900 palavras. Seções: `## Intuição`, `## Quando usar`, `## Como funciona` (passo a passo), `## Armadilhas comuns`, `## Variações`, e `## Na entrevista` (como verbalizar a escolha em inglês: 2-3 frases-modelo).

## `recognition/<pattern>.json`
Array com ≥ 10 itens por padrão:
```json
{ "id": "sw-01", "pattern": "sliding-window", "prompt": "Given an array of integers and k, return the maximum sum of any contiguous subarray of size k.", "clue": "\"subarray contíguo de tamanho k\" → janela de tamanho fixo." }
```
O `prompt` é um enunciado curto (1-3 frases, em inglês), realista. Inclua alguns itens "pegadinha", que parecem de um padrão mas são de outro. O `clue` explica qual frase denuncia o padrão.

## `complexity.json`
Array (≥ 30) de trechos para o drill "Qual a complexidade?":
```json
{ "id": "cx-01", "lang": "ts", "code": "...", "answer": "O(n log n)", "options": ["O(n)", "O(n log n)", "O(n²)", "O(log n)"], "why": "..." }
```
`answer` precisa estar em `options` (4 opções). Use `²` e `log`. Misture `ts`, `dart` e `cs`, e tempo e espaço (se for espaço, diga no código: comentário `// space?`).

## `problems/<id>.json`
Ver o tipo `Problem` em `shared/types.ts`. Regras:
- Tipos neutros nos parâmetros/retorno: `int`, `double`, `bool`, `string`, com `[]` para listas (aninhadas ok: `int[][]`, `string[][]`) e `?` para anulável. **Não há** árvores/listas ligadas: use arrays, grids (`string[][]` ou `int[][]`) e grafos como lista de arestas (`int[][]`) + `n`.
- `compare`: `exact` | `unordered` (ordem do nível de cima não importa) | `unorderedDeep` (nenhum nível importa: subsets, combinações) | `float`.
- `tests`: ≥ 8, com ≥ 3 `"hidden": true`, incluindo bordas (vazio, 1 elemento, duplicatas, negativos, grande).
- `hints`: 3 strings em PT: [qual padrão e por quê, estratégia/estrutura de dados, pseudocódigo].
- `solutions.cs`: classe `public class Solution` com o método público de instância `fn.name` em **PascalCase** (`twoSum` → `TwoSum`) e os tipos C# (`int[]`, `int[][]`, `string[]`, `int?`...). Já existem `global using` para `System`, `System.Collections.Generic`, `System.Linq`, `System.Text` e `System.Numerics`: não escreva `using`. Pode ter métodos e classes auxiliares.
- `plan` (gabarito do roteiro "planeje antes de codar"): para cada pergunta (`input`, `ask`, `complexity`, `pattern`), `{ "accept": [...], "nudge": "..." }`.
  - `input`: opções de `PLAN_INPUT` em `shared/content.ts` (`array`, `sorted-array`, `string`, `string-array`, `grid`, `graph`, `intervals`, `number`).
  - `ask`: opções de `PLAN_ASK` (`pair`, `contiguous`, `combinations`, `path`, `top-k`, `count-exists`, `optimal`, `build`).
  - `complexity`: complexidade de tempo **ótima** esperada, de `PLAN_COMPLEXITY` (`O(log n)`, `O(n)`, `O(n log n)`, `O(n²)`, `O(2^n)`).
  - `pattern`: IDs de padrão; tem que incluir o `pattern` do problema e pode aceitar alternativas legítimas.
  - Em `accept`, ponha tudo que for defensável (ex.: um array que **pode** ser ordenado não é `sorted-array`; um grid de `"1"/"0"` é `grid`).
  - `nudge` é uma **pergunta de volta** em PT, mostrada quando ele erra aquela pergunta: faz reler o enunciado, sem entregar a resposta nem nomear a estrutura.
- `socratic`: exatamente 3 perguntas em PT, na ordem [entrada, o que pedem, restrição/complexidade]. Fazem pensar, sem nomear o padrão nem a estrutura de dados. O validador recusa termos de `FORBIDDEN_TERMS` (ex.: "map", "pilha", "janela", "dp", "fila").
- `solutions.ts` e `solutions.dart`: solução ótima, idiomática e comentada, com a função exatamente com o nome e a assinatura de `fn`. Ex. Dart: `List<int> twoSum(List<int> nums, int target) { ... }`. Em TS **sem** `export`.
- `statement`: Markdown em inglês. `examples` com input/output legíveis. `bigO` + `bigOWhy` (PT).
- Nome do arquivo = `id` (kebab-case).

## `system-design/<id>.json` e `system-design/fundamentals/<id>.md`
```jsonc
{
  "id": "offline-first-sales-app",
  "track": "mobile",           // mobile | backend
  "title": "Design an offline-first sales app",
  "difficulty": "medium",
  "prompt": "Markdown em inglês: o cenário como o entrevistador diria.",
  "steps": {                   // orientação em PT, por etapa do roteiro de 45 min
    "requirements": "Perguntas que você deveria fazer...",
    "estimates": "...", "api": "...", "data": "...", "diagram": "...", "bottlenecks": "..."
  },
  "keyPoints": ["o que um candidato Sênior não pode esquecer", "..."],
  "followUps": ["perguntas típicas de follow-up do entrevistador (EN)"]
}
```
Fundamentos: Markdown com frontmatter `---\ntitle: ...\norder: N\n---` (PT, ~400-800 palavras cada, com um diagrama em texto/mermaid quando ajudar).

## `behavioral.json`
```json
{ "id": "bh-01", "theme": "leadership", "question": "Tell me about a time you mentored a junior developer.", "evaluates": "O que o entrevistador avalia (PT)", "resumeHook": "Que tipo de experiência do seu currículo usar (PT)", "tips": ["..."] }
```
