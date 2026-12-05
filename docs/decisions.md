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

## 2026-12-04 - Fluxo em quatro etapas

Contexto: seis abas no mesmo nível não diziam onde o usuário estava nem o que faltava para publicar.

Decisão: a navegação vira uma trilha de Período, Equipe, Escala e Publicar, com o estado real de cada etapa. Modelos e Ferramentas viram base, no rodapé. Publicações deixa de ser aba e passa a viver em Publicar.

Consequências: cada etapa prova que está pronta com dado do servidor. A tela de Publicar reúne checklist, publicação e histórico.

## 2026-12-04 - Período é rascunho, o resto é imediato

Contexto: o usuário alternou entre salvar tudo e salvar nada, e a dúvida era o que sairia perdido.

Decisão: o Período tem Salvar em lote e um diálogo de saída com "Ficar", "Sair sem salvar" e "Salvar e sair". Equipe e Escala continuam persistindo no clique.

Consequências: a lista de datas do Período é prévia até o clique, com contagem de criação e remoção. O `beforeunload` cobre o fechamento da aba.

## 2026-12-04 - Um limite só: N por 30 dias

Contexto: a janela rolante editável e o limite por membro diziam coisas parecidas e brigavam.

Decisão: `periods.limit_days` fica fixo em 30 e some da interface; `members.max_shifts` passa a ser o limite em qualquer janela de 30 dias. A edição manual usa a mesma janela do solver.

Consequências: o solver, a edição manual, o diagnóstico e a publicação concordam. Um período de 60 dias não soma dois limites.

## 2026-12-04 - Recorrência declarativa com preservação

Contexto: "Gerar datas" criava e nunca removia, então a tela escondia o que estava desmarcado.

Decisão: as datas seguem a recorrência e as avulsas. Data que sai da recorrência é removida, exceto quando tem pino ou troca manual: nesse caso sobrevive com `origin="kept"` e badge "mantida". A remoção é imediata na prévia, com desfazer pelo próprio Salvar.

Consequências: `periods.recurrence` guarda os dias escolhidos. A migration faz backfill a partir das datas existentes.

## 2026-12-04 - Data avulsa com nome livre

Contexto: culto especial não tem modelo, e criar um modelo na base só para isso suja a lista.

Decisão: `events.template_id` aceita nulo e `events.name` guarda o nome livre. A data sem modelo abre o editor de papéis e aparece na grade como o nome dado.

Consequências: PDF, CSV e grade mostram o nome; a demanda vem só de exceções.

## 2026-12-04 - Equipe em grade e fora do período visível

Contexto: escolher um membro e clicar em cartões de data escondia o todo, e data fora do período sumia.

Decisão: grade de membros por dias do período, com formulário de membro e data para qualquer dia a partir de hoje. Dias passados ficam atrás de um "Mostrar dias passados" e só podem ser limpos. Entradas fora do período ficam atrás de "Fora do período (N)".

Consequências: nada desaparece sem aviso; a grade mostra o período inteiro.

## 2026-12-04 - Campo de data próprio

Contexto: `<input type="date">` segue o locale do navegador e não garante `dd/mm/aaaa`.

Decisão: componente com máscara `dd/mm/aaaa` e calendário em popover Radix, sem dependência nova. Teclado com setas, Home/End, PageUp/PageDown, Enter e Esc; célula de hoje com ponto, selecionado com accent.

Consequências: o formato é do app, não do navegador. O campo aceita digitação e calendário.

## 2026-12-04 - Erro 500 ao salvar

Contexto: "Não foi possível salvar Erro 500" impedia fechar o período.

Decisão: `audit()` serializa o detalhe com `default=str`, porque o payload carrega `date`.

Consequências: nenhum endpoint que audita datas devolve 500. Coberto por teste.

## 2026-12-05 - Trilha no topo e sidebar recolhida

Contexto: a trilha na lateral competia com a grade e o usuário não via o fluxo como sequência.

Decisão: Período, Equipe, Escala e Publicar viram uma trilha horizontal de círculos conectados na barra do topo. A barra lateral começa recolhida, guarda só Modelos e Ferramentas e expande sob demanda. A status bar separada some; vagas e conflitos passam para a linha superior.

