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
  echo "1. A trilha Período, Equipe, Escala, Publicar mostra o estado de cada etapa."
  echo "2. Período: rascunho, datas avulsas com tag, recorrência vazia em período novo, calendário do campo de data."
  echo "3. Equipe: grade de indisponibilidade, dias passados ocultos e entradas fora do período."
  echo "4. Escala: coluna Dia · Data e coluna Evento com nome avulso."
  echo "5. Publicar: checklist, publicação e histórico no mesmo lugar."
  echo "6. O PDF/PNG do período inteiro continua legível, com dia da semana e nome avulso."
  echo
  echo "## Arquivos"
  echo
  ls -1 out/review/latest/*.png | sed 's#^#- #'
} > out/review/latest/README.md
echo "Pacote em out/review/latest/"
