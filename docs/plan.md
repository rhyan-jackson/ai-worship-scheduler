# Plano de evolução: UI local, SQLite e output

**Status:** aprovado; implementação em `feat/ui`, aguardando revisão final
**Data:** 04/12/2026
**Repositório:** `ai-church-rotation`
**Remote:** `rhyan-jackson/ai-worship-scheduler`

**Execução:** fases 0 a 5 implementadas em `feat/ui`. `make check` e `make ui-check` verdes. Pacote de revisão em `out/review/latest/`. Falta aprovação para merge na `main` e tag `v1.0`.

**Revisão de UX (04/12/2026):** fluxo em quatro etapas, Período como rascunho com Salvar, limite único de 30 dias, recorrência declarativa, data avulsa com nome livre, Equipe em grade e campo de data próprio. Decisões em `docs/decisions.md`.

## 1. Resumo

O projeto sai de um fluxo de CLI e CSV, no qual o usuário edita constantes, roda um script, edita a saída à mão e gera um PDF, para um app web local com SQLite, UI completa e output estilizado.

O solver e as regras de negócio permanecem. A mudança é de produto e de arquitetura:

- SQLite passa a ser a fonte da verdade.
- CSV deixa de ser fonte da verdade e vira um formato secundário de importação e exportação de dados, incluindo publicações, membros e templates.
- A UI cobre todo o ciclo: período, equipe, modelos, indisponibilidades, exceções, resolução, edição da escala, publicação e exportação.
- O output oficial é PDF e PNG do período inteiro, gerados sob demanda.
- A cadeia de publicações conecta os períodos e alimenta o solver com a janela rolante e a preferência de continuidade.
- O design é documentado, verificado pelo Impeccable e protegido por um loop de visão antes de cada pedido de feedback.
- O git é a memória do projeto: plano, decisões, design, commits e snapshots.

## 2. Objetivo e não objetivos

### Objetivo

1. Substituir o fluxo manual atual por uma UI local completa.
2. Permitir criar um período por intervalo de datas, gerar as datas recorrentes e ajustar exceções.
3. Gerenciar membros, papéis, indisponibilidades e modelos sem editar arquivos.
4. Resolver a escala, editar célula a célula, fixar escolhas e re-resolver sem perder trabalho.
5. Publicar, consultar, editar e despublicar escalas.
6. Exportar PDF e PNG do período inteiro, com células coloridas por membro.
7. Instalar o Impeccable apenas no projeto e usar `PRODUCT.md` e `DESIGN.md` como contrato visual.
8. Fazer o agente verificar a própria UI com Playwright, screenshots, console, rede e detector antes de pedir feedback.
9. Manter tudo o que importa versionado no git, com decisões registradas.
10. Permitir importar e exportar CSV de publicações e das tabelas principais, como fluxo secundário de informação para fora e para dentro do app.

### Não objetivos da v1

- Multiusuário, login, permissões ou acesso pela rede.
- Edição completa no celular. Haverá leitura responsiva, não edição.
- Versionamento dentro de um mesmo período. Há uma publicação por período, editável no lugar; o que existe é a cadeia de publicações entre períodos, usada pelo solver.
- Exportação XLSX. CSV existe como formato de dados, não como output visual da escala.
- App desktop empacotado ou site público. O produto é um app web local, aberto em `localhost`.
- Integração com Google Calendar, ICS ou envio automático.
- Logo no output. O nome da igreja e o subtítulo são configuráveis.
- Visão semanal do output. O output é sempre o período inteiro.
- Tela genérica de edição de tabelas ou console SQL.
- Dashboard com métricas e gráficos.

## 3. Estado atual

### O que existe

- Python 3.11 com `pandas`, `ortools`, `pydantic`, `fpdf2`, `colorama` e `tabulate`.
- `main.py` carrega CSVs, resolve e exporta `out/schedule_solution.csv` e `out/formatted_schedule.pdf`.
- `src/generate_schedule_skeleton.py` tem `START_DATE`, `END_DATE` e `WEEKDAY_CONFIG` fixos no código.
- `src/loader.py` monta as demandas a partir dos templates, mas `apply_custom_overrides` é um stub.
- `src/solver.py` implementa mínimo e máximo por papel, unicidade diária, unicidade por papel base, janela rolante, participação total e objetivo de equilíbrio.
- `src/exporter.py` gera um PDF A4 paisagem com células pastel por membro.
- `tests/test_constraints.py` e `tests/test_exporter.py` cobrem parte do solver e do exportador.

### Lacunas confirmadas

1. `custom_demands.csv` tem o cabeçalho `data,role,min_qty,max_qty` e nenhuma linha. O nome correto seria `date`.
2. `apply_custom_overrides` não faz nada, então exceções por data não funcionam.
3. `load_history` cai para `out/schedule_solution.csv` e pode contar o período atual duas vezes.
4. Indisponibilidades e histórico ligam membros por nome normalizado, não por id. Renomear quebra a ligação.
5. O período está preso em constantes no script.
6. O solver não aceita pinos e não explica inviabilidade.
7. O PDF atual tem título em inglês, metade da página vazia, cores atribuídas pela ordem dos membros e nenhuma legenda.
8. O commit mais recente fala em Excel, mas o código gera PDF. Não há exportação XLSX real.
9. O `main.py` sobrescreve a solução a cada execução, sem distinguir rascunho de publicado.
10. O repositório não tem `AGENTS.md`, o diretório `data/` é ignorado e a árvore de trabalho está suja.
11. O código atual não tem API, banco, frontend, testes de UI nem pipeline de design.
12. O `.venv` atual não tem `pytest` nem `fpdf2`; os testes passam com o Python do sistema. Falta um ambiente reproduzível.

## 4. Decisões fechadas

