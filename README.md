# Escala

Planejador local de escala de cultos. Mantém membros, papéis e indisponibilidades em SQLite, resolve a escala respeitando limite de 30 dias e publica em PDF, PNG e CSV.

## Stack

- **API**: Python 3.11+, FastAPI, Alembic, gerenciado por `uv`
- **UI**: Node 22+, React 18, TypeScript, Vite, Tailwind CSS v4
- **Banco**: SQLite em `data/app.db` (fora do git)
- **Fontes**: Bricolage Grotesque (títulos) + Source Sans 3 (texto)

## Desenvolvimento

```bash
make install
make db-seed     # opcional: carrega dados de demonstração
make dev         # API em :8000 + Vite em :5173
```

## Produção

`make app` aplica as migrations, constrói a UI e serve tudo em `:8000` com Uvicorn.

```bash
make db-migrate
make app
```

O frontend construído fica em `web/dist/`. Para servir atrás de um proxy ou CDN, aponte a raiz para esse diretório e proxie `/api/` para o Uvicorn.

## Recomendações

- Faça backup antes de limpar ou restaurar o banco; o app oferece a opção dentro de **Ajustes**.
- `data/` e `out/` ficam fora do git. Não comprometa bancos reais nem dados pessoais.
- Desktop e telemóvel têm a mesma edição. No telemóvel, a Escala e a Equipe usam cartões para manter tudo visível; a grade de indisponibilidade continua com rolagem horizontal.
- A tela de apresentação é o ponto de entrada padrão.

## Comandos

| Comando | Efeito |
| --- | --- |
| `make install` | Ambiente Python e dependências da UI |
| `make dev` | API com reload e Vite |
| `make app` | Build e servidor único em `:8000` |
| `make check` | Linter, testes, tipo e build |
| `make ui-check` | Playwright: fluxos e acessibilidade |
| `make db-migrate` | Aplica as migrations Alembic |
| `make db-seed` | Carrega dados fictícios |
| `make review` | Screenshots em `out/review/latest/` |

## Licença

MIT.
