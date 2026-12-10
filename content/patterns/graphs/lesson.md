## Intuição

Muitos problemas são grafos disfarçados. "Cursos com pré-requisitos", "contas de e-mail que pertencem à mesma pessoa", "equações a/b = 2", "cidades conectadas por estradas". O passo que destrava é **perceber que existem entidades (nós) e relações (arestas)**. Depois disso, três ferramentas resolvem a maioria dos casos de entrevista:

- **Topological sort (Kahn)**: ordena nós respeitando dependências. Só existe se **não houver ciclo**.
- **Union-Find (DSU)**: responde "x e y estão no mesmo grupo?" e junta grupos em tempo quase constante.
- **Detecção de ciclo**: DFS de 3 cores (direcionado) ou Union-Find (não direcionado).

Antes de tudo vem a **lista de adjacência**: `adj[u] = [vizinhos]`. Ela é construída em O(V + E) a partir da lista de arestas, que é como o grafo quase sempre vem.

## Quando usar

Pistas no enunciado:

- **"prerequisites", "depends on", "must come before", "build order", "alien dictionary"** → **topological sort**. Se a pergunta for "dá para terminar tudo?", ela é na verdade "tem ciclo?".
- **"connected components", "number of provinces/islands/groups", "are they connected?", "merge accounts"** → **Union-Find** ou DFS/BFS. Prefira Union-Find quando as **arestas chegam aos poucos** ou quando você precisa juntar conjuntos dinamicamente.
- **"redundant connection"**, "which edge creates a cycle?", **"valid tree"** → Union-Find: a aresta que liga dois nós já no mesmo conjunto fecha um ciclo.
- Entrada no formato **`n` + lista de pares**: quase sempre grafo.

Para **menor caminho** sem peso use BFS (padrão próprio). Com pesos use Dijkstra (BFS + heap).

## Como funciona

**Kahn (topological sort via BFS):**

1. Monte `adj` e `indegree[v]` (quantas arestas chegam em v).
2. Enfileire todos os nós com `indegree === 0` (sem dependências).
3. Tire `u` da fila, adicione-o à ordem e, para cada vizinho `v`, faça `indegree[v]--`. Se chegou a 0, enfileire.
4. Se `order.length < n`, há ciclo: alguns nós nunca ficaram livres.

**Union-Find:**

1. `parent[i] = i` (cada nó é seu próprio conjunto).
2. `find(x)` sobe até a raiz, achatando o caminho (**path compression**).
3. `union(a, b)` liga a raiz menor na maior (**union by size/rank**) e retorna `false` se já tinham a mesma raiz.
4. Um contador `components`, decrementado a cada union bem-sucedido, dá o número de grupos.

**Ciclo em grafo direcionado (DFS 3 cores):** estado 0 = novo, 1 = no caminho atual, 2 = finalizado. Encontrar um vizinho em estado 1 significa uma aresta de volta, ou seja, um ciclo. Em grafo **não direcionado**, use Union-Find ou DFS ignorando a aresta de volta para o pai.

## Armadilhas comuns

- **Direção da aresta invertida**: em "[a, b] = b antes de a", a aresta é **b → a**. Leia duas vezes e confira com o exemplo.
- **Esquecer nós isolados**: inicialize `adj` e `indegree` para todos os `n`, não só para os que aparecem nas arestas.
- **Visited booleano para ciclo em grafo direcionado**: gera falso positivo. Use 3 estados.
- **Union-Find sem path compression**: pode degenerar em O(n) por `find`.
- **Comparar `parent[a] === parent[b]`** em vez de `find(a) === find(b)`.
- **Recursão profunda** em DFS com V grande pode estourar a pilha. Mencione a versão iterativa.

## Variações

- **Course schedule I/II**: tem ciclo? qual a ordem?
- **Alien dictionary**: derive arestas comparando palavras adjacentes e depois faça o topo sort.
- **Number of provinces / connected components**: Union-Find ou DFS.
- **Redundant connection / graph valid tree**: Union-Find.
- **Accounts merge**: Union-Find sobre e-mails.
- **Minimum spanning tree (Kruskal)**: ordene as arestas por peso e use Union-Find para evitar ciclos.
- **Dijkstra**: menor caminho com pesos positivos (min-heap).

## Na entrevista

- *"This is really a directed graph where an edge b → a means b must come before a. Finding a valid order is a topological sort, and if Kahn's algorithm can't process every node, there's a cycle."*
- *"Since edges arrive one at a time and I only care about connectivity, I'll use Union-Find with path compression and union by size, which is effectively constant time per operation."*
- *"First I'll convert the edge list into an adjacency list, which is O(V + E), so the traversal is also O(V + E)."*