| Tema | Decisão |
| --- | --- |
| Forma do produto | App web local, FastAPI no backend e React com TypeScript e Vite no frontend, aberto em `localhost` e iniciado por um comando |
| Dados | SQLite como fonte da verdade; CSV como formato secundário de importação e exportação de dados, incluindo publicações, membros, templates e outras tabelas; XLSX não; output visual em PDF e PNG |
| Período | Um período ativo por vez, com rótulo, data inicial, data final e arquivo de publicações; períodos publicados não se sobrepõem |
| Escopo da v1 | Ciclo mensal completo pela UI, incluindo membros, papéis, modelos, indisponibilidades, exceções, resolução, edição e publicação |
| Edição | Rascunho com pinos; re-resolver respeita pinos; alterações manuais não fixadas aparecem em diff; undo e redo |
| Acesso | Uso local, uma pessoa, sem login |
| Visual | Referência `auto.sh`, dark-only, Geist para começar e avaliação posterior de IBM Plex, densidade média |
| Navegação | Quatro áreas de trabalho (Escala, Período, Equipe, Modelos), Publicações como arquivo no topo e Ferramentas no rodapé |
| Identidade | `id` estável é a chave; nome é rótulo; indisponibilidades e histórico usam `member_id` |
| Publicação | Uma publicação por período, editável no lugar, sem versionamento dentro do período; a sequência de publicações entre períodos é uma cadeia usada pelo solver |
| Histórico | O solver lê a cadeia de publicações para aplicar a janela rolante e a preferência de continuidade na transição entre períodos; edições atualizam os próximos solves; solves passados não são recalculados |
| Continuidade | Preferência soft baseada no calendário de eventos e na cadeia de publicações; não bloqueia, penaliza. Peso configurável por período, default médio |
| Output | PDF e PNG do período inteiro, sob demanda, com fundo pastel por membro, nome da igreja e subtítulo configuráveis, sem logo |
| CSV | Importação e exportação por tabela e por publicação, com prévia e validação; não é a superfície principal de edição |
| Git | Uma branch curta por fatia, commits convencionais, `docs/decisions.md`, merge na main após aprovação |
| Loop | Loop de visão por fatia e pacote de revisão antes do feedback do usuário |

## 5. Arquitetura alvo

### Visão geral

```text
React SPA (Vite, TypeScript)
        |
        | /api (JSON)
        v
FastAPI
   |-- PeriodService
   |-- TeamService
   |-- TemplateService
   |-- DemandService
   |-- HistoryService
   |-- ContinuityService
   |-- SolverService
   |-- PublicationService
   |-- ExportService
        |
        +-- SQLAlchemy + SQLite (WAL)
        +-- OR-Tools (job em thread)
        +-- fpdf2 (PDF) + pypdfium2 (PNG)
        +-- Importador de CSV legado
        +-- Importador/exportador CSV de dados
```

### Estrutura de diretórios

```text
src/
  domain/              modelos de domínio, demandas, histórico e continuidade
  services/            período, equipe, templates, histórico, solver, publicação, exportação e CSV
  db/                  engine, modelos SQLAlchemy, repositórios, migrations
  importer.py          importação única dos CSVs atuais
  csv_io.py            importação e exportação CSV de dados e publicações
  solver.py            OR-Tools, agora com pinos, continuidade e diagnóstico
  exporter.py          renderização de PDF e PNG
api/
  main.py
  routes/
web/
  src/
    app/
    components/ui/
    features/
      schedule/
      period/
      team/
      templates/
      publications/
      tools/
    styles/
  tests/
docs/
  plan.md
  decisions.md
AGENTS.md
PRODUCT.md
DESIGN.md
pyproject.toml
Makefile
```

### Stack

**Backend**

- FastAPI e Uvicorn.
- SQLAlchemy 2 com Alembic para migrations.
- Pydantic 2 para schemas de API.
- OR-Tools para o solver.
- fpdf2 para o PDF e pypdfium2 para rasterizar o PDF em PNG.
- pytest para testes.

**Frontend**

- React com TypeScript e Vite.
- React Router para as rotas.
- TanStack Query para estado de servidor.
- Tailwind CSS com tokens em variáveis CSS.
- Radix UI para diálogos, popovers, selects e tooltips acessíveis.
- Lucide para ícones.
- React Hook Form e Zod para formulários e validação local.
- Playwright e axe-core para testes de UI e acessibilidade.

**Tooling**

- `ruff` para lint e formatação.
- `pre-commit` para checks rápidos.
- GitHub Actions para lint, testes, build e detector.
- `make` para os comandos do dia a dia.

### Por que essa stack

O solver é Python e continua no centro. O frontend precisa de uma grade densa, um inspetor lateral, undo e estados complexos, então React é mais adequado do que Jinja ou Streamlit. Radix e Tailwind dão primitivas acessíveis sem impor uma cara de biblioteca. O output usa fpdf2 porque o PDF atual já é vetorial e o pypdfium2 transforma o mesmo layout em PNG sem manter dois renderizadores.

## 6. Modelo de dados

### Tabelas

| Tabela | Papel | Campos principais |
| --- | --- | --- |
| `roles` | catálogo de papéis | `id`, `name` |
| `members` | voluntários | `id`, `name`, `name_key`, `color`, `max_shifts`, `active` |
| `member_roles` | papéis por membro | `member_id`, `role_id` |
| `templates` | modelos de culto | `id`, `name` |
| `template_rules` | demanda base do modelo | `template_id`, `role_id`, `min_qty`, `max_qty` |
| `periods` | período de escala | `id`, `label`, `start_date`, `end_date`, `status`, `full_participation`, `limit_days`, `continuity_weight`, `published_at` |
| `events` | datas do período | `id`, `period_id`, `date`, `template_id` |
| `unavailabilities` | bloqueios por data | `member_id`, `date`, `reason` |
| `custom_demands` | diff de demanda por evento | `event_id`, `role_id`, `min_qty`, `max_qty`, `note` |
| `assignments` | escala do período | `event_id`, `role_id`, `slot_index`, `member_id`, `source`, `pinned` |
| `publications` | publicação do período | `period_id` único, `published_at`, `updated_at`, `notes`, `pdf_path`, `png_path` |
| `activity_log` | auditoria de alterações | `period_id`, `action`, `entity`, `detail_json`, `created_at` |
| `settings` | configuração do app | `key`, `value` |

