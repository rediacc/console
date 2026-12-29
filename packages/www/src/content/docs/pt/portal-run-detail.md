---
title: Detalhes da execução no portal
description: A página de uma execução, com estado, autor, duração, passos e saída, e os botões Executar novamente e Executar agora.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: pt
sourceHash: "774576272a299b44"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Detalhes da execução no portal

Cada execução guardada tem uma página em **/account/console/runs/:runId**, que se alcança pelo link **Detalhes do job** numa linha de [Execuções](/pt/docs/portal-runs). O título diz "comando em máquina", com o ID da execução em letra pequena logo abaixo.

## Configuração bloqueada

A saída de uma execução é encriptada com a chave de configuração da organização. Enquanto a configuração está bloqueada, a página mostra apenas um cadeado e **Desbloqueie para ver esta execução**, com o pedido de desbloqueio. Nada da execução é lido nem desenhado antes do desbloqueio, porque até o comando e o estado revelariam o que foi executado.

## Dados

Depois de desbloqueada, a página lista:

- **Estado**, como texto e como selo.
- **Executada por**, o utilizador com sessão iniciada ou um colega de equipa.
- **Início**, na hora local do navegador.
- **Duração**, ou **Em andamento** enquanto a execução continua.
- **Código de erro**, para uma execução que falhou.

Por baixo dos dados está o cartão da execução. O chat e a página de um comando mostram uma execução com o mesmo cartão.

## Resultado e saída

O cartão tem dois separadores:

- **Execução** mostra os passos, com o tempo de cada passo que o reportou, e o resultado. Uma execução que falhou diz porquê e o que deixou para trás.
- **Saída** mostra o texto tal como foi impresso, no máximo os últimos 8 KB. **Copiar** leva-o para a área de transferência, e o botão passa a dizer **Copiar (parcial)** quando a saída era maior.

A saída guardada de um comando que o assistente executou abre-se premindo uma vez **Mostrar a saída**, pois pode conter valores que foram ocultados ao assistente. Uma execução que não imprimiu nada diz **Não foi registada nenhuma saída.** Uma saída que a chave atual não abre diz **Não foi possível abrir a saída.**

## Uma tarefa que continua

Uma execução desanexada que ainda está a decorrer acompanha a sua tarefa na máquina, e os passos aparecem no cartão à medida que chegam. Uma execução terminada nunca consulta o executor, para que uma máquina que já não conhece a tarefa não transforme uma resposta guardada em erro.

## Executar novamente e Executar agora

**Executar novamente** escreve na caixa de texto do assistente a linha de comando guardada e não executa nada, por isso todas as verificações habituais continuam a valer quando se prime Enter. As opções que o mascaramento de segredos removeu ficam vazias e aparecem em **Introduza novamente**, e as opções que esta versão já não tem são descartadas e também citadas. O botão espera que a execução responda e fica desativado, com o motivo, quando o comando deixou de existir.

**Executar agora** só aparece para o autor da execução, e apenas para um comando que não seja destrutivo e não tenha tido argumento mascarado. Um clique envia os argumentos guardados e abre a página da nova execução. Numa execução iniciada pelo assistente, aparece **Abrir a conversa** no lugar.

## Execuções indisponíveis

Uma execução apagada após 30 dias, que nunca existiu ou que pertence a uma equipa que quem consulta não pode ver recebe uma única página neutra: **Esta execução não está disponível. As execuções são guardadas durante 30 dias.** com o link **Voltar às tarefas**. A resposta é a mesma em cada caso, por isso não revela nada sobre as execuções de outra equipa. Uma leitura que falha por outro motivo mostra uma frase e **Recarregar**, que apenas lê de novo.
