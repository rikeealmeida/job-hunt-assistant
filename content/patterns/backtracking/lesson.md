## Intuição

Imagine montar todas as senhas possíveis num cadeado de 3 rodas. Você fixa a primeira roda, depois a segunda, depois a terceira, anota a senha, **volta** uma roda, troca o valor e continua. Isso é backtracking: uma **árvore de decisões** percorrida em profundidade (DFS) em que cada nível é uma escolha. Ao voltar de um ramo você **desfaz** a escolha para testar a próxima.

O mantra é **choose → explore → unchoose**. Há também a **poda**: se uma escolha parcial já viola as regras (a soma passou do alvo, duas rainhas se atacam), você corta aquele ramo inteiro sem explorá-lo.

## Quando usar

As pistas costumam ser bem explícitas:

- **"Return all ..."**: all subsets, all permutations, all combinations, all palindrome partitions, all valid parentheses. Se a saída é uma **lista de configurações**, você vai enumerar.
- **Restrições de construção**: N-Queens, Sudoku, word search no grid, "letter combinations of a phone number".
- **n pequeno**: n ≤ 10 sugere permutações (10! ≈ 3,6M); n ≤ 20 sugere subsets (2²⁰ ≈ 1M). O limite das constraints é um aviso de que exponencial é aceitável.
- **Regras de reuso**: "each element used once", "can be chosen unlimited times", "solution set must not contain duplicates". Essas frases definem como você avança o índice e se precisa pular duplicatas.

**Contra-pista importante**: se o enunciado pede **quantas** maneiras ou **o mínimo/máximo** (e não a lista), procure subproblemas repetidos, porque provavelmente é **DP**. Backtracking contando um por um costuma dar TLE.

## Como funciona

1. Defina o **estado**: o `path` (escolhas feitas até agora) e o que falta (`start`, `remaining`, `used[]`).
2. **Caso base**: se o estado é uma solução completa, salve uma **cópia** de `path` e retorne.
3. **Para cada escolha possível** a partir do estado:
   - **Pode** se a escolha é inválida (com input ordenado, muitas vezes dá para usar `break`).
   - **Choose**: `path.push(x)` e atualize o estado (`used[i] = true`).
   - **Explore**: chame a recursão.
   - **Unchoose**: `path.pop()` e reverta o estado (`used[i] = false`).

Como o laço muda entre as famílias:

| Problema | Loop | Próxima chamada | Quando salvar |
|---|---|---|---|
| Subsets | `i = start..n-1` | `i + 1` | em toda chamada |
| Combinations (tamanho k) | `i = start..n-1` | `i + 1` | `path.length === k` |
| Combination sum (reuso) | `i = start..n-1` | `i` | `remaining === 0` |
| Permutations | `i = 0..n-1`, pula `used[i]` | — | `path.length === n` |

**Duplicatas no input**: ordene e use `if (i > start && a[i] === a[i-1]) continue`. Isso pula o valor repetido **no mesmo nível** da árvore e ainda permite usá-lo em níveis mais profundos.

## Armadilhas comuns

- **Salvar a referência de `path`** em vez de uma cópia. Todas as soluções acabam iguais (vazias).
- **Esquecer o unchoose**, ou desfazer só metade do estado (tirou do `path` mas não voltou `used[i]`).
- **Usar `start` em permutações**: permutação considera ordem, então o loop começa em 0 e usa `used[]`.
- **Pular duplicatas com `i > 0`** em vez de `i > start`, o que corta soluções válidas.
- **Não podar** quando dava: ordenar e usar `break` quando `a[i] > remaining` economiza muito.
- **Confundir com DP**: se a pergunta é só "quantos", memoize ou monte uma tabela.

## Variações

- **Subsets / power set**, inclusive com duplicatas (subsets II).
- **Permutations**, inclusive com duplicatas (ordene e pule quando `a[i] === a[i-1] && !used[i-1]`).
- **Combination sum** (com e sem reuso).
- **Backtracking em grid**: word search, que marca a célula como visitada antes de recursar e desmarca depois.
- **Problemas de restrição**: N-Queens (conjuntos de colunas e diagonais ocupadas), Sudoku.
- **Partições**: palindrome partitioning, restore IP addresses. A escolha é "onde cortar".

## Na entrevista

- *"The problem asks for all valid combinations, so I need to enumerate them. I'll use backtracking: choose an element, recurse, then undo the choice."*
- *"Since n is at most 15, an exponential O(2ⁿ · n) solution is acceptable. The output itself can be that large."*
- *"I'll sort first so I can prune with a break once the candidate exceeds the remaining sum, and skip duplicates at the same recursion level."*
