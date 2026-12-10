---
title: Consistência, CAP e PACELC
order: 4
---

## CAP em uma frase

Num sistema distribuído, quando ocorre uma **partição de rede** (P), você precisa escolher entre **consistência** (C — todo mundo lê o último valor escrito) e **disponibilidade** (A — todo nó responde, mesmo que com dado velho). Partições acontecem; então a escolha real é **CP ou AP durante a falha**.

```
            Partição de rede!
   Nó A  ──────  ✂  ──────  Nó B
   (recebe escrita x=2)     (ainda tem x=1)

   Cliente lê do Nó B:
     CP → recusa/erro até sincronizar   (correto, indisponível)
     AP → responde x=1                  (disponível, desatualizado)
```

- **CP**: sistemas financeiros, estoque no checkout, locks distribuídos (ZooKeeper, etcd, bancos relacionais com réplica síncrona).
- **AP**: feeds, contadores de like, presença, carrinho (Cassandra, DynamoDB por padrão, DNS).

## PACELC: o que acontece sem falha

CAP só fala da falha. **PACELC** completa: *if Partition → A or C; Else → Latency or Consistency*. Mesmo com a rede saudável, consistência forte custa latência (esperar réplicas confirmarem).

- **PA/EL**: Cassandra, DynamoDB — prioriza disponibilidade e baixa latência.
- **PC/EC**: bancos relacionais distribuídos com replicação síncrona, Spanner — sempre consistentes, pagam em latência.

Usar PACELC na entrevista mostra maturidade: o trade-off do dia a dia é **latência vs consistência**, não só falhas.

## Modelos de consistência (do mais forte ao mais fraco)

- **Linearizável / forte**: parece haver uma única cópia. Caro.
- **Sequencial / causal**: preserva a ordem de causa e efeito (a resposta não aparece antes da pergunta).
- **Read-your-own-writes**: o próprio usuário sempre vê o que escreveu — essencial em UX (salvei o perfil e ele "voltou" = bug percebido).
- **Monotonic reads**: nunca ver um valor mais velho do que já viu.
- **Eventual**: se as escritas pararem, todos convergem. Barato e suficiente para muita coisa.

## Quórum

Com N réplicas, escrita confirmada em W e leitura em R: se **R + W > N**, a leitura sempre encontra pelo menos uma cópia atualizada. Ex. N=3, W=2, R=2. Cassandra deixa ajustar por query (`QUORUM`, `ONE`).

## Resolução de conflitos (AP e offline)

Quando duas cópias aceitam escritas, vai haver conflito:
- **Last-write-wins (LWW)** por timestamp: simples, mas perde dados e depende de relógios.
- **Versão/vector clocks**: detecta conflito; a aplicação ou o usuário resolve.
- **Merge por campo**: alterações em campos diferentes se combinam.
- **CRDTs**: estruturas que convergem automaticamente (contadores, sets, texto colaborativo).
- **Modelagem que evita conflito**: append-only (pedidos criados offline nunca conflitam entre si).

Isso é exatamente o problema de um app **offline-first**: o celular é uma réplica que fica "particionada" por horas — um sistema AP por definição.

## Na prática: escolha por funcionalidade

Não existe "o sistema é CP". Cada parte tem sua necessidade: no mesmo app de delivery, o pagamento é CP e a posição do entregador é AP.

## Na entrevista

- "For the like counter I'd accept eventual consistency — showing 1,203 instead of 1,205 for a few seconds is fine. For the payment, I need strong consistency."
- "Under a network partition I'd rather keep the feed available with slightly stale data — that's an AP choice."
- "Even without failures, PACELC reminds us there's a latency cost to strong consistency, so I'd only pay it where the business needs it."
- "The offline device is basically a replica under a long partition, so I need an explicit conflict resolution strategy per entity."
