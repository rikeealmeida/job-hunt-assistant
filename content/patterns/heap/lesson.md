## Intuição

Pense na fila de um pronto-socorro: não importa quem chegou primeiro, quem sai é o **mais urgente**. Uma heap (priority queue) é essa fila. Ela não mantém tudo ordenado (isso custaria caro), só garante que o **topo é sempre o mínimo** (min-heap) ou o máximo (max-heap). Por baixo é uma árvore binária completa guardada num array: o pai de `i` é `(i-1)/2` e os filhos são `2i+1` e `2i+2`.

- `peek`: O(1)
- `push`/`pop`: O(log n) (o elemento sobe ou desce no máximo pela altura da árvore)
- Construir a partir de um array (heapify): O(n)

## Quando usar

As pistas no enunciado:

- **Top-K**: "k largest", "k most frequent words", "k closest points to origin". Quando aparece um **k** e a ideia de "os melhores", pense em heap de tamanho k.
- **"Kth largest"**, principalmente num **stream** (os elementos chegam um por vez e você responde a cada inserção).
- **Merge k sorted**: listas, arrays ou logs ordenados que precisam virar um só. A heap guarda a "cabeça" de cada lista.
- **Mediana em stream**: duas heaps.
- **"Sempre o próximo mais barato/cedo"**: agendamento de tarefas, salas de reunião (min-heap de horários de término), Dijkstra, "connect ropes with minimum cost".

**Contra-pista**: se você precisa do k-ésimo **uma única vez** e o array é fixo, ordenar (O(n log n)) pode bastar, e Quickselect dá O(n) na média. Mencione as alternativas e escolha a heap quando houver stream ou k ≪ n.

## Como funciona

**Top-K maiores**, a peça mais cobrada:

1. Crie uma **min-heap** vazia. (Parece contraintuitivo: para os maiores, use min-heap.)
2. Para cada elemento: `push`. Se o tamanho passou de k, `pop` (sai o menor).
3. No fim, a heap contém exatamente os k maiores, e o topo é o k-ésimo maior.

O porquê: o topo da min-heap é o "pior entre os melhores". Qualquer elemento menor que ele nunca vai entrar no Top-K.

**Merge k sorted**:

1. Coloque o primeiro elemento de cada lista na min-heap como `(valor, lista, índice)`.
2. Faça `pop` do menor, adicione-o à saída e dê `push` no próximo elemento da mesma lista.
3. Repita até a heap esvaziar.

**Mediana em stream**:

1. `low` = max-heap (metade menor) e `high` = min-heap (metade maior).
2. Insira em `low`, mova o topo de `low` para `high` e, se `high` ficar maior que `low`, mova o topo de volta.
3. A mediana é o topo de `low` (tamanho ímpar) ou a média dos dois topos.

## Armadilhas comuns

- **Não existe heap nativa em JS/TS nem no core do Dart.** Em entrevista, pergunte se pode assumir uma `PriorityQueue` ou escreva a MinHeap do template (vale treinar até sair em 5 minutos). Em Dart, `HeapPriorityQueue` vem do `package:collection`.
- **Heap errada para Top-K**: max-heap com todos os elementos funciona, mas gasta O(n) de memória e não é o que o entrevistador espera ouvir.
- **`array.sort()` sem comparador em JS** ordena como string: `[10, 9, 1].sort()` dá `[1, 10, 9]`.
- **Comparador por subtração com números enormes** pode estourar em outras linguagens. Em JS é seguro para inteiros normais.
- **Achar que a heap está ordenada**: iterar sobre o array interno **não** dá ordem. Só `pop` repetido dá.
- **Top-K por frequência**: primeiro conte com hashmap, depois use a heap sobre os pares `(palavra, freq)`.

## Variações

- **Top-K frequent**: hashmap + heap de tamanho k. Bucket sort dá O(n).
- **K closest points**: max-heap de tamanho k pela distância (descarte o mais distante).
- **Merge k sorted lists/arrays**, smallest range covering k lists.
- **Two heaps**: mediana em stream, sliding window median.
- **Scheduling**: meeting rooms II (min-heap de términos), task scheduler, CPU scheduling.
- **Dijkstra**: BFS com min-heap por distância para grafos ponderados.

## Na entrevista

- *"Since I only need the top k elements, I'll keep a min-heap of size k. The root is the smallest of the current top k, so anything smaller can be discarded. That's O(n log k) time and O(k) space."*
- *"To merge k sorted lists, I'll keep the current head of each list in a min-heap, so each extraction costs O(log k)."*
- *"JavaScript doesn't have a built-in priority queue. Can I assume one exists, or would you like me to implement a small binary heap?"*
