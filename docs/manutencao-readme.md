# Manutenção da seção de funcionalidades do README

Regra criada na [issue #46](https://github.com/helioricardo/escritorio-virtual-openbot/issues/46), a pedido do Hélio: o README apresenta o projeto e mostra cada funcionalidade entregue, com print real. Essa seção é mantida continuamente, não só uma vez.

## A regra

Toda issue ou PR que **mudar o que aparece na cena** — novo elemento, estado, cor, texto, posição, interação ou painel — atualiza a seção **Funcionalidades** do `README.md` **no mesmo PR ou no PR seguinte**. Mudanças só de servidor, testes ou infraestrutura, sem efeito visível, não precisam.

Quem revisa (QA) confere este item; um PR com mudança visível sem a atualização, e sem PR seguinte registrado na issue, não está pronto para merge.

## Como atualizar

1. **Texto:** um título curto e um parágrafo de duas a quatro frases, dizendo o que a pessoa vê e para que serve. Sem jargão de implementação (nomes de função, tabelas, fases).
2. **Print:** captura real da cena, nunca a tela “Prévia · dados de exemplo”.
   - Fonte: a [URL de validação](https://apps.helioricardo.cloud/escritorio-dev/validacao/) ou um ambiente local com `OPENBOT_DB_PATH` apontando para o banco real (ou o snapshot).
   - Quando o estado real não mostra a funcionalidade (por exemplo, fila cheia), pode-se forçar os estados dos agentes reais interceptando `/api/status`; nesse caso, a legenda diz que é uma situação simulada.
   - Padrão: Chromium, 1440×900, DPR 1,5, JPEG qualidade ~86. Cenas sem painéis laterais quando o foco é um ambiente; recortes (rodapé, painel) direto do elemento.
   - Arquivos em `docs/readme/`, com nome descritivo em português (`fila-sala-do-helio.jpg`).
3. **Texto alternativo:** toda imagem tem `alt` descrevendo o que ela mostra.
4. **Data:** se um print substituir a visão geral, atualize a legenda com commit e data.
5. Se a funcionalidade mudar ou sair, ajuste ou remova a entrada e o print correspondentes.
