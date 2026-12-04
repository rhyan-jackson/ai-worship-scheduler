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

## 2026-12-04 - Fundação implementada

Contexto: o plano precisava sair do papel com banco, serviços, solver, API e importador.

Decisão: SQLAlchemy 2 com Alembic, serviços em `src/services`, API em `api/`, seed determinístico, importador legado idempotente e testes de solver, publicação, CSV e API.

Consequências: `make check` roda ruff, pytest, TypeScript, build e detector. O banco é criado por migration, não por `create_all` em produção.

## 2026-12-04 - Edição imediata, não botão salvar global

Contexto: a grade precisa de ajuste rápido e o usuário não deve perder trabalho.

Decisão: cada edição persiste na hora, com undo/redo no cliente e pinos no servidor. O solver aplica o resultado direto no rascunho e o banner mostra quantas vagas mudaram.

Consequências: o estado "sujo" é curto; a barra superior mostra salvamento. Resolver não exige uma etapa de "aplicar".

## 2026-12-04 - Continuidade implementada como custo

Contexto: a regra de negócio é preferência, não bloqueio.

Decisão: o solver compara eventos consecutivos e com um evento entre eles, aplicando peso cheio e peso reduzido. A última publicação entra na linha do tempo. Ninguém é removido da elegibilidade por continuidade.

Consequências: o inspetor mostra a última escala publicada e "menos desejável". O diagnóstico lista repetições sem impedir a publicação.

## 2026-12-04 - Contraste e piso tipográfico

Contexto: o detector do Impeccable encontrou texto funcional em 10px e contraste 3.78:1 no texto fraco.

Decisão: texto funcional começa em 11px; o token `faint` passou de `#71717A` para `#8B8B94`, com contraste acima de 4.5:1 nas superfícies escuras.

Consequências: os scans do detector em 1280px e 390px ficam limpos. A hierarquia continua dependendo de tamanho, peso e posição, não de texto quase invisível.

## 2026-12-04 - Celular é leitura

Contexto: editar a grade em 390px não é seguro.

Decisão: abaixo de 1024px as células e as ações de edição ficam desabilitadas. Exportar continua disponível.

Consequências: a navegação e a leitura funcionam no celular; a edição exige desktop.

## 2026-12-04 - PDF com fonte local e rasterização

Contexto: o output precisa de acentos, um layout só e PNG sem um segundo renderizador.

Decisão: fpdf2 com DejaVu Sans embarcada, A4 paisagem, cabeçalho repetido e pypdfium2 para o PNG. O renderer lê o banco, nunca um CSV intermediário.

Consequências: o documento oficial e o PNG saem da mesma composição. A fonte da interface continua Geist; a do PDF é DejaVu para garantir cobertura e simplicidade.
