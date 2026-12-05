# Plano de rework visual e textual

Data: 05/12/2026
Branch: feat/ui-rework

## 1. Inventário de slop (P0 = quebra global, P1 = por página, P2 = polimento)

### 1.1 Tokens e hex soltos

**P0 - Hex fora de token na Escala**
- `SchedulePage.tsx:461`: `bg-[#18191d]` inline na zebra das linhas.
- Conserto: usar token CSS `--surface-raised` ou criar variante sunken mais clara no CSS.

**P0 - Opacidade de borda inventada**
- Vários lugares usam `border-danger/30`, `border-success/30`, `border-warning/30`, `border-info/30`, `border-accent/40`, `border-accent/70`, `border-line-strong`.
- O token `--border` já tem opacidade; essas combinações criam valores não documentados.
- Conserto: manter como está se for intencional, mas documentar em DESIGN.md quais combinações são válidas.

### 1.2 Tamanhos de texto arbitrários

**P1 - PeriodPage:**
- `text-[12px]` em múltiplos lugares (metadados, badges).
- `text-[11px]` nos dias do calendário.
- `text-[13px]` em formulários.
- Conserto: alinhar à escala 12/13/14/16/24 do DESIGN.md; 11px viola o piso de 12px.

**P1 - TeamPage:**
- `text-[12px]` em células da grade.
- Conserto: dentro da escala, OK.

**P1 - SchedulePage:**
- `text-[12px]` na tabela.
- `text-[11px]` em metadados do inspetor.
- Conserto: subir 11px para 12px.

**P1 - PublishPage:**
- `text-[12px]` e `text-[13px]` misturados.
- Conserto: padronizar: corpo 13px, metadados 12px.

**P1 - PublicationsPage:**
- `text-[12px]` e `text-[15px]` para títulos.
- Conserto: título 15px está fora da escala; usar 14px ou 16px.

**P1 - TemplatesPage:**
- `text-[12px]` e `text-[13px]` misturados.
- Conserto: padronizar.

**P1 - ToolsPage:**
- `text-[12px]` e `text-[13px]` misturados.
- Conserto: padronizar.

### 1.3 Raios inconsistentes

**P0 - Badge com raio variável**
- `ui/index.tsx:88`: `rounded-[4px]` no badge (correto, conforme DESIGN.md).
- Mas vários lugares usam `rounded-[6px]` onde deveria ser 4px ou 8px.
- Conserto: revisar todos os `rounded-[Npx]` e mapear para 4/6/8.

### 1.4 Alturas de controle

**P0 - Botão sm com altura 28px (h-7)**
- `ui/index.tsx:37`: `h-7` para tamanho sm.
- DESIGN.md diz controles de 32px. h-7 = 28px.
- Conserto: mudar para `h-8` (32px) ou justificar em DESIGN.md.

**P0 - Input com altura 32px (h-8)**
- `ui/index.tsx:100`: `h-8` (correto).
- Mas Select usa `h-8` também (correto).

### 1.5 Gaps fora da grade de 4px

**P1 - Múltiplos gaps de 1.5, 2.5, 3**
- `gap-1.5` = 6px (fora da grade).
- `gap-2.5` = 10px (fora da grade).
- Conserto: usar 4/8/12/16.

### 1.6 Linhas de tabela

**P1 - SchedulePage**
- Células com `py-1` (4px) + altura implícita.
- Linha total pode ficar abaixo de 40px.
- Conserto: garantir mínimo de 40px.

### 1.7 Sombras e efeitos

**OK** - Nenhuma sombra pesada encontrada.

### 1.8 Hover/focus/disabled

**P1 - Foco visível inconsistente**
- CSS base tem `:focus-visible` com outline accent (bom).
- Mas alguns botões ghost podem perder o foco em hover.
- Conserto: verificar componente por componente.

### 1.9 Status só por cor

**OK** - Todos os status têm ícone + texto.

### 1.10 Datas fora de DD/MM/YYYY

**OK** - Todas usam `formatDate` que converte para pt-BR.

### 1.11 Duplicação

**P1 - EmptyState reimplementado?**
- Não encontrado; componente único em ui/.

**P1 - Badge reusado**
- Componente único, OK.

## 2. Tasting do autorouter.com

**Não realizado**: o browser tool precisa do OpenCode desktop app, que não está conectado nesta sessão.

Observação: o DESIGN.md já cita o autorouter.com como referência de densidade e ritmo. Sem acesso ao site, vou confiar nos padrões já estabelecidos no contrato visual atual e na auditoria de código.

## 3. Fluxo por página

### Período
- Criar período → diálogo sem frases explicativas (já feito).
- Recorrência declarativa → OK.
- Data avulsa → OK.
- Salvar em lote → OK.
- **Atrito**: nenhum fluxo escondido encontrado.

### Equipe
- Grade de indisponibilidade → rolável, OK.
- Formulário de membro → modal, OK.
- **Atrito**: botão de indisponibilidade deslocado (já corrigido).

### Escala
- Resolver → job assíncrono, OK.
- Drag-and-drop → OK.
- Inspetor lateral → OK.
- **Atrito**: nenhum.

