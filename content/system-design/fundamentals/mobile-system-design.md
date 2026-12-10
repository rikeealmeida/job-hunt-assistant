---
title: Mobile — offline-first, sync, bateria, rede e paginação
order: 10
---

## O que muda no mobile

Em System Design mobile, o entrevistador quer ver que você entende que o cliente é um **sistema distribuído instável**: rede intermitente, app morto pelo SO a qualquer momento, bateria e dados limitados, versões antigas que nunca atualizam, e um processo de release lento (lojas). Mostre essas restrições cedo.

## Arquitetura de cliente

```
UI (telas/widgets) ──observa──► ViewModel / Store
                                     │
                                Repository  ◄── única porta de dados
                               ╱           ╲
                  Banco local (SQLite)    API remota (REST/WebSocket)
                  fonte da verdade da UI   │
                               ╲           │
                                Sync Engine + Outbox (background)
```

Camadas claras (MVVM, Clean Architecture), injeção de dependência, e o **banco local como fonte da verdade da UI**: a tela lê do banco; a rede só atualiza o banco.

## Offline-first

- **Leitura**: cache local sempre exibido primeiro (stale-while-revalidate).
- **Escrita**: grava localmente com status `pending` + entrada na **outbox**; a UI atualiza na hora (otimista); um worker envia quando houver rede.
- **IDs gerados no cliente** (UUID/ULID): o registro existe antes do servidor confirmar e serve de chave de idempotência.
- **Estados visíveis**: pendente, enviado, falhou (com retry manual).
- Ferramentas: SQLite/Drift/Isar (Flutter), WatermelonDB/op-sqlite (RN), Room (Android), Core Data/GRDB (iOS).

## Estratégias de sync

- **Pull incremental por cursor/versão**: `GET /sync?since=<cursor>` devolve upserts + **tombstones** (deleções); nunca "baixar tudo de novo".
- **Push em lote** da outbox, em ordem, com `opId` idempotente e resposta por operação (aplicado, conflito, rejeitado).
- **Snapshot inicial** comprimido (via CDN) para o primeiro login, depois deltas.
- **Conflitos** por entidade: append-only (não conflita), versão otimista (`baseVersion`), merge por campo, LWW, ou o servidor é autoritativo (preço, estoque).
- **Gatilhos**: abrir o app, reconectar, push silencioso ("tem novidade"), agendamento periódico.

## Bateria e rede

- Rádio celular é caro: **agrupe** requests (batching), evite polling, use push.
- Trabalho em background via **WorkManager** (Android) e **BGTaskScheduler** (iOS), com constraints (só com rede, carregando, Wi-Fi para uploads grandes). O SO decide quando roda — não prometa tempo exato.
- **Backoff exponencial + jitter** em retries.
- Adaptar à rede: imagens menores em 3G, adiar uploads pesados para Wi-Fi.
- GPS: frequência adaptativa, accuracy balanceada, significant location changes.
- Payloads enxutos: gzip/brotli, campos só necessários, protobuf onde importa.

## Paginação

- **Cursor** (opaco, baseado em ID/timestamp) em vez de offset — offset duplica/pula itens quando a lista muda.
- **Prefetch** quando faltam ~5 itens para o fim.
- Listas **virtualizadas** (FlatList/FlashList, ListView.builder, RecyclerView/LazyColumn, UICollectionView) com altura conhecida quando possível.
- Dedupe por ID no cliente.

## Outras preocupações Sênior

- **Versões antigas**: API retrocompatível, versionamento, *force update* via config com `minSupportedVersion`.
- **Feature flags / remote config** e kill switches, porque o hotfix pela loja leva dias.
- **Observabilidade**: crash reporting (Crashlytics/Sentry), métricas de startup, ANRs, frames perdidos, idade da outbox.
- **Segurança**: tokens no Keychain/Keystore, banco criptografado (SQLCipher), certificate pinning quando justificável.
- **Módulos nativos** (Swift/Kotlin) quando o framework cross-platform não cobre hardware/OS (Bluetooth, background location, NFC).
- **Startup rápido**: não bloquear a primeira tela em rede; carregar config do cache.

## Na entrevista

- "I'd treat the local database as the single source of truth for the UI; the network only syncs it."
- "Writes go to an outbox with client-generated IDs, so they survive the app being killed and are idempotent on retry."
- "Background sync runs through WorkManager and BGTaskScheduler with network constraints, so we respect the OS and the battery."
- "I'd use cursor-based pagination with prefetching, and a virtualized list so scrolling stays at 60 fps on low-end Android devices."
- "Since many users never update, the API must stay backward compatible, and we need a remote kill switch."
