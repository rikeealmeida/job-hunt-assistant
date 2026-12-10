## Intuição

Jogue uma pedra num lago: as ondas se espalham em círculos, primeiro tudo a 1 metro, depois tudo a 2 metros. O BFS faz exatamente isso num grafo. A partir da origem ele visita **todos** os vizinhos diretos (distância 1), depois todos os vizinhos deles (distância 2), e assim por diante. A estrutura que garante essa ordem é uma **fila (FIFO)**: o que entrou primeiro (mais perto) sai primeiro.

A consequência mais importante é que, quando todo passo custa o mesmo, **a primeira vez que o BFS alcança um nó já é pelo menor caminho**. É por isso que ele é *o* padrão de "shortest path" em grafos e grids sem peso.

## Quando usar

Leia o enunciado procurando estas pistas:

- **"minimum number of steps / moves / operations"**, "shortest path", "fewest transformations". Quando o problema pede o mínimo e cada passo custa 1, pense em BFS.
- **Grid** (matriz de células) em que você anda para cima, baixo, esquerda ou direita e quer chegar a algum lugar no menor número de passos.
- **"Level order"** em árvore: imprimir por nível, maior valor de cada nível, visão lateral da árvore (right side view).
- **Várias origens se espalhando ao mesmo tempo**: "rotting oranges", "fogo se espalha", "distância de cada célula até o 0/saída mais próximo". Isso é **multi-source BFS**.
- **Estados implícitos**: o grafo não é dado, mas cada "configuração" é um nó e cada operação válida é uma aresta. Exemplos: trocar uma letra por vez numa palavra, girar um dígito de um cadeado, mover peças de um quebra-cabeça.

**Contra-pistas**: se as arestas têm **pesos diferentes**, o BFS puro não serve (use Dijkstra, com heap). Se o problema pede "todos os caminhos" ou "existe algum caminho", DFS costuma ser mais simples.

## Como funciona

1. Coloque a origem (ou **todas** as origens, se for multi-source) na fila e marque como visitada.
2. Enquanto a fila não estiver vazia:
   1. Guarde `levelSize = queue.length`. Esses são exatamente os nós do nível atual.
   2. Tire `levelSize` nós. Para cada um, verifique se é o alvo e depois olhe os vizinhos válidos (dentro do grid, não é parede, não visitado).
   3. Cada vizinho novo é **marcado como visitado ao entrar** na fila.
   4. Terminado o nível, incremente `steps`.
3. Se a fila esvaziou sem achar o alvo, ele é inalcançável (retorne -1).

O laço de `levelSize` é o que te dá a distância sem precisar guardar `dist[]` para cada nó. Se preferir, guarde `(nó, distância)` na fila; dá no mesmo.

## Armadilhas comuns

- **Usar `array.shift()` em JS/TS**: é O(n) por chamada, o que pode deixar o BFS O(V²). Use um índice `head` ou uma deque. Em Dart use `Queue`/`ListQueue` (`removeFirst()` é O(1)).
- **Marcar visitado ao tirar da fila** em vez de ao colocar. O mesmo nó entra várias vezes e a fila explode.
- **Esquecer os limites do grid** (`r < 0 || r >= rows`...) ou testar a parede antes dos limites.
- **Multi-source feito errado**: rodar um BFS por fonte (O(k·V)) em vez de colocar todas na fila inicial.
- **Contar passos errado**: decida se a origem conta como passo 0 ou 1 e confira com o exemplo do enunciado.
- **Usar BFS com pesos**: com custos diferentes, a primeira chegada **não** é a mais barata.

## Variações

- **Level order em árvore**: mesma estrutura, sem `visited` (árvore não tem ciclo).
- **Multi-source BFS**: todas as fontes com distância 0. Responde "distância até a fonte mais próxima" para todas as células em O(R·C).
- **BFS em estados**: nós são strings/tuplas e o `visited` vira um `Set<string>`. Word ladder e open the lock são os clássicos.
- **Bidirectional BFS**: expande da origem e do destino ao mesmo tempo e para quando as fronteiras se encontram. Reduz muito o espaço explorado.
- **0-1 BFS**: arestas de peso 0 ou 1 com deque (peso 0 vai para a frente, peso 1 para o fim).
- **Kahn (ordenação topológica)**: é um BFS sobre graus de entrada. Veja o padrão de grafos.

## Na entrevista

Diga em voz alta por que escolheu BFS. Isso mostra que você reconheceu o padrão, e não que decorou a solução:

- *"Since every move has the same cost and we want the minimum number of moves, BFS guarantees that the first time we reach the target is via the shortest path."*
- *"All the rotten cells start spreading at the same time, so I'll seed the queue with every source and do a multi-source BFS, where each level is one minute."*
- *"Each cell is enqueued at most once because I mark it visited when I push it, so this runs in O(rows × cols) time and space."*
