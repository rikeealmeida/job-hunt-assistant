## Intuição

DFS (busca em profundidade) é a forma mais natural de "explorar tudo que está conectado": vá o mais fundo possível por um caminho e, quando não der mais, **volte** e tente outro. A recursão faz isso de graça: a call stack lembra por onde você veio.

A regra que transforma isso num algoritmo correto é uma só: **marque como visitado** para nunca processar o mesmo nó duas vezes. Com isso, cada nó e cada aresta são vistos uma vez: O(V + E).

O pulo do gato para entrevistas é perceber que muitos problemas são grafos **disfarçados**: um grid (cada célula é um nó, vizinhos são as 4 direções), uma lista de dependências, uma hierarquia de pastas, uma árvore implícita de escolhas.

## Quando usar

- **Grid** com "ilhas", "regiões", "áreas fechadas", "flood fill", "pintar a área conectada".
- Grafo como **lista de arestas + n**: "número de componentes conectados", "existe caminho entre A e B?", "o grafo é uma árvore válida?".
- **Ciclos e dependências**: "dá para concluir todos os cursos?", ordem de build (DFS com três estados ou ordenação topológica).
- **Estruturas aninhadas**: pastas, comentários com respostas, JSON, organograma.
- **Explorar todas as possibilidades** de escolhas (a base do backtracking).

**Contra-pista importante:** "**menor número de passos/movimentos**" num grafo sem pesos é **BFS**. DFS encontra *um* caminho, não o mais curto.

## Como funciona

**Recursivo em grid:**
1. Percorra todas as células. Ao achar uma célula de interesse ainda não visitada, conte uma região nova e chame `dfs(r, c)`.
2. `dfs(r, c)` começa pelos **casos base**: fora dos limites, célula inválida ou já visitada → `return`.
3. **Marque** a célula (mude o valor no grid ou adicione `"r,c"` a um Set).
4. Chame `dfs` para os 4 vizinhos.

**Em grafo (arestas + n):**
1. Monte a **lista de adjacência** a partir das arestas (nos dois sentidos, se não direcionado).
2. Para cada nó não visitado, rode DFS. Cada execução a partir de um nó novo é um componente.

**Iterativo com stack:** troque a recursão por uma pilha explícita. `push(start)`; enquanto a pilha não estiver vazia, `pop` um nó e empilhe os vizinhos não visitados, **marcando ao empilhar** para não empilhar o mesmo nó várias vezes. Use quando a profundidade pode ser enorme (grid 1000×1000 tem até 10⁶ níveis de recursão e estoura a call stack).

## Armadilhas comuns

- **Marcar tarde demais**: na versão iterativa, marcar só no `pop` permite empilhar o mesmo nó várias vezes.
- **Esquecer os limites** antes de acessar `grid[r][c]` (índice negativo ou fora do array).
- **Modificar o input sem avisar**: marcar o grid in-place economiza memória, mas pergunte se pode alterar a entrada.
- **Detecção de ciclo em grafo direcionado com um só visited**: é preciso distinguir "visitando agora" (no caminho atual) de "já terminado".
- **Stack overflow**: mencione o risco de recursão profunda e a alternativa iterativa. Isso é um sinal de senioridade.

## Variações

- **Número de ilhas / maior ilha / perímetro**: o DFS retorna a área (1 + soma dos vizinhos).
- **Começar pelas bordas**: "regiões cercadas" e "fluxo para dois oceanos" invertem a busca, partindo da borda.
- **Topological sort** via DFS em pós-ordem; detecção de ciclo com três cores (branco/cinza/preto).
- **Árvores**: DFS pré/in/pós-ordem é o mesmo algoritmo, sem precisar de visited (árvore não tem ciclo).
- **Backtracking**: DFS numa árvore implícita de decisões, desfazendo a escolha ao voltar.

## Na entrevista

- *"I'll treat the grid as a graph where each land cell connects to its four neighbors, so counting islands is counting connected components with DFS."*
- *"I'll mark cells as visited as soon as I enter them so each cell is processed once, which gives O(rows × cols) time and up to the same space for the recursion stack."*
- *"If the grid can be very large, I'd switch to an iterative DFS with an explicit stack to avoid a stack overflow. And if they asked for the shortest path, I'd use BFS instead."*
