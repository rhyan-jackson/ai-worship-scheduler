# Escala

Planejador de escala para cultos, local e de uso pessoal. O app mantém membros, papéis, modelos de culto, datas, indisponibilidades e exceções em SQLite; o solver monta a escala respeitando as regras; a publicação vira PDF e PNG.

O projeto começou como um fluxo de CLI e CSV. Ele continua no repositório como compatibilidade, mas o caminho principal agora é a interface web.

## Requisitos

- Python 3.11+
- Node 22+
- `uv` para o ambiente Python

## Começar

```bash
make install
make db-seed     # dados de demonstração; opcional
make dev         # API em :8000 e UI em :5173
```

Para abrir tudo em um único endereço:

```bash
make app         # aplica migrations, builda a UI e serve em :8000
```

O banco real fica em `data/app.db` e nunca entra no git. Para importar o estado dos CSVs antigos uma vez:

```bash
make import-legacy
```

## O que a interface cobre

- **Período**: intervalo por duração ou ponto a ponto, recorrência semanal, datas avulsas com nome livre, exceções de demanda e ajustes do solver. A tela é um rascunho com Salvar.
- **Equipe**: membros, papéis, limite por pessoa, grade de indisponibilidade do período e datas fora dele.
- **Escala**: resolver, revisar, editar célula, fixar, desfazer/refazer, publicar e exportar.
- **Publicar**: checklist do período, publicação, PDF/PNG/CSV e histórico.
- **Modelos**: demanda base de cada tipo de culto.
- **Publicações**: histórico, PDF, PNG, CSV e despublicação.
- **Ferramentas**: identidade da igreja, CSV de ida e volta, backups e restauração.

Desktop é o alvo de edição. No celular a escala é somente leitura.

## Regras do solver

- Um membro só assume papel que possui.
- Ninguém é escalado em data indisponível.
- No máximo uma vaga por dia.
- Limite de N escalas por membro em qualquer janela de 30 dias, com N definido na Equipe.
- Participação total, quando ligada.
- Pinos são respeitados em qualquer re-resolução.
- Continuidade entre períodos é uma preferência: repetir alguém em eventos próximos é permitido, mas entra no custo da função objetivo.
- Publicar bloqueia vagas obrigatórias abertas, indisponibilidade, dupla escala no dia e limite excedido.

## Fluxo

Período, Equipe, Escala e Publicar, nessa ordem, numa trilha de círculos conectados na barra do topo.
O círculo da etapa concluída fica preenchido. A base (Publicações, Modelos e Ferramentas) fica
na barra do topo; o seletor de período vive na aba Período. Cada etapa termina com um link para a
próxima. O Período é rascunho e pede confirmação ao sair sem salvar; o resto persiste no clique.
Publicar e exportar vivem na etapa Publicar; o histórico e o download ficam em Publicações.

## Dados e saída

- SQLite é a fonte da verdade. `data/` e `out/` ficam fora do git.
- CSV é um formato secundário de intercâmbio, não a superfície de edição.
- O PDF é o documento oficial; o PNG é a mesma composição rasterizada.
- O CSV de uma publicação é exportado separado do documento visual.
- Não há XLSX, integração com calendário, logo ou visão semanal.

## Comandos

| Comando | Efeito |
| --- | --- |
| `make install` | Ambiente Python e dependências da UI |
| `make dev` | API com reload e Vite |
| `make app` | Build e servidor único em `:8000` |
| `make check` | Ruff, pytest, TypeScript, build e detector |
| `make ui-check` | Playwright, fluxos e acessibilidade |
| `make db-migrate` | Alembic até a última migration |
| `make db-seed` | Dados fictícios determinísticos |
| `make import-legacy` | Importa os CSVs atuais uma vez |
| `make review` | Gera screenshots em `out/review/latest/` |

## Estrutura

```text
src/          domínio, serviços, banco, solver, PDF/PNG e CSV
api/          FastAPI
web/          React, TypeScript, Vite e Tailwind
migrations/   Alembic
docs/         plano e decisões
example/      CSVs fictícios de exemplo
```

## Fluxo antigo (compatibilidade)

`main.py`, `src/loader.py`, `src/solver.py` e `export_pdf.py` continuam funcionando para quem ainda usa `data/*.csv` e `out/`. O comportamento é o documentado no histórico do repositório. O app não escreve nesses CSVs.

## Licença

MIT. Veja `LICENSE`.
