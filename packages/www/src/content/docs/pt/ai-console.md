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
sourceHash: "ec4ebd23e579d14a"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# IA no Portal Web

O portal web inclui três páginas de IA: o chat do assistente, a lista de fornecedores em que o chat se apoia e uma página que mostra a utilização de modelos e o saldo de créditos da IA do Rediacc. Cada secção abaixo indica para que serve a página e quais são as suas ações principais.

## Chat do Assistente

O chat do assistente em **/account/console/ai** é uma conversa com um modelo que consegue ler e operar a infraestrutura da organização através dos mesmos comandos que a [consola web](/pt/docs/web-console) oferece. Serve para perguntas como quais os repositórios em execução, quando correu cada cópia de segurança pela última vez ou se algo está com problemas, e para agir com base na resposta.

Ações principais:

- **Perguntar ou dar uma instrução.** O campo de escrita envia a mensagem, e Parar interrompe uma resposta que ainda esteja em curso. As sugestões iniciais do chat vazio abrangem máquinas, repositórios, cópias de segurança e estado de saúde.
- **Adicionar contexto.** Um chat aberto a partir da página de uma máquina ou de um repositório pode anexar esse recurso, pelo que a pergunta dispensa nomes.
- **Escolher o modelo e o esforço.** Ambos os seletores assumem por omissão a definição do próprio perfil do fornecedor e aplicam-se à mensagem seguinte.
- **Aprovar comandos.** Cada comando que o assistente propõe e que altera ou elimina dados pede a sua própria aprovação: o chat mostra o comando completo, e um toque com a chave de aprovação executa exatamente esse comando, uma só vez. Isto vale em todos os modos, incluindo Dangerously allow, pelo que o assistente nunca executa um comando perigoso sem o toque de uma pessoa. Ver [Aprovações](/pt/docs/config-storage#approvals).
- **Editar e ramificar.** Uma mensagem editada mantém a versão anterior, e as setas de versão permitem passar de um ramo para outro.
- **Gerir o histórico.** As conversas aparecem ordenadas por uso recente e podem ser fixadas, reabertas e eliminadas. Abrir uma conversa guardada exige que a configuração esteja desbloqueada.

O chat lê o perfil de IA a partir da configuração cifrada, por isso o envio fica desativado enquanto a configuração estiver bloqueada. Consulte [Armazenamento de Configuração](/pt/docs/config-storage) para o desbloqueio. Os contadores de tokens junto a uma resposta mostram os tokens de entrada e de saída, e um indicador de créditos mostra o saldo quando o fornecedor é a IA do Rediacc.

## Fornecedores de IA

A lista de fornecedores em **/account/console/ai-providers** define que modelos o assistente pode usar. Cada fornecedor é um perfil: uma predefinição (por exemplo Anthropic ou um endpoint personalizado), um URL base, um modelo, um tamanho máximo de resposta e um esforço predefinido opcional. As chaves são gravadas na configuração cifrada e nunca são enviadas ao Rediacc.

Ações principais:

- **Adicionar fornecedor** abre o formulário do perfil, e Editar altera um perfil existente. Uma chave deixada em branco mantém a que está guardada.
- **Testar** faz uma chamada real em que o modelo tem de invocar uma ferramenta de teste e responder. O resultado indica sucesso ou falha com o motivo, o estado HTTP, a latência e as capacidades observadas (streaming, ferramentas).
- **Tornar predefinido** marca o perfil com que o assistente arranca.
- **Remover** elimina o perfil da configuração.

Os fornecedores pertencem a uma configuração. Os fornecedores da organização aplicam-se a todas as equipas que não tenham os seus próprios, e os fornecedores de equipa têm prioridade para essa equipa. Os proprietários e administradores gerem os fornecedores da organização, e os administradores de equipa gerem os da sua equipa. Uma organização pode ainda restringir os modelos que os seus membros podem usar, no bloco de política de modelos da mesma página.

## Utilização e Créditos de IA

A página em **/account/ai-credits**, apresentada como o separador IA das definições da conta, mostra para que foram usados os modelos e qual é o saldo de créditos da IA do Rediacc. Serve para verificar custos e detetar um consumo inesperado.

Ações principais:

- **Escolher um período.** O seletor de período define a janela de todas as tabelas.
- **Ler a utilização.** A utilização é detalhada por dia, por modelo e por membro, com chamadas, chamadas falhadas e tokens de entrada, de saída e em cache. Um proprietário ou administrador vê todos os membros em todos os fornecedores, e um membro vê apenas a sua utilização pessoal.
- **Exportar CSV** descarrega a utilização do período.
- **Ler o saldo de créditos.** Nos planos que incluem a IA do Rediacc, o saldo e os lotes de créditos mostram o que foi atribuído, quando expira cada lote e o seu estado (ativo, expirado ou reembolsado). Um saldo baixo é assinalado, e os créditos são adicionados através do suporte. Quando a IA do Rediacc está desativada para a organização, ou em pausa para todos, a página indica-o.

A utilização das chaves de fornecedor da própria organização também é apresentada aqui, quer o plano inclua ou não créditos de IA do Rediacc.