Consequências: a etapa concluída enche o círculo de accent; a ativa muda o rótulo e o `aria-current`; erro usa `danger`. O mobile mantém a trilha e não ganha a sidebar.

## 2026-12-05 - Publicar é o único lugar de publicar e exportar

Contexto: a Escala tinha diálogos próprios de publicar e exportar, com regras diferentes da página Publicar.

Decisão: os diálogos saem da Escala. O botão Publicar leva a `/publicar`, que concentra checklist, publicação, PDF/PNG/CSV e histórico. Exportar só habilita depois de publicado.

Consequências: um gate só, uma política de exportação só. Menos código e menos divergência.

## 2026-12-05 - Documento publicado marcado como desatualizado

Contexto: editar a escala depois de publicar deixava o PDF antigo sem aviso.

Decisão: `publications.rendered_at` guarda quando o PDF/PNG foi gerado. Se `updated_at > rendered_at`, a página Publicar mostra "Desatualizado" e pede nova geração. Edição manual, pino e mudança de vagas atualizam `updated_at`.

Consequências: o usuário sabe quando o arquivo compartilhado não corresponde mais à escala.

## 2026-12-05 - Correções de pipeline

Contexto: a auditoria encontrou caminhos que perdiam dados ou divergiam entre solver, edição e publicação.

Decisão:
- A janela de publicação considera só janelas que contêm datas do período, não o histórico inteiro.
- Trocar o modelo de uma data não remove vaga preenchida em silêncio: a operação é bloqueada com a lista de pessoas.
- `set_custom_demand` invalida a relação de demandas antes de recalcular as vagas.
- PATCH parcial de período preserva as datas avulsas existentes.
- `template_id` e `role_id` inexistentes devolvem 400; `IntegrityError` devolve 409.
- Período sem datas ou sem vagas não publica.
- CSV de eventos e de publicação carrega `recurrence`, `name`, `origin` e `mandatory`; a importação deriva a recorrência.
- O downgrade da migration de recorrência é bloqueado se houver data sem modelo.

Consequências: o pipeline falha com mensagem, não com 500, e não apaga trabalho manual sem aviso.

## 2026-12-05 - Topo sem barra lateral e seletor na etapa

Contexto: a barra lateral ainda competia com a grade, e o seletor de período no topo permitia trocar de contexto sem passar pelo fluxo.

Decisão: a barra lateral some. Publicações, Modelos e Ferramentas vão para a barra do topo, ao lado de vagas e conflitos. O topo só mostra o período atual e o intervalo; o seletor de período vive na aba Período. Cada etapa termina com um link explícito para a próxima.

Consequências: menos superfície fixa, mais foco na etapa atual. O usuário sempre sabe onde está e qual é o próximo passo.

## 2026-12-05 - Tipografia própria

Contexto: Geist em tudo deixava a interface genérica.

Decisão: Bricolage Grotesque para títulos e nome do período, Instrument Sans para a interface e JetBrains Mono para números e datas. A escala mínima sobe para 12px em metadados.

Consequências: a hierarquia fica visível sem depender de caixas e badges.

## 2026-12-05 - Data individual, publicações e documento

Contexto: trocar o modelo de uma data mudava todas as do mesmo dia da semana; o histórico ocupava a tela de Publicar; e o PDF só existia se tivesse sido gerado antes.

Decisão:
- Trocar o modelo de uma data cria um ajuste só dela (`origin="kept"`). Ela sobrevive à remoção do dia da semana e aparece como "ajustada".
- O histórico sai de Publicar e vira a página Publicações, na base.
- PDF, PNG e CSV são gerados sob demanda ao baixar, inclusive para publicações antigas.
- Despublicar vive só em Publicações.

Consequências: uma data especial não contamina as outras; o documento nunca fica preso a uma geração antiga; Publicar fica só com o gate e o download.

## 2026-12-05 - Arrastar na escala

Contexto: editar cada vaga pelo inspetor é lento para trocas simples.

