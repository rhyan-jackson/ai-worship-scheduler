# Decisões

Registro curto de decisões que mudam arquitetura, fluxo ou visual.

## 2026-12-04 - Plano aprovado

Contexto: o fluxo atual é CLI + CSV, com período preso em constantes e edição manual da saída.

Decisão: seguir `docs/plan.md` em sete fases, com app web local, SQLite como fonte da verdade, CSV secundário e PDF/PNG sob demanda.

Consequências: o solver e as regras permanecem, mas loader, exporter e a entrada do produto são reescritos. Cada fase termina com `make check`, loop de visão e pacote de revisão.

## 2026-12-04 - SQLite como fonte da verdade

Contexto: CSV não sustenta edição concorrente, identidade estável nem histórico por período.

Decisão: SQLite com SQLAlchemy e Alembic. CSV existe para importar o estado atual e para exportar/importar tabelas e publicações.

Consequências: `data/app.db` fica fora do git; migrations e seed entram. O importador legado roda uma vez.

## 2026-12-04 - Identidade por id

Contexto: indisponibilidades e histórico ligavam membros por nome normalizado.

Decisão: `member_id` é a chave; `name` é rótulo e `name_key` serve apenas para resolver importações.

Consequências: renomear um membro não quebra histórico. O CSV importado resolve nomes uma vez.

## 2026-12-04 - Continuidade como preferência

Contexto: escalar a mesma pessoa em eventos consecutivos na virada de período é ruim, mas bloquear é rígido demais.

Decisão: penalidade soft no objetivo do solver, calculada pelo calendário de eventos e pela última publicação. Eventos consecutivos pesam cheio, um evento entre eles pesa metade, dois ou mais pesam zero. `continuity_weight` por período (baixo, médio, alto).

Consequências: ninguém fica inelegível por continuidade. A UI mostra "menos desejável" e o diagnóstico mostra repetições.

## 2026-12-04 - Uma publicação por período

Contexto: o usuário precisa de histórico entre períodos, não de várias versões do mesmo período.

Decisão: uma linha em `publications` por período, editável no lugar. Despublicar devolve o período a rascunho sem apagar a escala.

Consequências: a cadeia de publicações é a entrada de histórico do solver. `activity_log` registra alterações, mas não versiona.

## 2026-12-04 - PDF e PNG a partir do banco

Contexto: o PDF atual nasce de um CSV intermediário e não representa o estado publicado.

Decisão: renderer lê o período e as assignments do banco. fpdf2 gera o PDF; pypdfium2 rasteriza o mesmo layout em PNG.

Consequências: um único layout, sem exportador paralelo. O CSV de dados é separado do documento visual.
