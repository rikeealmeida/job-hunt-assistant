## Intuição

Uma stack modela situações em que **a coisa mais recente que ficou pendente é a primeira a ser resolvida** (LIFO). Ao ler "( [ {", o próximo fechamento precisa casar com o `{`, o último aberto. Ao navegar "/a/b/..", o `..` desfaz o último diretório. Sempre que o problema tem **aninhamento** ou **desfazer**, a pilha aparece.

A versão **monotônica** vai além: a pilha guarda elementos que **ainda esperam uma resposta**, sempre em ordem (crescente ou decrescente). Quando chega um elemento que "resolve" o topo, você desempilha e responde. Assim, problemas de "próximo maior/menor" que seriam O(n²) viram O(n).

## Quando usar

**Stack clássica:**
- **parênteses válidos**, tags HTML/XML balanceadas.
- **decodificar** strings aninhadas ("3[a2[c]]"), avaliar expressões, notação polonesa reversa.
- **simplificar caminhos**, backspace ("ab#c"), operações de undo.
- simular **colisões** (asteroides): o novo elemento interage com o último que sobrou.

**Monotonic stack:**
- **"next greater/smaller element"**, "quantos dias até esquentar", "preço do próximo dia com valor menor".
- **"maior retângulo no histograma"**, "água presa entre barras": cada barra precisa do primeiro menor/maior de cada lado.
- **"remova K dígitos para formar o menor número"**, "menor subsequência com letras distintas" (manter resultado lexicograficamente mínimo).

Se pedem o máximo/mínimo de uma **janela deslizante**, é um **deque** monotônico (sliding window + stack).

## Como funciona

**Clássica:** percorra a entrada; ao ver uma abertura, `push`; ao ver um fechamento, `pop` e confira se casa. No fim, a pilha tem que estar vazia.

**Monotônica (próximo maior):**
1. Pilha de **índices**, com valores decrescentes do fundo para o topo.
2. Para cada `i`: **enquanto** `nums[i]` for maior que o valor do topo, o topo achou seu próximo maior: `result[top] = nums[i]` e `pop`.
3. Empilhe `i`.
4. O que sobra na pilha não tem resposta (-1, 0 ou n, conforme o problema).

Para "próximo **menor**", inverta a comparação (pilha crescente). Para olhar à **esquerda**, a resposta de `i` é o topo depois de desempilhar.

## Armadilhas comuns

- **`pop` em pilha vazia**: sempre cheque antes, por exemplo num fechamento sem abertura (`")("`).
- **Esquecer de checar a pilha no fim**: `"(("` não tem erro durante o loop, mas é inválida.
- **Guardar valores em vez de índices**: muitas respostas precisam de distância (`i - top`) ou de largura (histograma).
- **Estrito vs. não estrito** (`<` vs. `<=`): com valores iguais, a escolha muda a resposta e pode contar algo duas vezes.
- **Achar que o while interno torna O(n²)**: cada índice sai da pilha uma vez só. Saiba explicar a análise amortizada.

## Variações

- **Min stack**: uma segunda pilha (ou pares) guardando o mínimo até cada nível, para `getMin` O(1).
- **Duas pilhas = fila** (implementar queue com stacks, O(1) amortizado).
- **Array circular**: percorra `2n` índices com `i % n`.
- **Sentinelas**: adicionar uma altura 0 no fim do histograma força o esvaziamento da pilha.

## Na entrevista

- *"Every closing bracket has to match the most recently opened one, which is exactly last-in-first-out, so I'll use a stack."*
- *"For next greater element I'll keep a monotonic decreasing stack of indices. When a bigger value arrives, it's the answer for everything smaller on top, so I pop and record it."*
- *"Each index is pushed and popped at most once, so even with the inner while loop it's O(n) time and O(n) space."*
