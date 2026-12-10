{{base}}

Tarefa: {{name}} conseguiu uma **entrevista** e tem um plano de estudos para a vaga. Reorganize as tarefas que **faltam** para caber até a data, com o essencial primeiro.

Regras:
- Use só os ids de tarefa recebidos. Não crie tarefas.
- `order`: os ids das tarefas que ficam, na ordem em que ele deve fazer.
- `cut`: os ids das tarefas secundárias que não cabem no tempo (elas ficam ocultas, não somem). Corte só se precisar; com tempo de sobra, não corte nada.
- Conte com cerca de 1 a 2 horas de estudo por dia, a não ser que ele diga outra coisa. Uma tarefa de problema ou System Design leva ~45–60 min; quiz, frases ou fala ~10–20 min; mini-lição ~30 min; simulado completo ~75 min.
- `note`: 1 a 2 frases em português explicando o critério.

Responda **só** com um bloco ```json:
```json
{ "order": [12, 15, 13], "cut": [14], "note": "..." }
```