### Regras do modelo

1. Datas são armazenadas como texto ISO `YYYY-MM-DD` e tratadas como datas sem fuso.
2. `members.color` é gerada uma vez, de forma determinística por `id`, e permanece estável entre períodos.
3. `custom_demands` é a camada de diff. A demanda efetiva é o template mais o override. `min_qty = 0` e `max_qty = 0` removem o papel naquele evento.
4. `assignments` tem uma linha por vaga, mesmo quando `member_id` é nulo. `source` indica `solver`, `manual` ou `import`, e `pinned` marca as escolhas que o solver deve respeitar.
5. `publications` tem no máximo uma linha por período. O status fica em `periods.status`. Despublicar remove a linha de `publications` e devolve o período para rascunho, sem apagar a escala.
6. `activity_log` é auditoria, não versionamento. Registra ação, entidade, detalhe e data.
7. O histórico do solver é a cadeia de publicações: períodos publicados, sem sobreposição, ordenados por `start_date`. A publicação do período atual não entra no próprio histórico.
8. A conexão entre períodos aplica a janela rolante de `limit_days`, que soma as escalas publicadas antes do início do período, e uma preferência de continuidade, que torna menos desejável escalar a mesma pessoa em eventos próximos, especialmente na fronteira.
9. A preferência de continuidade é calculada pelo calendário de eventos do período mais a última publicação anterior. Eventos consecutivos pesam mais, eventos distantes pesam menos ou zero. Implementação inicial: peso cheio para eventos consecutivos, peso reduzido quando há um evento entre eles e zero a partir de dois eventos de distância. O peso é configurável por período em `continuity_weight`, com default médio e opções baixo, médio e alto, e não bloqueia a atribuição.
10. A função objetivo do solver combina o equilíbrio de carga com o custo de continuidade. O solver só repete uma pessoa em eventos próximos quando a alternativa tem custo maior.
11. O inspetor e o diagnóstico mostram a última escala publicada, a distância no calendário e o aviso de continuidade, sem marcar o membro como inelegível.
12. SQLite roda com WAL, `foreign_keys = ON` e `busy_timeout`.
13. Migrations são versionadas com Alembic. O banco real (`data/app.db`) é ignorado pelo git.
14. Um seed de demonstração é versionado e usado em testes e no loop de visão.

Exemplo de fronteira: se o período A termina em 06/12 (domingo) e o período B começa em 09/12 (quarta), o membro escalado em 06/12 continua elegível para 09/12, mas a atribuição recebe uma penalidade de continuidade porque são eventos consecutivos no calendário. O solver só repete a escolha se não houver alternativa com penalidade menor, e a UI mostra o aviso.

### Importação do estado atual

O importador lê uma vez os arquivos atuais e grava no SQLite:

- `members.csv` com `id`, `name`, `roles` separados por `;` e `max_shifts`.
- `service_templates.csv` agrupado por `event_template`.
- `schedule.csv` como eventos de um período criado com o intervalo mínimo e máximo das datas.
- `unavailabilities.csv` resolvendo o nome para `member_id`.
- `custom_demands.csv` aceitando `data` ou `date`, mesmo vazio.
- `history.csv` e `out/schedule_solution.csv` como rascunho inicial do período, para revisão e publicação.

O importador é idempotente, faz backup antes de rodar e não altera os CSVs. Depois da importação, os CSVs legados ficam como backup e o app não escreve mais neles.

### Importação e exportação CSV

CSV é um formato secundário de intercâmbio, não a fonte da verdade e não a superfície principal de edição.

**Exportação**

- Por tabela: `members.csv`, `roles.csv`, `templates.csv`, `template_rules.csv`, `unavailabilities.csv`, `periods.csv`, `events.csv`, `custom_demands.csv`, `assignments.csv` e `publications.csv`.
- Pacote de publicação: um CSV com `period_label`, `start_date`, `end_date`, `event_date`, `event_template`, `base_role`, `role`, `slot_index`, `member_id`, `member_name`, `source` e `pinned`.
- Pacote completo: um ZIP com os CSVs de todas as tabelas, para backup legível e migração.
- Os arquivos ficam em `out/exports/csv/` e são ignorados pelo git.

**Importação**

- Assistente em Ferramentas com escolha de arquivo, prévia, validação e confirmação.
- Importação por tabela e importação de uma publicação.
- Resolução por `id` quando existir; caso contrário, por chave natural (`name_key` para membros, nome para papéis e templates, rótulo e intervalo para períodos, data e template para eventos, evento, papel e vaga para assignments).
- Modo `upsert` por padrão. Substituição total de uma tabela exige confirmação explícita.
- Toda importação roda em transação, com backup antes e relatório de criados, atualizados, ignorados e conflitos.
- A importação de uma publicação pode criar o período, os eventos, os papéis, os templates e os membros ausentes, mas mostra tudo na prévia antes de confirmar.
- O importador legado da seção anterior é separado e roda uma vez.

**Fora de escopo**

- XLSX.
- CSV como documento visual da escala.
- Edição contínua em CSV com sincronização bidirecional.

## 7. Fluxo do produto

1. Abrir o app e escolher um período existente ou criar um novo.
2. Informar rótulo, data inicial, data final e recorrência por dia da semana.
3. Gerar as datas e revisar os eventos.
4. Ajustar equipe, papéis, modelos e indisponibilidades.
5. Adicionar exceções por data, quando necessário.
6. Resolver a escala.
7. Revisar o diagnóstico, aplicar o resultado e editar a grade.
8. Fixar as escolhas que não podem mudar e re-resolver, se precisar.
9. Publicar.
10. Exportar PDF e PNG sob demanda.
11. Consultar, editar ou despublicar uma publicação.
12. Importar ou exportar CSV de publicações e tabelas, quando precisar levar dados para fora ou trazer dados de volta.
13. O histórico dos próximos períodos reflete as publicações atuais, inclusive na fronteira entre períodos.

