# Design

Contrato visual do app local de escala. Dark only. Ferramenta de trabalho, não landing page.

## Direção

Referência: `auto.sh`. Superfícies near-black, bordas hairline, tipografia grotesca com números tabulares, hierarquia alta. A densidade é de painel operacional: linhas de tabela de 40 a 44px, controles de 32px, respiro curto e consistente.

## Tokens

| Token | Valor | Uso |
| --- | --- | --- |
| `--bg` | `#0A0A0B` | fundo do app |
| `--surface` | `#141518` | cards, tabelas, sidebar |
| `--surface-alt` | `#18191d` | zebra de linhas alternadas |
| `--surface-raised` | `#1C1D21` | popovers, modais, hover |
| `--surface-sunken` | `#0F1012` | cabeçalhos fixos, poços |
| `--border` | `rgba(255,255,255,0.10)` | hairline padrão |
| `--border-strong` | `rgba(255,255,255,0.18)` | foco e separadores |
| `--text` | `#F4F4F5` | texto primário |
| `--text-muted` | `#A1A1AA` | secundário |
| `--text-faint` | `#8B8B94` | terciário, metadados |
| `--accent` | `#D4FF4F` | ação primária e seleção |
| `--accent-ink` | `#141518` | texto sobre accent |
| `--success` | `#4ADE80` | publicado, válido |
| `--warning` | `#FBBF24` | aviso, continuidade |
| `--danger` | `#F87171` | conflito, erro |
| `--info` | `#7DD3FC` | informação neutra |

Cores de membro vêm do banco em pastel e só aparecem em células, chips e legenda.

## Tipografia

- Interface: **Source Sans 3** (fallback `ui-sans-serif`, `system-ui`).
- Títulos e nome do período: **Bricolage Grotesque**, tracking -0.025em.
- Números, datas, ids e atalhos: **Source Sans 3** com `font-variant-numeric: tabular-nums`. Sem fonte mono.
- Escala: 13,5, 14,5, 15, 16,5 e 22px. Corpo em 15px; tabela e metadados em
  13,5px; controles em 14,5px; títulos de página em 22px. Mínimo absoluto de 13,5px.
- Peso: 400 normal, 500 ênfase, 600 títulos. Sem 700 exceto no nome da igreja do PDF.
- Linha: 1.4 no corpo, 1.2 em títulos.

## Espaçamento e forma

- Grade de 4px. Gaps comuns: 4, 8, 12, 16, 24, 32.
- Raios: 8px em superfícies, 6px em botões e inputs, 4px em badges.
- Sombra quase nula. Profundidade vem de borda e superfície.
- Movimento: 120 a 160ms, `ease-out`, só para estado.

## Layout

- Sem barra lateral. A base (Publicações, Modelos, Ajustes) fica na barra do topo.
- Top bar de 56px com marca, período atual, intervalo, vagas, conflitos e a base.
- O seletor de período vive na aba Período, não no topo.
- Trilha de 48px logo abaixo, com as quatro etapas em círculos conectados.
- Conteúdo com padding de 24px; a grade ocupa a largura toda.
- Inspetor lateral de 320px, recolhível; em 1024px vira sheet.
- Período em coluna única de até 880px: intervalo, recorrência e datas, nessa ordem.
- Em 390px: sidebar some, a trilha permanece, a grade rola na horizontal e a edição fica desabilitada.

## Componentes

- Botão primário: fundo accent, texto escuro, 32px de altura.
- Secundário: superfície elevada com borda hairline.
- Ícone: 32x32, sem fundo até hover.
- Input: 32px, borda hairline, foco accent de 1px e ring suave.
- Campo de data: texto com máscara `dd/mm/aaaa` e botão de calendário de 32px.
- Calendário: popover de 268px em `surface-raised`, células de 32px, dia em Source Sans 3 com números tabulares,
  hoje com ponto accent, selecionado com fundo accent, fora do intervalo a 40% e não clicável.
- Data avulsa: borda esquerda `info` na lista e badge "avulsa"; data mantida por pino usa
  badge "mantida" em `warning`.
- Etapa da trilha: círculo de 22px, conector de 16px, número em tabular nums. Concluída enche o
  círculo de accent com check escuro; pendente fica em borda hairline; erro usa `danger`.
  O conector antes de uma etapa concluída usa accent; para uma etapa pendente, `line-strong`.
- Sem período: Escala e Publicar mostram Lock e ficam desabilitadas na trilha. As rotas `/` e
  `/publicar` redirecionam para Período.
- Período vazio: só o CTA central Criar período. O cabeçalho não repete a ação.
- Quadro de página: todas as abas usam o mesmo contêiner centralizado, `max-w-5xl`, com 16px de
  gutter no mobile e 24px a partir de `lg`.
- Um único lugar para publicar e exportar: a etapa Publicar. A Escala só leva até ela.
- Publicações é uma página da base, com PDF, PNG e CSV gerados sob demanda. "Ver escala
  publicada" abre a prévia somente leitura, sem trocar o período atual.
- Cada etapa termina com a saída para a próxima no mesmo lugar: último botão da barra,
  variante secundária, rótulo "Próximo: ...".
- Data ajustada individualmente carrega a marca "ajustada" e sobrevive à remoção do dia da semana.
- A grade de indisponibilidade rola nos dois eixos e mantém cabeçalho e coluna de membro fixos.
- Intervalo: painel recolhido por padrão, com resumo das datas e chevron no cabeçalho.
- Escala: barra compacta com Filtros e Ajustes. Os filtros ficam recolhidos por padrão e
  reúnem Carga, Conflitos e Vagas abertas. Os ajustes do solver vivem em diálogo próprio.
- Publicar: checklist em coluna única e rodapé de ação com resumo e botão.
- Badge: 20px de altura, 4px de raio, ícone + texto.
- Tabela: cabeçalho sunken fixo, linhas com borda inferior e alternância de superfície
  mínima entre linhas, hover `surface-raised`.
- Célula de escala: pastel com texto escuro, pino à direita, alerta no canto. Arrastar troca
  ou move; a célula de origem perde o anel de foco durante o arrasto.
- Empty state: ícone de linha, uma frase, uma ação.

## Regras

- Toda ação destrutiva pede confirmação com o impacto escrito.
- Status nunca depende só de cor.
- Foco visível em tudo que é interativo.
- Nada de hero, vidro, gradiente decorativo, ilustração ou cartão com sombra pesada.
- Nenhum hex fora dos tokens, exceto cores de membro.
- Copy em pt-BR, datas em `DD/MM/YYYY`.
- Sem fonte mono. Números e datas alinham com `tabular-nums` na própria Source Sans 3.

## PDF e PNG

- A4 paisagem, margem de 12mm.
- Fundo branco; o app é escuro, o documento é claro.
- Nome da igreja em 18px, subtítulo em 10px, período e geração em 9px.
- Cabeçalho de tabela em cinza claro; células de membro em pastel com texto `#1F2937`.
- Rodapé com legenda de membros, página e atualização.
- Nenhum logo.
