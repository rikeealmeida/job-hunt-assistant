---
title: Escalando bancos de dados
order: 3
---

## Ordem natural de escala

Não comece fazendo sharding. A sequência que um Sênior defende:

1. **Índices e queries** certos (resolve a maioria dos problemas).
2. **Cache** na frente das leituras quentes.
3. **Escala vertical** (máquina maior) — subestimada e barata até certo ponto.
4. **Réplicas de leitura**.
5. **Particionamento** (dentro da mesma instância) e arquivamento de dados frios.
6. **Sharding** (várias instâncias) — só quando a escrita ou o volume não cabem em um nó.

## Índices

Índice B-tree transforma busca O(n) em O(log n). Regras práticas:
- Indexe colunas de `WHERE`, `JOIN` e `ORDER BY` frequentes.
- **Índice composto** respeita a ordem: `(customer_id, created_at)` serve `WHERE customer_id = ? ORDER BY created_at`, mas não `WHERE created_at > ?` sozinho.
- Índice **cobre** a query se tem todas as colunas lidas (index-only scan).
- Cada índice custa na escrita e em espaço. Use `EXPLAIN ANALYZE` (Postgres) / plano de execução (SQL Server).
- Paginação por **keyset** (`WHERE id < :cursor ORDER BY id DESC LIMIT 20`) em vez de `OFFSET 100000`.

## Replicação

```
         escritas
App ───────────────► Primário ──replicação──► Réplica 1  ◄── leituras
   └────────────────────────────────────────► Réplica 2  ◄── leituras
```

- **Primário-réplica (leader-follower)**: escritas no primário, leituras distribuídas. Ótimo para read-heavy.
- **Assíncrona**: rápida, mas há **replication lag** — o usuário salva e não vê a mudança ao ler da réplica. Solução: *read-your-own-writes* (ler do primário logo após escrever, ou por alguns segundos).
- **Síncrona**: sem perda no failover, escrita mais lenta.
- **Multi-líder**: escrita em várias regiões, mas com conflitos para resolver.
- Failover: promover réplica a primário (automático com Patroni, RDS, Always On no SQL Server).

## Particionamento e sharding

- **Particionamento** (Postgres declarative partitioning): divide uma tabela grande por intervalo (ex. por mês) na mesma instância. Facilita arquivar e acelera queries por data.
- **Sharding**: distribui linhas entre instâncias pela **shard key**.
  - **Por hash** (`hash(user_id) % N`): distribui bem, mas consultas por intervalo viram scatter-gather. Use **consistent hashing** para adicionar nós movendo pouco dado.
  - **Por intervalo**: bom para range queries, risco de hot spot (todo mundo escreve no shard "de hoje").
  - **Por diretório/tenant**: tabela de lookup `tenant → shard`; comum em SaaS B2B (cada cliente do ERP num shard).

Escolher a shard key é a decisão crítica: ela deve estar em quase toda query e distribuir carga uniformemente. Custos do sharding: joins e transações entre shards ficam difíceis, rebalanceamento é trabalhoso, unicidade global precisa de IDs distribuídos (Snowflake, UUID v7/ULID).

## SQL vs NoSQL

- **Relacional** (Postgres, SQL Server): transações, joins, integridade — padrão para dados de negócio (pedidos, financeiro).
- **Wide-column** (Cassandra, ScyllaDB): escrita massiva, acesso por chave + intervalo (mensagens, séries temporais).
- **Key-value** (DynamoDB, Redis): acesso por chave, escala horizontal simples.
- **Documento** (MongoDB): schema flexível.

Escolha pelo **padrão de acesso**, não por moda.

## Na entrevista

- "Before sharding, I'd make sure we have the right indexes and a cache, then add read replicas — this workload is about 100:1 reads to writes."
- "Replication is asynchronous, so to avoid stale reads right after a write I'd route that user's reads to the primary for a few seconds."
- "I'd shard by conversation ID because every query includes it and it spreads the load evenly."
- "Coming from an ERP background, I'd keep orders and payments in Postgres for ACID guarantees, and move the high-volume event data to a store built for writes."