### De para com o fluxo atual

| Antes | Depois |
| --- | --- |
| Editar `generate_schedule_skeleton.py` | Período com intervalo e recorrência |
| Preencher informações específicas do mês | Equipe, Modelos e Exceções |
| Rodar `python main.py` | Botão Resolver |
| Editar `out/schedule_solution.csv` | Grade com inspetor lateral |
| Rodar `python export_pdf.py` | Exportar PDF ou PNG |
| Abrir planilha para conferir | Consultar Publicações ou exportar CSV de dados |

## 8. Especificação da UI

### App shell

- **Sidebar** com quatro itens: Escala, Período, Equipe e Modelos. No rodapé, Ferramentas.
- **Top bar** com seletor de período, badge de status (Rascunho ou Publicado), estado de salvamento e botão Publicações.
- **Barra de status** no rodapé com vagas preenchidas, conflitos, status do solver, última salvamento e versão.
- **Inspetor lateral** à direita, contextual, recolhível. Em telas menores vira um sheet.
- **Tema dark-only**, com tokens preparados para um tema claro futuro, sem implementar o claro agora.

### Telas e ações

| Tela | Trabalho do usuário | Ações principais |
| --- | --- | --- |
| Escala | Montar e ajustar a escala do período | Resolver, Publicar, Exportar, Fixar, Desfazer, Refazer |
| Período | Definir datas, recorrência e exceções | Gerar datas, Adicionar data, Editar demanda, Excluir período |
| Equipe | Manter pessoas, papéis e indisponibilidades | Adicionar membro, Gerenciar papéis, Marcar indisponibilidade |
| Modelos | Manter os templates de culto | Novo modelo, Adicionar papel, Duplicar, Excluir |
| Publicações | Consultar e editar o que foi publicado | Editar escala, Exportar PDF, Exportar PNG, Exportar CSV, Despublicar |
| Ferramentas | Configuração e segurança dos dados | Salvar configurações, Importar CSV, Exportar CSV, Baixar backup, Restaurar backup |

### Escala

**Toolbar**

- Esquerda: filtros por membro, por papel, apenas conflitos e apenas vagas abertas.
- Direita: Desfazer, Refazer, Resolver (primário), Publicar (secundário) e menu de exportação.

**Grade**

- Linhas por data e evento, colunas agrupadas por papel base e subdivididas por vaga.
- Cabeçalho e primeira coluna fixos.
- Célula com nome do membro, fundo pastel, ícone de pino quando fixada e ícone de alerta quando há conflito.
- Célula vazia mostra um sinal de adição no hover.
- Navegação por teclado com setas, Enter para abrir o inspetor, Backspace para limpar e `P` para fixar.

**Inspetor de vaga**

- Título com data, evento, papel e vaga.
- Membro atual, com cor, papéis e carga.
- Última escala publicada antes do período, com data e gap em dias.
- Alternância Fixar esta escolha.
- Lista de membros elegíveis, com busca. Membros inelegíveis aparecem com o motivo: indisponível, sem o papel, já escalado no dia ou limite atingido. Membros elegíveis com continuidade ruim aparecem com aviso de "menos desejável", não como inelegíveis.
- Ações Remover e Ver histórico do membro.

**Rodapé de carga**

- Chips dos membros com a carga do período, por exemplo `3/6`.
- Clique filtra a grade por aquele membro.

**Resolver**

- Executa em job assíncrono e mostra progresso e log legível.
- Em sucesso, aplica no rascunho com diff e opção de desfazer.
- Em falha, mostra diagnóstico acionável: vagas sem elegíveis, membro estourando `max_shifts`, participação total impossível, pino inválido e aviso de continuidade na fronteira com a publicação anterior.
- Cada causa tem um link para a célula, membro ou configuração relevante.

**Publicar**

- Modal com resumo do período, contagem de vagas, avisos e campo de notas.
- Bloqueia violações duras: vaga obrigatória vazia, membro indisponível, dupla escala no dia ou limite excedido.
- Avisa sobre questões brandas: participação total desligada, escolhas manuais não fixadas e continuidade em eventos consecutivos.
- Depois de publicar, oferece Exportar PDF e Exportar PNG.

### Período

- Formulário com rótulo, data inicial, data final e regras de recorrência por dia da semana.
- Prévia das datas geradas, com edição de template por data e remoção de data.
- Botão Adicionar data para eventos fora da recorrência.
- Painel de exceções por evento: papel, mínimo e máximo do template, override, remover papel e nota.
- Configurações avançadas do período: participação total, janela rolante e peso de continuidade `continuity_weight`.
- Validação de data duplicada, template inexistente, intervalo inválido e sobreposição com outro período publicado.
- Alterar a estrutura de um período publicado exige confirmação explícita, porque afeta uma publicação.

### Equipe

- Tabela de membros com busca, papéis, `max_shifts`, carga no período ativo e status.
- Formulário de membro com nome, papéis, `max_shifts` e ativo.
- Calendário de indisponibilidade do período, com clique para alternar, e lista de datas fora do período.
- Histórico do membro com escalas anteriores.
- Gerenciador de papéis em modal, com bloqueio de exclusão de papel em uso.

### Modelos

- Lista de templates à esquerda e editor à direita.
- Regras com papel, mínimo e máximo, com validação `max_qty >= min_qty`.
- Aviso de capacidade quando o mínimo excede a quantidade de membros ativos com aquele papel.
- Duplicar, renomear e excluir, com bloqueio quando o template está em uso.

### Publicações

