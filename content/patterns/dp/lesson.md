## Intuição

DP é **recursão que não repete trabalho**. Escreva primeiro a solução força-bruta recursiva: "para decidir a casa i, ou eu pulo (e fico com o melhor até i-1) ou eu pego (e somo ao melhor até i-2)". Desenhe a árvore de chamadas e você vai ver `best(3)` sendo calculado várias vezes, `best(2)` mais vezes ainda. A recursão é exponencial **porque recalcula os mesmos subproblemas**. Guardando cada resposta, ela vira linear.

Duas propriedades indicam DP:

1. **Optimal substructure**: a resposta do problema é construída a partir das respostas de subproblemas menores.
2. **Overlapping subproblems**: os mesmos subproblemas aparecem muitas vezes. Sem isso é só divide and conquer (ex.: merge sort).

## Quando usar

Pistas no enunciado:

- **"How many ways ..."**: conte, não liste. (Listar todas é backtracking.)
- **"Minimum/maximum cost/profit/length"** quando há **escolhas** a cada passo e uma escolha local gulosa não garante o ótimo (ex.: coin change com moedas [1, 3, 4] e alvo 6: guloso dá 4+1+1, ótimo é 3+3).
- **"Can you ...?"** (true/false) combinando itens: partition equal subset sum, word break.
- **Pegar ou pular** com restrição: não adjacentes (house robber), capacidade (knapsack), soma alvo.
- **Duas sequências**: LCS, edit distance, "is subsequence" com contagem. Isso pede **DP 2D** com `dp[i][j]` sobre prefixos.
- **Grid andando só para direita/baixo**: unique paths, minimum path sum.
- **Constraints** como n ≤ 1000 (O(n²) ok) ou n·amount ≤ 10⁷ sugerem uma tabela.

## Como funciona

Siga a receita em 5 passos, e fale cada um em voz alta:

1. **Estado**: o que `dp[i]` (ou `dp[i][j]`) significa, **em palavras**. Ex.: "dp[i] = melhor soma usando as casas 0..i". Essa é a parte mais importante. Se o estado está bem definido, o resto sai.
2. **Recorrência**: como `dp[i]` depende de estados menores. Pense na **última decisão**: o que acontece com o item i?
3. **Casos base**: os menores estados, que não dependem de ninguém (`dp[0]`, string vazia, primeira linha do grid).
4. **Ordem de cálculo**: na tabulation, preencha de forma que as dependências já estejam prontas (i crescente; no 2D, linha por linha).
5. **Resposta**: `dp[n-1]`, `dp[m][n]`, ou o máximo da tabela.

**Memoization (top-down)**: escreva a recursão e adicione um cache (`Map` ou array). É o caminho mais curto partindo da força bruta, ótimo para começar na entrevista.

**Tabulation (bottom-up)**: um loop preenchendo a tabela. Não tem pilha de recursão e permite **otimizar espaço**: se `dp[i]` só usa `dp[i-1]` e `dp[i-2]`, guarde duas variáveis; se a linha `i` só usa a linha `i-1`, guarde duas linhas.

Um caminho seguro na entrevista: força bruta recursiva → apontar os subproblemas repetidos → memo → (se pedirem) tabulation com espaço otimizado.

## Armadilhas comuns

- **Estado mal definido**: "dp[i] = resposta até i" é vago. "Até i **incluindo obrigatoriamente** i" e "até i, podendo ou não usar i" levam a recorrências diferentes. Escreva a definição exata.
- **Off-by-one nos índices**: na DP 2D sobre strings, use tamanho `m+1 × n+1` com a linha/coluna 0 representando o prefixo vazio.
- **Casos base esquecidos** (array vazio, alvo 0, ways(0) = 1).
- **Inicializar com 0 quando deveria ser infinito** em problemas de mínimo (coin change: `dp[x] = Infinity`, e `-1` se continuar infinito no fim).
- **Ordem errada dos loops** no knapsack 0/1 com array 1D: a capacidade precisa ir **de trás para frente** para não reusar o item.
- **Chamar de DP algo que é guloso** (ou o contrário). Teste com um contraexemplo pequeno.
- **Memo com chave composta** mal feita em JS: use `` `${i},${j}` `` ou um array 2D, nunca um objeto/array como chave de `Map`.

## Variações

- **1D**: climbing stairs, house robber, min cost climbing stairs, decode ways, word break.
- **Coin change** (mínimo de moedas) e coin change II (número de combinações).
- **Knapsack 0/1** e partition equal subset sum.
- **LIS** (longest increasing subsequence): O(n²) com DP, O(n log n) com binary search.
- **2D sobre strings**: LCS, edit distance, longest palindromic subsequence.
- **2D em grid**: unique paths (com obstáculos), minimum path sum.

## Na entrevista

- *"The brute-force recursion branches on take-or-skip, which is exponential, but it keeps recomputing the same index, so these are overlapping subproblems. I'll memoize on i."*
- *"Let me define the state precisely: dp[i][j] is the length of the longest common subsequence of the first i characters of a and the first j characters of b."*
- *"Since each row only depends on the previous one, I can reduce the space from O(m·n) to O(n)."*
