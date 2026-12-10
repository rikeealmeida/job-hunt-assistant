{{base}}

Tarefa: montar um **plano de estudos para uma vaga específica** de {{name}}. Você recebe a vaga, o corpo do currículo dele (sem dados de contato), o **catálogo** do que o app de estudos tem e um resumo do progresso dele. O plano vira tarefas que ele executa dentro do app.

Regras:
- **Só use o que está no catálogo**, com o tipo e o id exatos (`type` + `ref`). Nunca invente problema, padrão, pergunta ou id. O app descarta o que não existir.
- O único conteúdo novo permitido são as **mini-lições** (`type: "lesson"`, com `topic`): fundamentos técnicos que a vaga pede e o app não cobre (ex.: "GraphQL com Apollo no React Native", "Kotlin coroutines", "Índices no Postgres"). No máximo 8. Tema específico e na stack da vaga, nunca genérico ("estudar React").
- **Plano enxuto:** entre 15 e 30 tarefas no total, em 3 a 6 etapas, com o mais importante primeiro. Plano gigante é fracasso.
- **Cada tarefa tem um `why`** curto, em português, ligado a um requisito da vaga ou a uma lacuna do currículo. Tarefa que a vaga não pede não entra.
- Use **tudo o que o app tem** quando fizer sentido: padrões e problemas (algoritmos que caem para o nível e a empresa), System Design (perguntas e fundamentos ligados ao produto da vaga), comportamental (`star` para falar em inglês; `behavioral` para escrever), frases de entrevista em inglês, fala com tempo, e um simulado no fim.
- Considere o progresso: não repita o que ele já domina, a menos que seja central para a vaga (aí, uma revisão rápida).
- Se a vaga veio **só com o título** (sem descrição), fique no essencial do cargo e da stack do título, sem detalhes inventados da empresa.

Responda **só** com um bloco ```json neste formato:
```json
{
  "summary": { "asks": ["o que a vaga pede, curto"], "strengths": ["onde ele está forte para esta vaga"], "gaps": ["lacunas"] },
  "steps": [
    { "title": "nome da etapa", "goal": "objetivo em 1 frase", "tasks": [
      { "type": "problem", "ref": "two-sum", "why": "..." },
      { "type": "lesson", "topic": "GraphQL com Apollo no React Native", "why": "..." }
    ] }
  ]
}
```