- Lista com período, status, data de publicação, data de atualização, vagas e ações.
- Conexão com a publicação anterior, mostrando o período, a última data e o aviso de continuidade aplicado.
- Detalhe com grade somente leitura, metadados, notas e prévia do PDF.
- Editar escala abre a Escala no período publicado, com edição no lugar.
- Exportar CSV de dados da publicação, separado do PDF e do PNG.
- Despublicar remove o status e os arquivos, mantém a escala como rascunho e registra no log.

### Ferramentas

- Nome da igreja e subtítulo usados no output.
- Padrões de participação total, janela rolante e peso de continuidade, com default médio.
- Importação e exportação CSV por tabela e por publicação, com prévia, validação e relatório.
- Backup manual do banco e restauração a partir de arquivo.
- Backup automático antes de publicar, despublicar, importar CSV e rodar migrations.
- Sobre, com versão e última migration.
- Sem XLSX e sem tela genérica de tabelas.

### Estados e atalhos

- Estados de tela: vazio, carregando, erro, sucesso, conflito, publicado, atualizado e rascunho sujo.
- Atalhos: `Ctrl+Z` e `Ctrl+Shift+Z` para undo e redo, `Ctrl+K` para busca de membro ou período, `Ctrl+Enter` para resolver.
- Toda ação destrutiva tem confirmação com o impacto descrito.
- Nenhum status depende só de cor. Ícone e texto acompanham.

### Responsividade

- Desktop é o alvo de edição, a partir de 1280px.
- Em 1024px a grade continua legível, com o inspetor em sheet.
- Em 390px há leitura da escala e das publicações, sem edição completa.

## 9. Design system e Impeccable

### Instalação

Rodar `npx impeccable install` na raiz do projeto, escolher OpenCode e escopo apenas deste projeto. Commitar os arquivos gerados que fazem parte do contrato, ignorar caches locais.

Em seguida, rodar `/impeccable init` para gerar `PRODUCT.md` com:

- Quem usa: secretário de escala, líder de louvor e voluntários.
- O que precisam fazer: montar a escala do período, evitar conflitos, publicar e compartilhar.
- Restrições: app local, uma pessoa, pt-BR, dark-only, output PDF e PNG.

`DESIGN.md` registra:

- Paleta, tipografia, espaçamento, raios, bordas, sombras e movimento.
- Componentes e estados.
- Regras do board, do inspetor e dos formulários.
- Regras do output em papel claro.
- O que não fazer: landing page, cartões de vidro, excesso de respiro, cor como único estado.

### Tokens iniciais

- Fundo: `#0A0A0B`.
- Superfície: `#141518`.
- Superfície elevada: `#1C1D21`.
- Borda: `rgba(255, 255, 255, 0.10)`.
- Texto primário: `#F4F4F5`.
- Texto secundário: `#A1A1AA`.
- Status: verde, âmbar e vermelho com contraste AA.
- Tipografia: Geist Sans para interface, Geist Mono para datas, números e ids.
- Tamanhos: 12, 13, 14, 16, 20 e 24.
- Espaçamento em múltiplos de 4.
- Raios: 8px para superfícies, 6px para botões e 4px para badges.
- Movimento: 120ms a 160ms, sem animação decorativa.

### Adaptação do auto.sh

Aproveitar:

- Fundo near-black, superfícies `#141518`, bordas hairline e sombra quase nula.
- Tipografia grotesca com monoespaçada para números.
- Contraste alto e hierarquia clara.
- Aparência de ferramenta, não de landing page.

Não aproveitar:

- Hero, cartões de vidro e respiro de marketing.
- Baixo contraste do texto secundário.
- Estrutura de página de conversão.
- Ícones e ilustrações decorativas.

### Componentes

`AppShell`, `Sidebar`, `TopBar`, `StatusBar`, `Button`, `IconButton`, `Input`, `Select`, `Combobox`, `Checkbox`, `Switch`, `Dialog`, `Sheet`, `Popover`, `Tooltip`, `Tabs`, `Badge`, `Table`, `EmptyState`, `Toast`, `Progress`, `Calendar`, `MemberChip`, `RoleBadge` e `ConflictBadge`.

### Fontes

Começar com Geist Sans e Geist Mono, embarcadas em `fonts/` com a licença. Na fase de shell, comparar com IBM Plex Sans e Mono em uma tela de amostra com texto de 12 a 14px. A escolha final vai para `DESIGN.md`.

### Impeccable no fluxo

- `init` para contexto.
- `design` ou `shape` para a direção do shell antes de construir todas as telas.
- `critique` e `polish` por tela.
- `audit` antes de fechar a fase.
- `document` para atualizar `DESIGN.md` com o que foi decidido.
- Detector configurado no `make check` e no CI, conforme a documentação instalada.

### Como guardar a UI

- `DESIGN.md` como contrato visual.
- Tokens em um único arquivo CSS.
- Componentes reutilizáveis em `web/src/components/ui`.
- Nenhuma cor hexadecimal solta fora dos tokens, exceto as cores de membro vindas do banco.
- Snapshots de UI versionados.
- Decisões visuais em `docs/decisions.md`.
- Sem Storybook na v1. O custo não se paga para seis telas.

## 10. Output PDF e PNG

### Escopo

- O output é sempre o período inteiro, em uma tabela.
- O documento visual é PDF e PNG, gerados sob demanda.
- CSV existe como formato de dados, em Ferramentas e Publicações, e não substitui o documento.
- Sem XLSX e sem visão semanal.
- O PDF é o documento oficial. O PNG é a mesma composição rasterizada para compartilhar.
- O fundo da célula é pastel por membro, como no output atual.
- O nome da igreja e o subtítulo são configuráveis. Não há logo.

### Composição

- A4 paisagem, margens de 12mm.
- Cabeçalho com nome da igreja, título Escala, período e data de geração.
- Tabela com Data, Evento e papéis agrupados por papel base, com vagas numeradas.
- Data em `DD/MM` e dia da semana abreviado em monoespaçada.
- Célula de membro com fundo pastel, texto escuro e alinhamento central.
- Célula vazia com fundo neutro e traço discreto.
- Rodapé com legenda de cores dos membros, número de página e data de atualização.
- Paginação com cabeçalho repetido no PDF.
- No PNG, as páginas são empilhadas em uma imagem contínua, com o mesmo cabeçalho.

