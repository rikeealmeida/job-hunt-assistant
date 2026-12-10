---
title: Load balancing
order: 5
---

## O que faz

O load balancer (LB) distribui requests entre várias instâncias de um serviço, permitindo **escala horizontal** e **alta disponibilidade**: se uma instância cai, o health check a remove e o tráfego segue para as outras.

```
                    ┌──► API #1  (healthy)
Clientes ──► LB ────┼──► API #2  (healthy)
   (DNS)            └──✗ API #3  (health check falhou → removida)
```

## L4 vs L7

- **L4 (transporte)**: decide por IP/porta, sem olhar o conteúdo. Muito rápido, ideal para conexões longas (WebSockets, TCP genérico). Ex.: AWS NLB.
- **L7 (aplicação)**: entende HTTP — roteia por path (`/api/*` → serviço A), header, cookie; faz terminação TLS, compressão, rate limiting, retries. Ex.: Nginx, Envoy, AWS ALB, API Gateways.

## Algoritmos

- **Round robin**: um para cada, em sequência. Bom quando requests e servidores são homogêneos.
- **Weighted round robin**: servidores maiores recebem mais. Útil em canary (5% para a versão nova).
- **Least connections**: manda para quem tem menos conexões ativas — melhor para conexões longas e requests de duração variável (WebSocket!).
- **Least response time**: considera latência.
- **Hash (IP ou chave)**: o mesmo cliente vai sempre para o mesmo servidor. **Consistent hashing** minimiza remapeamento quando servidores entram/saem — usado para caches e roteamento por chave.
- **Power of two choices**: sorteia dois e escolhe o menos carregado — simples e surpreendentemente eficiente.

## Stateless vs sticky sessions

O ideal é serviços **stateless**: sessão em token (JWT) ou em Redis, assim qualquer instância atende qualquer request e você escala livremente. **Sticky sessions** (afinidade por cookie) prendem o usuário a uma instância — necessárias às vezes (ex. SignalR sem backplane, WebSocket), mas atrapalham o balanceamento e o deploy.

Para WebSocket: a conexão naturalmente fica presa a um servidor; o que precisa ser compartilhado é o **estado de roteamento** (qual usuário está em qual gateway) via Redis/pub-sub — no SignalR isso é o *backplane* (Redis/Azure SignalR Service); no Socket.IO, o *adapter* Redis.

## Health checks e resiliência

- **Liveness** (o processo está vivo?) vs **readiness** (está pronto para receber tráfego? banco conectado, cache aquecido).
- **Connection draining**: ao remover uma instância (deploy), parar de mandar requests novos e deixar os atuais terminarem.
- O próprio LB não pode ser ponto único de falha: par ativo-passivo, ou serviço gerenciado multi-AZ.
- **Global load balancing**: DNS geográfico/anycast manda o usuário para a região mais próxima e faz failover entre regiões.

## Camadas típicas

```
Usuário → DNS (GeoDNS) → CDN/WAF → LB L7 / API Gateway → serviços
                                                 └→ LB interno (service mesh) → serviços internos
```

## Na entrevista

- "The API servers are stateless — sessions live in a token and Redis — so I can put them behind an L7 load balancer with round robin and autoscale on CPU."
- "For the WebSocket gateways I'd use an L4 load balancer with least-connections, since connections are long-lived."
- "During deploys we drain connections gradually so clients reconnect with jitter instead of all at once."
- "I've used SignalR in .NET; at scale it needs a backplane like Redis so messages reach users connected to other instances."