### Publicar
- Checklist → OK.
- PDF/PNG/CSV sob demanda → OK.
- **Atrito**: badge "Rascunho" removido (já feito).

### Publicações
- Lista → OK.
- Ver escala publicada → prévia somente leitura, OK.
- **Atrito**: nenhum.

### Modelos
- Editor → OK.
- **Atrito**: nenhum.

### Ferramentas
- Configurações → OK.
- CSV import/export → OK.
- Backups → OK.
- **Atrito**: nenhum.

## 4. Clareza textual

### Rótulos incongruentes

| Atual | Proposto | Motivo |
| --- | --- | --- |
| Ferramentas | Ajustes | "Ferramentas" sugere utilitários genéricos; a tela é de configurações do app. |

### Subtítulos e textos de apoio

**Período:**
- Diálogo de criação: frases removidas (já feito).

**Equipe:**
- Subtítulo: "Pessoas, papéis e indisponibilidade." → claro.

**Escala:**
- Sem subtítulo → adicionar: "Arraste para trocar ou mover. Clique para ver detalhes."

**Publicar:**
- Sem subtítulo → adicionar: "Conferir, publicar e baixar o documento oficial."

**Publicações:**
- Sem subtítulo → adicionar: "Histórico de publicações e documentos gerados."

**Modelos:**
- Subtítulo: "A demanda base de cada tipo de culto. Exceções por data moram no Período." → claro.

**Ferramentas:**
- Subtítulo: "Configuração, intercâmbio de dados e segurança. O CSV é secundário; a fonte da verdade é o SQLite local." → longo demais.
- Proposto: "Configurações, CSV e backups."

### Mensagens de erro e aviso

**Toast de sucesso:**
- "Período criado", "Período salvo", "Membro excluído" → OK.

**Toast de erro:**
- "Não foi possível salvar", "Falha na indisponibilidade" → genérico, mas funcional.

### Jargão do solver

- "Evitar repetição" → OK (já mudado de "Continuidade").
- "Vagas abertas", "conflitos" → claro no contexto.

### Números e datas

- Formato `DD/MM/YYYY` → OK.
- Unidades explícitas: "vagas", "conflitos", "datas" → OK.

### Mobile em modo leitura

- Aviso: "Publique no desktop para liberar o documento." → claro.
- Edição desabilitada → OK.

## 5. Contrato proposto

### Escala tipográfica

Manter: 12, 13, 14, 16, 24px.
Correção: eliminar 11px, subir para 12px.

### Tokens de borda/raio/espaçamento

- Bordas: manter `rgba(255,255,255,0.10)` e `0.18`.
- Raios: 8px superfície, 6px controle, 4px badge.
- Espaçamento: grade de 4px. Eliminar gaps de 1.5 (6px) e 2.5 (10px); usar 4/8/12/16.

### Padrão único de badge/tag

- Altura: 20px.
- Raio: 4px.
- Padding: px-1.5.
- Fonte: 12px.

### Fontes

Confirmado: Bricolage Grotesque (títulos), Instrument Sans (interface), JetBrains Mono (números/datas).
Remover dependências Geist do package.json se não usadas.

## 6. Fatias propostas

Ordem de execução:

**Fatia 1 - Fundação:** tokens, fontes, escala tipográfica, espaçamento.
- Eliminar hex inline `#18191d` da zebra; criar token CSS ou variante.
- Subir todo texto de 11px para 12px.
- Padronizar gaps: eliminar 1.5 e 2.5; usar 4/8/12/16.
- Garantir altura mínima de 40px nas linhas de tabela.
- Remover dependências Geist do package.json.

**Fatia 2 - Componentes UI:** botão, input, select, badge, empty state.
- Revisar alturas: botão sm de h-7 para h-8 (32px).
- Padronizar raios em todos os componentes.
- Verificar foco visível em todos os estados interativos.

**Fatia 3 - Shell:** top bar, trilha de etapas.
- Sem mudanças identificadas; fluxo já está correto.

**Fatia 4 - Texto e rótulos:** aplicar tabela aprovada da seção 4.
- "Ferramentas" → "Ajustes" (se aprovado).
- Adicionar subtítulos às páginas que faltam.
- Encurtar subtítulo de Ferramentas.

**Fatia 5 - Páginas individuais:** Período, Equipe, Escala, Publicar, Publicações, Modelos, Ajustes.
- Padronizar tamanhos de texto por página.
- Revisar hierarquia visual.

## Definição de pronto por fatia

- `make check` e `make ui-check` verdes.
- Prints em 1440px e 1024px das telas afetadas.
- Nenhum hex novo fora dos tokens.
- Nenhuma dependência nova.
- `DESIGN.md` atualizado quando a fatia muda o contrato.

## Relatório ao fim de cada fatia

1. O que mudou, em uma frase.
2. Arquivos tocados.
3. Prints antes e depois.
4. Resultado de `make check` e `make ui-check`.
5. O que ficou de fora e por quê.
6. Próxima fatia proposta.

Depois parar e esperar revisão do usuário.
