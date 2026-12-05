#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p out/review/latest
cd web
npx playwright test --project=desktop tests/review.spec.ts
cd ..
{
  echo "# Pacote de revisão"
  echo
  echo "- Data: $(date '+%d/%m/%Y %H:%M')"
  echo "- Commit: $(git rev-parse --short HEAD)"
  echo "- Branch: $(git branch --show-current)"
  echo
  echo "## O que verificar"
  echo
  echo "1. Topo com período atual, vagas, conflitos e a base; trilha de círculos conectados."
  echo "2. Período: seletor na própria aba, recorrência e datas com causalidade visível, ajuste por data."
  echo "3. Equipe: grade rolante de indisponibilidade alinhada aos dias."
  echo "4. Escala: cabe sem scroll, arrastar troca ou move, e o próximo passo é Publicar."
  echo "5. Publicar: gate, publicação e download de PDF/PNG/CSV sob demanda."
  echo "6. Publicações: histórico separado, com download mesmo de publicações antigas.
7. Ajustes: identidade da igreja, CSV e backups."
  echo
  echo "## Arquivos"
  echo
  ls -1 out/review/latest/*.png | sed 's#^#- #'
} > out/review/latest/README.md
echo "Pacote em out/review/latest/"