Decisão: células preenchidas podem ser arrastadas. Soltar sobre outra pessoa troca as duas; soltar em vaga vazia move. O servidor valida papel, indisponibilidade, dia e limite como na edição manual.

Consequências: troca rápida sem abrir o inspetor. O erro continua aparecendo em toast quando o movimento é inválido.

## 2026-12-05 - Publicação abre em leitura, não no fluxo

Contexto: "Abrir escala" em Publicações trocava o período atual e devolvia o usuário ao fluxo de edição, misturando histórico com trabalho em andamento.

Decisão: "Ver escala publicada" abre a prévia somente leitura da publicação, com datas, eventos e escalas, sem trocar o período atual. PDF, PNG e CSV continuam na mesma linha. Editar o período continua sendo uma ação explícita na aba Período.

Consequências: o histórico não sequestra o contexto; a prévia mostra o que foi publicado e o fluxo segue separado.

## 2026-12-05 - Modo do intervalo lembrado por período

Contexto: criar um período por duração e reabrir mostrava "ponto a ponto".

Decisão: o modo escolhido na criação é guardado por período no navegador e restaurado ao abrir. O intervalo continua sendo a fonte da verdade; o modo é só a forma de edição.

Consequências: a tela de criação e a de edição contam a mesma história.

## 2026-12-05 - Próximo passo no canto direito

Contexto: o botão da próxima etapa mudava de posição e de estilo entre Período, Equipe e Escala.

Decisão: em todas as etapas o próximo passo é o último botão da barra, com o rótulo "Próximo: ..." e variante secundária.

Consequências: o olho encontra a saída no mesmo lugar.

## 2026-12-05 - Nomes explícitos no solver e no inspetor

Contexto: "Continuidade" não dizia o que o controle fazia.

Decisão: o peso do solver passa a se chamar "Evitar repetição" (e "Evitar repetição padrão" em Ferramentas). O bloco do inspetor que lista a publicação anterior e as últimas escalas passa a se chamar "Escalas anteriores".

Consequências: o rótulo descreve o efeito, não a abstração.

## 2026-12-05 - Contrato visual rework: tokens, escala e espaçamento

Contexto: a auditoria encontrou hex inline, texto abaixo do piso tipográfico, gaps fora da grade de 4px e controles com altura inconsistente.

