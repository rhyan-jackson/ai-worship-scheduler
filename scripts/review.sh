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
  echo "1. A grade de Escala está legível e as cores de membro permanecem estáveis."
  echo "2. O inspetor mostra elegibilidade, última escala publicada e o aviso de continuidade sem bloquear."
  echo "3. Período, Equipe, Modelos, Publicações e Ferramentas mantêm a mesma densidade e hierarquia."
  echo "4. O PDF/PNG do período inteiro continua legível e sem nomes cortados."
  echo
  echo "## Arquivos"
  echo
  ls -1 out/review/latest/*.png | sed 's#^#- #'
} > out/review/latest/README.md
echo "Pacote em out/review/latest/"
