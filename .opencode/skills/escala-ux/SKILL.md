---
name: escala-ux
description: Orienta decisões de fluxo e de tela no app local de escala de cultos. Use ao criar, revisar ou criticar uma tela, ao decidir onde uma ação mora, ou ao julgar se uma mudança ajuda o usuário a chegar em publicar e exportar. Para craft visual, combine com a skill impeccable.
---

# Escala: fluxo e telas

O produto existe para uma coisa: montar a escala de um período, publicar e exportar.
Toda tela serve a esse caminho. Uma mudança que não aproxima o usuário de "escala publicada"
é ruído, mesmo que seja bonita.

## As quatro etapas

O app tem uma trilha fixa, na ordem, e a navegação mostra o estado real de cada etapa.

1. **Período**: intervalo, recorrência semanal, datas avulsas, ajustes do solver.
2. **Equipe**: membros, papéis, limite por pessoa e indisponibilidade.
3. **Escala**: resolver, editar célula, fixar, conferir conflitos.
4. **Publicar**: checklist, publicar, PDF/PNG/CSV e histórico.

Modelos e Ferramentas são base, não etapas. Ficam no fim da navegação.

Regra de ouro: uma etapa só está concluída quando o app consegue provar. Período precisa de
datas, Equipe precisa de gente com papel, Escala precisa de vaga obrigatória preenchida sem
conflito, Publicar precisa de status publicado. Nunca marque uma etapa como pronta por suposição.

## Modelo de interação

Duas gramáticas, e misturar as duas confunde:

- **Rascunho com Salvar**: o Período. Nome, intervalo, recorrência, avulsas e regras formam um
  rascunho. Nada é gravado até Salvar, e sair com alteração pendente pede confirmação.
- **Imediato**: Equipe e Escala. Cada clique persiste na hora, com desfazer quando fizer sentido.

Se uma tela nova não for claramente uma das duas, ela está errada.

## Regras de dados que a interface não pode contradizer

- Data na tela é `dd/mm/yyyy`; no banco e na API é ISO `YYYY-MM-DD`.
- O único limite de carga é por membro: N escalas em qualquer janela de 30 dias. Não existe
  janela editável no período.
- Data avulsa tem origem própria e precisa de marca visual. Data que sobreviveu à remoção de
  um dia da recorrência porque tinha pino ou troca manual também precisa de marca.
- Indisponibilidade não se cria no passado. Fora do período é permitido, mas fica visível.
- Celular é leitura: sem resolver, sem publicar, sem editar célula.

## Gates de publicação

Publicar bloqueia: vaga obrigatória aberta, membro indisponível, membro sem o papel,
duas vagas no mesmo dia para a mesma pessoa e limite de 30 dias estourado.
Continuidade é preferência, nunca bloqueio.

## Checklist de revisão de tela

1. O usuário sabe em que etapa está e o que falta para a próxima?
2. A ação principal da tela é a mais óbvia? Existe uma só?
3. Todo estado tem desenho: vazio, carregando, erro, sucesso, rascunho sujo, publicado.
4. Erro aparece onde o usuário agiu, com o que fazer, não só "Erro 500".
5. Nenhuma informação desaparece sem aviso: data fora do período, data removida, item mantido.
6. Densidade de painel: 32px de controle, 40 a 44px de linha, 4px de grade.
7. Contraste e foco não dependem só de cor; status tem texto.
8. `make check` e `make ui-check` verdes; screenshots em 1440 e 1024 olhados.

## Craft visual

A direção visual, os tokens e os limites estão em `DESIGN.md`. Para decidir forma, tipografia,
cor e movimento, carregue a skill `impeccable` e trabalhe no modo Operate: precisão e discrição,
não expressão.
