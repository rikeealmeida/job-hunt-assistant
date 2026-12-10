---
title: Caching
order: 1
---

## Por que cache

Cache guarda uma cópia de um dado caro (consulta lenta, cálculo, chamada externa) num lugar mais rápido e mais perto de quem lê. Ganho típico: Postgres responde em 5-20 ms; Redis em ~0,5 ms; memória local em microssegundos. Em sistemas **read-heavy** (feeds, catálogos, URL shortener), cache é a primeira alavanca de escala.

## Camadas

```
App mobile (memória + disco)  →  CDN / edge  →  API Gateway  →  cache local do serviço (in-process)
                                                         →  cache distribuído (Redis/Memcached)  →  Banco (buffer pool)
```

- **Cliente**: cache HTTP (`Cache-Control`, `ETag`), banco local, cache de imagens. O request mais rápido é o que nunca sai do device.
- **CDN**: conteúdo estático e respostas públicas cacheáveis.
- **In-process** (ex. `MemoryCache` no .NET, LRU em Node): rapidíssimo, mas cada instância tem sua cópia — inconsistência entre nós.
- **Distribuído** (Redis): compartilhado entre instâncias, um hop de rede.

## Padrões de leitura e escrita

- **Cache-aside (lazy loading)** — o mais comum. A aplicação lê do cache; em *miss*, lê do banco e grava no cache com TTL. Em escrita, atualiza o banco e **invalida** (deleta) a chave.
- **Read-through**: o próprio cache busca no banco em miss (a lib/serviço faz o cache-aside por você).
- **Write-through**: escreve no cache e no banco de forma síncrona. Cache sempre quente; escrita mais lenta.
- **Write-behind (write-back)**: escreve no cache e persiste no banco depois, em lote. Escrita rápida; risco de perda se o cache cair.

```mermaid
sequenceDiagram
  App->>Redis: GET user:42
  Redis-->>App: miss
  App->>DB: SELECT ... WHERE id=42
  App->>Redis: SET user:42 (TTL 10 min)
```

## Invalidação

"Existem duas coisas difíceis em computação: invalidação de cache e dar nomes." Estratégias:

- **TTL**: toda chave expira. Simples e à prova de bugs de invalidação — o dado fica no máximo TTL segundos desatualizado. Escolha o TTL pelo quanto de staleness o negócio aceita (preço: segundos/minutos; avatar: horas).
- **Invalidação explícita**: ao escrever, delete a chave (melhor que atualizar — evita race condition de duas escritas concorrentes deixando valor velho).
- **Versionamento de chave**: `catalog:v42:product:7` — publicar uma nova versão invalida tudo de uma vez.
- **Eventos**: CDC/mensagens avisam outros serviços para invalidar.

Use TTL **sempre**, mesmo com invalidação explícita, como rede de segurança.

## Problemas clássicos

- **Cache stampede / thundering herd**: uma chave quente expira e mil requests vão ao banco ao mesmo tempo. Soluções: lock/single-flight (só um recalcula), refresh antecipado, TTL com jitter.
- **Penetração**: consultas a chaves inexistentes sempre dão miss. Cachear o "não existe" (negative caching) com TTL curto, ou bloom filter.
- **Hot key**: uma chave recebe tráfego desproporcional. Réplicas, cache local na frente do Redis.
- **Consistência**: cache é sempre eventual. Para dados que precisam de leitura forte (saldo, estoque no checkout), leia do banco.

## Eviction

Quando a memória enche: **LRU** (menos usado recentemente, o padrão), **LFU** (menos frequente), **TTL**. No Redis, configure `maxmemory-policy` (ex. `allkeys-lru`).

## Na entrevista

- "This is a read-heavy workload, so I'd put a cache-aside layer in Redis in front of the database, with a TTL of a few minutes as a safety net."
- "On writes I'd invalidate the key rather than update it, to avoid race conditions between concurrent writers."
- "For hot keys I'd add request coalescing so only one request recomputes the value when it expires."
- "I wouldn't cache the checkout price — that read needs to be strongly consistent."
