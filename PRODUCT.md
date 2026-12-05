# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

FastAPI + SQLite no backend, React com TypeScript e Vite no frontend. App local em `localhost`, sem login.

## Users

O secretário de escala de uma igreja local, que hoje monta a escala em planilha e PDF. Ele conhece os voluntários, os papéis (sonoplastia, louvor, projeção) e os cultos da semana. Um líder de louvor e os próprios voluntários consultam a escala publicada, principalmente no celular.

## Product Purpose

Montar, ajustar, publicar e compartilhar a escala de um período inteiro sem editar arquivos nem rodar scripts. Sucesso é fechar o ciclo mensal pela interface, com conflitos visíveis, histórico respeitado e um PDF/PNG pronto para enviar.

## Positioning

O produto combina um solver de restrições com a cadeia de publicações da própria igreja: a escala de um período continua a anterior, e a continuidade é uma preferência explícita, não uma regra escondida. É uma ferramenta de trabalho local, não uma plataforma de gestão de igreja.

## Operating Context

- Uso local, uma pessoa, sem conta e sem rede.
- Desktop e telemóvel com a mesma edição; no telemóvel, a Escala e a Equipe usam cartões e a grade de indisponibilidade rola na horizontal.
- Calendário de cultos definido por recorrência semanal (por exemplo, quarta e domingo) com exceções por data.
- Indisponibilidades são marcadas por membro e por data.
- O documento oficial é PDF; o PNG serve para compartilhar em grupos.
- O histórico é a sequência de publicações entre períodos, não versões do mesmo período.

## Capabilities and Constraints

- SQLite é a fonte da verdade; CSV importa e exporta dados, mas não é a superfície de edição.
- Um período ativo por vez, com data inicial, data final, rótulo e status.
- Membros têm papéis, limite de escalas e cor estável.
- O solver respeita indisponibilidade, papel, uma escala por dia, limite por janela, participação total e pinos.
- Continuidade entre períodos é penalidade soft; nunca torna alguém inelegível.
- Publicação é única por período e editável no lugar.
- Sem XLSX, sem integração com calendário, sem visão semanal, sem logo e sem app desktop.

## Brand Commitments

Nome do app: Escala. Voz direta em pt-BR. Sem logotipo no output. O nome da igreja e o subtítulo são configuráveis e aparecem no PDF/PNG.

## Evidence on Hand

`data/` contém os CSVs reais do fluxo atual (membros, templates, escala, indisponibilidades, histórico). Eles são dados pessoais e ficam fora do git. O seed de demonstração é fictício e versionado.

## Product Principles

1. A escala é o artefato; tudo o mais existe para produzi-la e publicá-la.
2. Conflito precisa de nome, motivo e caminho de correção, nunca só de cor.
3. O histórico conecta períodos; editar o passado muda o futuro, não reescreve o passado.
4. O documento deve parecer cuidado e legível no celular.
5. O app é local e previsível: sem login, sem nuvem, sem surpresa.

## Accessibility & Inclusion

Contraste AA, navegação por teclado na grade, foco visível, status com ícone e texto. Leitura confortável em 390px.
