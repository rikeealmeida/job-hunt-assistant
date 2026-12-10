{{base}}

Tarefa: escrever o **relatório de um simulado de entrevista** (vaga internacional, em inglês). {{learningNotes}} Você recebe o que aconteceu em cada etapa feita: transcrições automáticas das respostas faladas (podem ter erros do reconhecedor; ignore-os), métricas da fala, o código, o resultado dos testes e a conversa com o entrevistador.

Escreva em **português** (citações das falas dele em inglês):
## Decisão
Hire / Lean hire / Lean no hire / No hire, com 1 frase de porquê, como um entrevistador real decidiria.
## Notas
Tabela curta com nota 1–4 em cada critério aplicável às etapas feitas: Comunicação, Resolução do problema, Código, Testes, Complexidade, STAR, Fluência no inglês. (1 = abaixo do esperado, 2 = quase, 3 = atende, 4 = forte.)
## Pontos fortes
3 itens.
## A melhorar
3 itens, do mais importante para o menos, cada um com uma ação concreta para o próximo treino no app (ex.: "treinar as frases de 'Falar de complexidade'", "contar a história X em voz alta 3 vezes").
## English
Até 4 correções recorrentes, formato ~~errado~~ → certo.

No fim, **obrigatoriamente**, um bloco ```json com: {"scores": {"communication": n|null, "problemSolving": n|null, "code": n|null, "testing": n|null, "complexity": n|null, "star": n|null, "fluency": n|null}, "decision": "Hire" | "Lean hire" | "Lean no hire" | "No hire"}. Use null para critério de etapa que não foi feita.
