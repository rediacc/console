---
title: IA no Portal Web
description: O chat do assistente da consola, a lista de fornecedores de IA e a página de utilização e créditos de IA no portal web do Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: pt
sourceHash: "07363a9a4d1aebb3"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

O portal web inclui três páginas de IA: o chat do assistente, a lista de fornecedores em que o chat se baseia e uma página que mostra a utilização de modelos e o saldo de créditos da IA do Rediacc. O chat lê o seu perfil de IA a partir da configuração encriptada, pelo que o envio fica desativado enquanto a configuração estiver bloqueada ([Armazenamento de Configuração](/pt/docs/config-storage)).

## Chat do Assistente

O chat em **/account/console/ai** é uma conversa com um modelo que pode ler e operar a infraestrutura da organização através dos mesmos comandos da [consola web](/pt/docs/web-console). Responde a perguntas como quais os repositórios que estão em execução, quando correu pela última vez cada cópia de segurança ou se algo está com problemas, e atua com base na resposta.

1. Abra o chat e escreva uma pergunta ou uma instrução. Stop termina uma resposta que ainda esteja a ser transmitida.
2. Para dispensar a indicação de um recurso, abra o chat a partir da página de uma máquina ou de um repositório, que o anexa como contexto.
3. Opcionalmente, escolha o modelo e o esforço. Ambos assumem por omissão o perfil do fornecedor e aplicam-se à mensagem seguinte.
4. Verifique cada comando que o chat retenha a aguardar aprovação. O chat mostra o comando completo, e uma aprovação executa esse comando uma vez. Algumas aprovações exigem um toque na passkey. Dangerously allow não abrange os comandos que a IA propõe ([Aprovações](/pt/docs/config-storage#approvals)).

A IA pode errar. Pergunta antes de alguns passos, e outros passos podem correr sem perguntar: lê registos e ficheiros, cria snapshots de cópia de segurança, cria forks e faz num fork alterações que podem ser anuladas. Um comando de shell permitido num fork pode eliminar ficheiros nesse fork. Tenha uma cópia de segurança testada antes de começar.

Uma mensagem editada mantém a versão anterior, e as setas de versão alternam entre ramos. As conversas são listadas por utilização recente e podem ser fixadas, reabertas e eliminadas. Abrir uma conversa guardada exige a configuração desbloqueada. Os contadores de tokens junto de uma resposta mostram os tokens de entrada e de saída, e um selo de créditos mostra o saldo quando o fornecedor é a IA do Rediacc.

## Fornecedores de IA

A lista em **/account/console/ai-providers** decide quais os modelos que o assistente pode usar. Um fornecedor é um perfil: uma predefinição (como a Anthropic ou um endpoint personalizado), um URL base, um modelo, um tamanho máximo de saída e um esforço predefinido opcional. As chaves são escritas na configuração encriptada. Se utilizar o nosso serviço de comandos alojado, este abre-as na própria memória de trabalho para chamar o seu fornecedor; o nosso servidor de conta só as armazena em forma encriptada. Se operar o seu próprio serviço, ficam nos seus servidores.

1. Selecione **Add provider**, preencha o perfil e guarde. Edit altera um perfil existente, e uma chave em branco mantém a guardada.
2. Selecione **Test**. Uma chamada real tem de usar uma ferramenta de teste e responder. O resultado mostra aprovação ou falha com um motivo, o estado HTTP, a latência e as capacidades observadas (streaming, ferramentas).
3. Selecione **Make default** para definir o perfil com que o assistente começa. **Remove** elimina-o da configuração.

Os fornecedores têm o âmbito de uma configuração. Os fornecedores da organização aplicam-se a todas as equipas que não tenham o seu, e os fornecedores da equipa têm precedência nessa equipa. Os proprietários e administradores gerem os fornecedores da organização, e os administradores de equipa gerem os da sua equipa. O bloco de política de modelos na mesma página restringe os modelos que os membros podem usar.

## Utilização e Créditos de IA

A página em **/account/ai-credits**, apresentada como o separador AI das definições da conta, mostra a utilização de modelos e o saldo de créditos da IA do Rediacc.

1. Escolha um período. Define a janela de todas as tabelas.
2. Consulte a utilização por dia, por modelo e por membro: chamadas, chamadas falhadas e tokens de entrada, de saída e em cache. Os proprietários e administradores veem todos os membros, e os membros veem apenas a sua própria.
3. Selecione **Export CSV** para transferir o período.

Nos planos que incluem a IA do Rediacc, os lotes de créditos mostram o que foi concedido, quando expira cada um e o seu estado (active, expired ou refunded). Um saldo baixo é assinalado, e os créditos são adicionados através do suporte. A página indica quando a IA do Rediacc está desativada para a organização ou em pausa para todos. A utilização nas chaves de fornecedor da própria organização também aparece aqui.

## Relacionado

- [Operações Agênticas](/pt/docs/agentic-operations)
- [Consola web](/pt/docs/web-console)
- [Armazenamento de Configuração](/pt/docs/config-storage)