Decisão:
- Token `--surface-alt` (#18191d) para zebra de linhas alternadas, substituindo hex inline.
- Piso tipográfico absoluto de 12px; todo texto de 11px sobe para 12px.
- Gaps padronizados na grade de 4px: `gap-2` (8px) e `gap-3` (12px) substituem `gap-1.5` e `gap-2.5`.
- Botão sm sobe de 28px (h-7) para 32px (h-8), alinhado ao contrato de controles.
- Dependências Geist removidas do package.json (não usadas).
- "Ferramentas" renomeado para "Ajustes" na barra superior.
- Subtítulos adicionados às páginas Publicar e Publicações.

Consequências: hierarquia visual consistente, sem valores arbitrários fora dos tokens. O pacote de revisão em `out/review/latest/` mostra o resultado.

## 2026-12-05 - Remoção do pipeline legado

Contexto: o app web passou a ser o caminho principal, mas o fluxo antigo de CLI e CSV continuava na raiz, nos testes e nas dependências.

Decisão: remover `main.py`, `export_pdf.py`, `src/config.py`, `src/exporter.py`, `src/generate_schedule_skeleton.py`, `src/loader.py`, `src/model.py`, `src/solver.py`, `src/utils.py`, `src/importer.py`, os testes correspondentes, `example/` e os CSVs antigos de `data/`. Saem também `pandas`, `colorama` e `tabulate`. O helper de normalização de nome passou para `src/services/common.py`. No frontend, saem helpers, tipos e dependências sem uso (formulários e pacotes Radix não utilizados).

Consequências: um caminho só para montar e publicar a escala. O SQLite continua a fonte da verdade; CSV segue como intercâmbio em Ajustes e Publicações. `docs/plan.md` e o plano do rework saem; `docs/decisions.md`, `PRODUCT.md` e `DESIGN.md` ficam como contrato.

## 2026-12-05 - Fontes: Bricolage, Source Sans 3 e IBM Plex Mono

Contexto: a Bricolage dava personalidade aos títulos, mas a Instrument Sans e a JetBrains Mono deixavam o corpo e os números genéricos e um pouco largos. A comparação de pares mostrou que a Source Sans 3 lê melhor em 12px e a IBM Plex Mono dá aos números o mesmo caráter técnico do resto.

Decisão: manter Bricolage Grotesque nos títulos e no nome do período, trocar a interface para Source Sans 3 e os números, datas e contagens para IBM Plex Mono. As fontes vêm do Fontsource, embarcadas no build, sem CDN.

Consequências: a tabela fica mais legível em densidade e os números ganham personalidade sem competir com o texto. O `DESIGN.md` registra o trio; a página local de comparação foi removida.

## 2026-12-05 - Sem fonte mono

Contexto: a IBM Plex Mono em datas e contagens dava um ar de painel de desenvolvedor, e a Source Sans 3 já entrega dígitos de largura fixa.

Decisão: remover a IBM Plex Mono e o token `--font-mono`. A classe `.num` passa a usar apenas `font-variant-numeric: tabular-nums` na Source Sans 3.

Consequências: o app fica com duas fontes, Bricolage Grotesque e Source Sans 3. O alinhamento de números e datas continua, sem mono.

## 2026-12-05 - Escala tipográfica 10% maior

Contexto: a interface parecia pequena em 1440px, principalmente a tabela e os metadados em 12px.

Decisão: subir a escala em cerca de 10%. Metadados e tabela vão para 13,5px; controles para 14,5px; corpo para 15px; títulos de painel para 15px; nome do período para 16,5px; título de página para 22px.

Consequências: a leitura fica mais confortável sem sair da densidade de painel. A escala do `DESIGN.md` passa a refletir os valores reais.

## 2026-12-05 - Intervalo recolhido por padrão

Contexto: o intervalo já é preenchido na criação do período, então o painel aberto ocupava espaço e empurrava recorrência e datas para baixo.

Decisão: o painel Intervalo começa recolhido, mostra o resumo das datas no cabeçalho e alterna por um chevron. O seletor de modo só aparece quando o painel está aberto.

Consequências: a edição começa direto na recorrência, sem perder o contexto do intervalo. O resumo mantém as datas visíveis mesmo fechado.

## 2026-12-05 - Ajustes do solver na Escala

Contexto: participação total e evitar repetição são decisões de resolução, mas viviam no rascunho do Período, longe do botão Resolver.

Decisão: os dois ajustes saem do Período e passam para um diálogo "Ajustes do solver" na Escala. O salvamento é imediato no período, com confirmação por toast.

Consequências: o Período fica só com datas e recorrência. A Escala concentra resolver, ajustar o solver e publicar.

## 2026-12-05 - Filtros recolhidos na Escala

Contexto: Conflitos e Vagas abertas ocupavam uma barra fixa, e a Carga vivia no rodapé, separada e sempre visível.

Decisão: os três filtros passam para uma seção "Filtros" toggleable, oculta por padrão. A barra compacta mostra Filtros, Ajustes e a contagem de datas; a seção aberta mostra Carga, Conflitos e Vagas abertas. O rodapé de Carga some. Quando o filtro esvazia a grade, aparece um estado vazio com "Limpar filtros".

Consequências: a grade ganha altura e os filtros ficam no mesmo lugar, com o número de filtros ativos visível mesmo com a seção fechada.

## 2026-12-05 - Gate de publicar em coluna única

Contexto: o checklist ficava à esquerda e o botão Publicar numa coluna à direita, com o link Corrigir e o botão em alturas diferentes.

Decisão: o checklist ocupa a largura toda e a ação fica num rodapé do painel, com resumo à esquerda e botão à direita. O texto de apoio fica sob o resumo, não sob o botão.

Consequências: Corrigir, resumo e Publicar alinham na mesma coluna. No mobile, o rodapé empilha.

## 2026-12-05 - Quadro de página único

Contexto: Período usava `max-w-4xl` alinhado à esquerda, Escala, Equipe, Modelos e Ajustes ocupavam a largura toda, e só Publicar e Publicações tinham um quadro centralizado.

Decisão: extrair `PageContainer` com `max-w-5xl`, centralizado, 16px de gutter no mobile e 24px a partir de `lg`. Todas as abas passam a usar o mesmo quadro, inclusive a Escala. O cabeçalho, as barras e o conteúdo alinham na mesma coluna. A tabela da Escala fica em 976px de conteúdo e ainda cabe sem rolagem a 1024px.

Consequências: a navegação entre abas não muda de eixo nem de largura. Em telas largas sobra margem simétrica; em telas estreitas fica o mínimo de 16px.

## 2026-12-05 - Conector do stepper concluído

Contexto: as bolas concluídas ficavam verdes, mas o traço entre elas continuava cinza, quebrando o caminho visual.

Decisão: o conector antes de uma etapa concluída usa `accent`. O traço para uma etapa pendente continua `line-strong`.

Consequências: o caminho entre etapas concluídas fica contínuo e não sugere que a próxima etapa já foi feita.

## 2026-12-05 - Sem período, Escala e Publicar bloqueadas

Contexto: sem período, a trilha permitia entrar em Escala e Publicar, que mostravam um estado vazio e repetiam a ação de criar período.

Decisão: quando não existe período, Escala e Publicar mostram Lock, ficam desabilitadas e as rotas `/` e `/publicar` redirecionam para Período. O cabeçalho do Período vazio perde o botão Novo período; fica só o CTA central Criar período. Com período existente, o botão do cabeçalho volta.

Consequências: o único caminho a partir do zero é criar o período. Não há tela intermediária nem ação duplicada.

## 2026-12-05 - Mobile editável

Contexto: o telemóvel era tratado como leitura, com campos desabilitados e ações escondidas. Isso impedia criar período, editar a equipe, resolver e publicar pelo celular.

Decisão: remover o gate de desktop. Período, Equipe, Escala, Modelos, Publicações e Ajustes ficam editáveis no telemóvel. A Escala vira uma lista de cartões por data e a Equipe uma lista de cartões por membro; a tabela continua no desktop. A trilha vira uma grade 2x2 com os detalhes visíveis, e a barra base mostra os rótulos. A grade de indisponibilidade mantém a rolagem horizontal porque compara datas.

Consequências: o fluxo inteiro funciona no telemóvel, sem esconder ações. Esta decisão substitui “Celular é leitura”, de 2026-12-04.

## 2026-12-05 - Um item aberto, recibo e histórico editável

Contexto: o fluxo ainda tratava períodos publicados como contexto selecionável, mantinha o usuário na tela da publicação passada e mostrava um selo "Desatualizado" que parecia defeito.

Decisão:
- Existe um único item aberto: uma publicação nova em preparação ou uma publicação passada aberta para edição. "Rascunho" sai do vocabulário da interface; o topo diz "Em preparação".
- Publicados não aparecem no fluxo e não são selecionáveis. Entram só pelo Histórico, em "Editar escala".
- Publicar ou atualizar mostra um recibo fora do fluxo, com PDF, PNG e CSV, "Ver publicações" e "Concluir". O item é fechado no recibo; "Concluir" leva ao Período vazio.
- A página Publicações vira Histórico. O detalhe mantém a prévia somente leitura, os downloads, "Editar escala" e "Despublicar". Despublicar devolve o período como item aberto.
- O checklist usa bolinhas em vez de checks, com textos diretos. O bloco Documento e "Gerado a partir do banco" saem de Publicar.
- "Escala atualizada em ..." aparece só no cartão do Histórico, quando `updated_at > published_at`.
- O servidor garante um único período não publicado. Republicar sem alterações não mexe em `updated_at`.

Consequências: publicar termina num estado limpo, sem reabrir a publicação passada. Editar é uma sessão explícita que começa no Histórico e termina ao sair do fluxo. Esta decisão substitui o selo "Desatualizado" e o seletor de período na etapa.
