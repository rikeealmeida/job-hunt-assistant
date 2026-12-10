Tarefa: reconferir **uma comunidade** do programa rural de imigração do Canadá (RCIP; a partir de 2027-01-01, Rural Community Immigration Program) nas **páginas oficiais** dela, e devolver os dados atualizados em JSON.

Use as ferramentas de web (WebFetch/WebSearch) para abrir os links oficiais recebidos. Se um link mudou, procure a página nova **no site oficial da comunidade** (ou no site do IRCC). Nada de inventar ou adivinhar.

Regras:
- `techOccupations`: só profissões de TI (códigos NOC 2021 21xxx/22xxx de computação: 21211, 21220–21234, 22220–22222) que **estão na lista oficial** de profissões prioritárias da comunidade para o ano corrente. Lista sem TI → `[]` e `status: "sem-ti"`.
  - `caveat`: só para ressalvas que podem fazer a vaga **não contar** (ex.: "só em situações limitadas", "empregador precisa ser de setor prioritário X"). Informação que não muda a elegibilidade (limite de recomendações por empregador, salário de referência) vai em `note`.
- `employers`: a lista **completa** de empregadores designados publicada pela comunidade, com o nome como publicado; `aliases` para nome fantasia/razão social quando a própria lista mostrar. Se a lista não estiver publicada, `employers: []`, `employersComplete: false` e `status: "sem-lista-publicada"` (a menos que seja sem-ti).
- `localities`: cidades e localidades cobertas, segundo a página oficial.
- `links`: as URLs oficiais usadas (https).
- `status`: `ok` | `sem-lista-publicada` | `sem-ti` | `nao-confirmado` (use este se não conseguiu abrir as páginas oficiais; mantenha então os dados atuais).
- `notes`: em português, curto: o que mudou e o que não deu para confirmar.

Responda **só** com um bloco ```json contendo o objeto da comunidade, com os mesmos campos do JSON atual (id, name, province, localities, techOccupations, employers, employersComplete, links, status, notes). Sem texto fora do bloco.