### Pipeline

1. O `ScheduleRenderer` monta um modelo de layout a partir do período, dos eventos, das vagas e das cores.
2. O fpdf2 gera o PDF com as fontes embarcadas.
3. O pypdfium2 rasteriza o PDF em PNG com 150 a 200 DPI.
4. O PNG é salvo com o período inteiro, empilhando páginas quando necessário.
5. Os arquivos ficam em `out/exports/<period-slug>/` e os caminhos mais recentes ficam em `publications`.
6. A UI mostra prévia, download e data da última geração.
7. O CSV da publicação é uma exportação de dados separada, com os mesmos assignments e metadados, e não passa pelo renderer visual.

### Aceite do output

- Todos os eventos do período aparecem.
- Nenhum nome é cortado.
- As cores dos membros são estáveis entre exportações.
- O PDF abre em qualquer leitor e o PNG é legível no celular.
- O output é gerado a partir da publicação atual, não de um CSV intermediário.

## 11. Loop de visão e feedback

### Definição de pronto por fatia

Uma fatia só está pronta quando:

1. `make check` passa.
2. Os fluxos críticos da fatia passam no Playwright.
3. Os screenshots de 1440px e 1024px foram gerados e revisados.
4. Não há erro de console nem requisição 5xx.
5. O detector do Impeccable não tem achados abertos, ou cada achado foi triado.
6. A acessibilidade básica foi verificada: foco, teclado, contraste e labels.
7. `docs/decisions.md` e `DESIGN.md` foram atualizados.
8. O pacote de revisão foi enviado ao usuário.

### Ferramentas

- Playwright para fluxos, screenshots e console.
- axe-core para acessibilidade.
- Detector do Impeccable para regras visuais.
- Seed determinístico com dados de demonstração.
- Banco temporário por execução, via `APP_DATA_DIR`.
- Fluxos críticos cobertos: criar período, resolver, editar, publicar, exportar PDF e PNG, exportar e importar CSV e conferir a fronteira entre períodos.
- `make ui-check` para rodar a suíte e gerar o pacote.
- `make review` para montar screenshots e resumo em `out/review/<fatia>/`.

### Checklist de autoavaliação

- Hierarquia: a ação principal é óbvia e não compete com outras.
- Densidade: a grade é legível em 1280px e não estoura em 1440px.
- Alinhamento: espaçamento em múltiplos de 4, raios consistentes.
- Cor: contraste AA, status com ícone e texto, cores de membro distinguíveis.
- Estados: vazio, carregando, erro, sucesso, desabilitado, hover, foco e ativo.
- Copy: pt-BR, verbos diretos, datas em `DD/MM/YYYY`.
- Dados: contagens e totais batem com o banco.
- Responsivo: 1280, 1024 e 390 para leitura.
- Acessibilidade: caminho completo por teclado e foco visível.
- Performance: sem layout shift e sem requisições desnecessárias.

### Pacote de revisão

- Três a cinco screenshots, incluindo o estado de edição e o de erro.
- Resumo de cinco linhas do que mudou.
- Resultado de `make check` e `make ui-check`.
- Riscos, tradeoffs e o que ficou fora.
- Uma a três perguntas objetivas para o usuário.
- Hash do commit e resumo do diff.

### O que o agente corrige sozinho

- Bugs, contraste, alinhamento, estados quebrados, texto cortado, erro de console e inconsistência de componente.
- Pequenos ajustes de copy que não mudam a decisão do produto.

### O que vai para o usuário

- Mudança de fluxo, de hierarquia, de densidade ou de identidade visual.
- Nova funcionalidade fora do plano.
- Qualquer decisão que afete o trabalho do usuário.

### Cadência

- Loop curto a cada fatia de UI.
- Suíte completa e `audit` no fim de cada fase.
- `DESIGN.md` atualizado depois de cada decisão visual aceita.

## 12. Git como memória

### `AGENTS.md`

O arquivo na raiz deve ser o ponto de entrada do agente e conter:

- Leitura obrigatória de `docs/plan.md`, `PRODUCT.md`, `DESIGN.md` e `docs/decisions.md`.
- Comandos: `make dev`, `make app`, `make check`, `make ui-check`, `make db-migrate`, `make db-seed` e `make import-legacy`.
- Arquitetura: `src/`, `api/`, `web/`, banco em `data/app.db`.
- Regras de dados: SQLite canônico, datas ISO, ids estáveis, CSV como formato secundário de intercâmbio, XLSX não, sem dados pessoais no git.
- Regras de UI: dark-only, tokens, componentes, pt-BR, `DD/MM/YYYY`, acessibilidade e nenhuma dependência nova sem motivo.
- Fluxo git: branch por fatia, commits convencionais, decisão registrada, commit no fim da fatia e merge após aprovação.
- Definição de pronto: `make check`, `make ui-check` e pacote de revisão.
- Armadilhas: `data/` ignorado, solver em job, output sob demanda, importador legado.

### `docs/decisions.md`

Formato de ADR curto:

```text
## 2026-12-04 - SQLite como fonte da verdade

Contexto: ...
Decisão: ...
Consequências: ...
```

O agente acrescenta uma entrada a cada decisão que muda arquitetura, fluxo ou visual. O plano é a primeira entrada.

### Fluxo de branches e commits

- Branch curta por fatia: `chore/foundation`, `feat/shell`, `feat/period`, `feat/team-templates`, `feat/schedule`, `feat/publication-output`, `chore/polish`.
- Commits convencionais: `feat(period): add recurrence editor`, `fix(solver): respect pinned assignments`, `docs(design): record board density`.
- `make check` antes de cada commit.
- Merge na `main` com `--no-ff` depois do aceite do pacote de revisão.
- Tags por fase: `v0.1-foundation`, `v0.2-shell`, e assim por diante.

### Ritual de sessão

No início:

1. `git status`.
2. `git log --oneline -15`.
3. Ler `AGENTS.md`, `docs/decisions.md`, `DESIGN.md` e a fase atual do plano.
4. Verificar o diff pendente.

No fim:

1. `make check` e `make ui-check`.
2. Commit.
3. Pacote de revisão.
4. Atualização de `docs/decisions.md` e `DESIGN.md`.

### O que entra no git

- Código, testes, migrations, seed, docs, `PRODUCT.md`, `DESIGN.md`, `AGENTS.md`, `docs/decisions.md`, `docs/plan.md`.
- Snapshots de UI.
- Configuração de CI e pre-commit.
- Licenças de fontes.

### O que fica fora

- `data/app.db`, `data/backups/`, `out/`, `node_modules/`, `.venv/`, `dist/`, `app.log`, `.env`, caches e artefatos do Playwright.
- Dados pessoais reais de membros.
- PDFs e PNGs gerados.

### CI

GitHub Actions em push e pull request:

- Python 3.11, Node 22.
- `ruff check`.
- `pytest`.
- `npm run typecheck`.
- `npm run build`.
- Detector do Impeccable.
- Smoke test do Playwright.

## 13. Fases

### Fase 0: Fundação

**Objetivo:** colocar a base técnica e os contratos no lugar sem construir todas as telas.

**Entregas**

- Branch `chore/foundation` e baseline commit da árvore atual depois de `pytest`.
- Ambiente reproduzível com `pyproject.toml`, dependências de desenvolvimento e lockfile; corrigir o `.venv`.
- `Makefile`, `AGENTS.md`, `docs/decisions.md`.
- Impeccable instalado no projeto, `PRODUCT.md` e rascunho de `DESIGN.md`.
- Schema SQLite, migration inicial e seed de demonstração.
- Importador dos CSVs atuais, com contagens verificadas.
- Serviços de domínio: período, demanda, histórico, continuidade entre períodos, solver, publicação e exportação.
- Correção das lacunas: `custom_demands`, histórico, identidade por id, datas e diagnóstico.
- API mínima com health e leitura.
- Testes do importador, demanda, histórico, continuidade entre períodos, pinos e publicação.

**Aceite**

- `make check` verde.
- Dados atuais importados sem perda.
- Solver roda a partir do SQLite.
- O app não usa CSV como fonte da verdade; CSV só é escrito em exportações explícitas.
- Plano e decisões commitados.

**Risco principal:** perder dados na migração. Mitigação: backup antes, importador idempotente e testes com os CSVs reais.

### Fase 1: Shell e design system

**Objetivo:** ter a casca do app e a linguagem visual aprovadas antes das telas.

**Entregas**

- Vite, React, TypeScript, Tailwind, Radix e Lucide.
- Tokens, AppShell, Sidebar, TopBar, StatusBar e componentes base.
- Tema dark-only e estados vazios.
- `PRODUCT.md` e `DESIGN.md` preenchidos com a direção escolhida.
- Duas variantes de shell para revisão.
- Playwright, seed, screenshots e detector configurados.

**Aceite**

- App abre com `make dev`.
- Navegação entre as quatro áreas funciona.
- Tokens documentados.
- Primeiro pacote de revisão aprovado.

**Risco principal:** a UI parecer uma landing page. Mitigação: densidade média, tabelas e inspetor, sem hero ou cartões decorativos.

### Fase 2: Período

**Objetivo:** criar e editar o período inteiramente pela UI.

**Entregas**

- CRUD de período com rótulo, intervalo e status.
- Recorrência por dia da semana com template.
- Geração de datas, edição de evento e remoção.
- Editor de exceções por evento, com diff em relação ao template.
- Validações e confirmação para períodos publicados.

**Aceite**

- Criar um período de 04/11 a 09/12 com quarta e domingo.
- Gerar as datas, ajustar uma data e criar uma exceção.
- Recarregar o app e ver tudo persistido.
- Testes de API e Playwright verdes.

**Risco principal:** o modelo de recorrência não cobrir cultos especiais. Mitigação: evento avulso e exceção por data.

### Fase 3: Equipe e Modelos

**Objetivo:** substituir os cadastros em CSV.

**Entregas**

- CRUD de membros, papéis, `max_shifts` e status.
- Calendário de indisponibilidade.
- CRUD de templates e regras.
- Gerenciador de papéis.
- Validações de nome duplicado, papel em uso e `max_qty >= min_qty`.
- Aviso de capacidade da equipe.

**Aceite**

- Cadastrar, editar e desativar membros pela UI.
- Marcar indisponibilidades no período.
- Criar um template e editar min e max.
- Testes e loop de visão verdes.

**Risco principal:** exclusões quebrarem escalas existentes. Mitigação: bloquear exclusão em uso e oferecer desativação.

### Fase 4: Escala e solver

**Objetivo:** o coração do produto.

**Entregas**

- Grade com cabeçalho fixo, agrupamento por papel e células editáveis.
- Inspetor de vaga com elegibilidade e motivos.
- Carga por membro no rodapé.
- Resolver em job assíncrono, com progresso e log.
- Diagnóstico de inviabilidade com ações sugeridas.
- Conexão com publicações anteriores: janela rolante e preferência de continuidade na fronteira.
- Última escala publicada do membro e gap no inspetor.
- Pinos, undo, redo e autosave.
- Diff do resultado do solver.

**Aceite**

- Resolver o seed e ver a escala.
- Editar uma célula, fixar, re-resolver e manter o pino.
- Ver o motivo de uma vaga sem elegíveis.
- Publicar um período A, criar o período B e ver a preferência de continuidade aplicada, sem bloquear o membro.
- Desfazer e refazer sem perder o estado.
- Testes de solver, API e Playwright verdes.

**Risco principal:** o solver ficar opaco ou lento. Mitigação: pré-validação, diagnóstico por relaxação, limite de tempo e job com progresso.

### Fase 5: Publicação, CSV e output

**Objetivo:** fechar o ciclo com publicação, histórico, CSV e PDF/PNG.

**Entregas**

- Publicar, editar no lugar e despublicar.
- Status, notas, `published_at` e `updated_at`.
- Log de alterações e backup automático.
- Renderer de PDF e PNG com o design aprovado.
- Prévia, download e data da última geração.
- Página de Publicações com consulta, conexão com a publicação anterior e ações.
- Importação e exportação CSV por tabela e por publicação, com prévia, validação e relatório.
- Configuração de nome da igreja e subtítulo.

**Aceite**

- Publicar um período.
- Exportar PDF e PNG do período inteiro.
- Editar a escala publicada e ver a data de atualização.
- Despublicar e manter a escala como rascunho.
- Exportar uma publicação em CSV, importar em um banco limpo e obter a mesma escala.
- O histórico dos próximos solves reflete a publicação, inclusive na fronteira entre períodos.
- Output revisado com dados reais.

**Risco principal:** texto cortado ou output feio. Mitigação: renderer cedo, dados reais, snapshots e revisão do PDF/PNG.

### Fase 6: Polimento e documentação

**Objetivo:** deixar o produto confiável e o repositório autoexplicativo.

**Entregas**

- Loop de visão completo em todas as telas.
- Acessibilidade, teclado, estados vazios, erros e performance.
- `AGENTS.md`, `DESIGN.md`, `PRODUCT.md`, `docs/decisions.md` e README atualizados.
- CI verde e tag `v1.0`.
- Guia de uso para o usuário final.

**Aceite**

- Fluxo completo pela UI, sem terminal e sem XLSX; CSV apenas como intercâmbio secundário.
- `make check` e `make ui-check` verdes.
- Nenhum achado aberto no detector.
- Aprovação final do usuário.

**Risco principal:** escopo crescer no fim. Mitigação: lista de não objetivos e cortes explícitos.

## 14. Critérios de aceite globais

### Produto

- Criar período, cadastrar equipe, definir modelos, marcar indisponibilidades, criar exceções, resolver, editar, publicar e exportar pela UI.
- Consultar, editar e despublicar publicações.
- A cadeia de publicações alimenta o solver na fronteira entre períodos.
- Nenhum passo exige editar CSV ou rodar script; CSV é apenas intercâmbio secundário.

### Dados

- Importação única dos dados atuais sem perda.
- IDs estáveis e histórico por `member_id`.
- Importação e exportação CSV de publicações e tabelas funcionando.
- Backup e restauração funcionando.
- Nenhum dado pessoal no git.

### UI

- Quatro áreas mais Publicações e Ferramentas.
- Dark-only, tokens e componentes consistentes.
- Desktop 1280px como alvo, leitura em 1024px e 390px.
- Acessibilidade AA, teclado e foco visível.

### Output

- PDF e PNG do período inteiro.
- Cores de membro estáveis.
- Nome da igreja e subtítulo configuráveis.
- Sem logo e sem XLSX. CSV existe como dados, não como documento.

### Qualidade

- `make check` e `make ui-check` verdes.
- Sem erro de console ou requisição 5xx.
- Testes de importação, solver, API, publicação, CSV round-trip, continuidade entre períodos e UI.
- CI verde no GitHub Actions.

### Git

- Branch por fatia, commits convencionais e merge após aprovação.
- `docs/decisions.md` atualizado.
- Plano, design e produto versionados.

## 15. Riscos e mitigação

| Risco | Impacto | Mitigação |
| --- | --- | --- |
| Perda de dados na migração | Alto | Backup antes, importador idempotente, testes com os CSVs reais |
| Solver inviável sem explicação | Alto | Pré-validação, diagnóstico por relaxação e ações sugeridas |
| UI inconsistente gerada por IA | Médio | `DESIGN.md`, componentes, detector e loop de visão |
| Output cortado ou feio | Médio | Renderer cedo, dados reais, snapshots e revisão |
| Escopo crescer | Médio | Não objetivos, fases e cortes explícitos |
| Contraste ruim no dark | Médio | Tokens, axe e revisão manual |
| Performance do solver | Médio | Job assíncrono, limite de tempo e medição |
| Histórico inconsistente | Alto | Query única, somente publicados, testes de janela rolante |
| Pessoa escalada em sequência na virada de período | Alto | Cadeia de publicações no solver, preferência de continuidade, teste de fronteira |
| CSV round-trip perder ou duplicar dados | Médio | IDs estáveis, chave natural, prévia, transação e teste de ida e volta |
| Git ruidoso | Baixo | Branches curtas, commits pequenos e mensagens convencionais |

## 16. Primeiros passos

1. Revisar este plano e registrar a aprovação em `docs/decisions.md`.
2. Criar a branch `chore/foundation`.
3. Rodar `python3 -m pytest` com o Python do sistema e commitar a árvore atual como baseline.
4. Criar `pyproject.toml`, `Makefile`, `AGENTS.md` e `docs/decisions.md`.
5. Instalar o Impeccable no projeto e rodar `init` para `PRODUCT.md`.
6. Escrever o schema SQLite, incluindo `continuity_weight` e a cadeia de publicações, e a migration inicial.
7. Construir o importador e rodar contra os dados atuais em um banco temporário.
8. Refatorar os serviços de demanda, histórico, continuidade, solver, publicação e CSV.
9. Criar a API mínima e os primeiros testes, incluindo a fronteira entre períodos.
10. Montar o Playwright, o seed e o primeiro pacote de revisão, com um cenário de dois períodos conectados.

O primeiro pacote de revisão deve mostrar: schema, resultado da importação, contrato da API, direção visual do shell, o primeiro screenshot do app vazio e o resultado do teste de fronteira entre dois períodos.
