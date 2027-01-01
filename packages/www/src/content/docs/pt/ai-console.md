---
title: IA no Portal Web
description: "O chat de IA do portal: o que pode fazer, quando pergunta antes de alterar algo e quando não, os fornecedores de IA, a utilização e os créditos."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: pt
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

O portal web inclui três páginas de IA: o chat do assistente, a lista de fornecedores em que o chat se baseia e uma página que mostra a utilização de modelos e o saldo de créditos da Rediacc AI. O chat lê o seu perfil de IA a partir da configuração encriptada, pelo que o envio fica desativado enquanto a configuração estiver bloqueada ([Armazenamento de Configuração](/pt/docs/config-storage)).

**O chat altera coisas sem perguntar?** Algumas coisas, sim. Pergunta antes de alguns passos e faz outras alterações sem perguntar, como snapshots de cópia de segurança, forks e alterações dentro de um fork. As regras estão em [Chat do Assistente](#assistant-chat).

## Chat do Assistente

O chat em **/account/console/ai** é uma conversa com um modelo que pode ler e operar a infraestrutura da organização através dos mesmos comandos da [consola web](/pt/docs/web-console). Responde a perguntas como quais os repositórios que estão em execução, quando correu pela última vez cada cópia de segurança ou se algo está com problemas, e atua com base na resposta.

1. Abra o chat e escreva uma pergunta ou uma instrução. Stop termina uma resposta que ainda esteja a ser transmitida. Os [comandos](#commands-in-the-text-box) escrevem-se na mesma caixa.
2. Para dispensar a indicação de um recurso, abra o chat a partir da página de uma máquina ou de um repositório, que o anexa como contexto.
3. Opcionalmente, escolha o modelo e o esforço. Ambos assumem por omissão o perfil do fornecedor e aplicam-se à mensagem seguinte.
4. Verifique cada comando que o chat retenha a aguardar aprovação. O chat mostra o comando completo, e uma aprovação executa esse comando uma vez. Algumas aprovações exigem um toque na passkey. Permitir por sua conta e risco não abrange os comandos que a IA propõe ([Aprovações](/pt/docs/config-storage#approvals)).

A IA pode errar. Pergunta antes de alguns passos, e outros passos podem correr sem perguntar: lê registos e ficheiros, cria snapshots de cópia de segurança, cria forks e faz num fork alterações que podem ser anuladas. Um comando de shell permitido num fork pode eliminar ficheiros nesse fork. Tenha uma cópia de segurança testada antes de começar.

Uma mensagem editada mantém a versão anterior, e as setas de versão alternam entre ramos. As conversas são listadas por utilização recente e podem ser fixadas, reabertas e eliminadas. Abrir uma conversa guardada exige a configuração desbloqueada. Os contadores de tokens junto de uma resposta mostram os tokens de entrada e de saída, e um selo de créditos mostra o saldo quando o fornecedor é a Rediacc AI.

## Comandos na caixa de texto

A caixa de texto do chat aceita tanto palavras como comandos. Um comando é executado diretamente, e nenhum modelo é consultado. Isto também funciona onde não há nenhum fornecedor de IA configurado.

1. Escreva `rdc` e um espaço. A caixa transforma-se numa linha de comandos com sugestões. Ou escreva `/` para abrir um menu do que o chat pode fazer, como os comandos, as receitas, as tarefas, um novo chat e a ajuda. Se continuar a escrever, também é encontrado o comando correspondente.
2. Prima Enter para executar a linha. Um comando que precise de aprovação pergunta primeiro, como em toda a consola. Uma linha a que falte algo não é executada, e **Preencher num formulário** abre o respetivo formulário no mesmo local.
3. Cole várias linhas que comecem todas por `rdc` para obter uma única lista. Esta mostra cada passo e o que está a impedir antes de o primeiro ser executado, e o primeiro que falhar interrompe os restantes.
4. Prima a seta para cima na caixa vazia para recuperar o último comando.

Um comando conhecido sem `rdc` é apenas proposto como comando. Enter envia-o ao assistente como palavras. **Perguntar ao assistente em vez disso** faz o mesmo com uma linha que comece por `rdc`.

**O assistente lê estes comandos?** Com a mensagem seguinte, sim: o comando e até 4000 caracteres da sua saída vão para o fornecedor de IA. Cada comando indica-o, e um toque impede que chegue ao assistente. **Ocultar os meus comandos do assistente**, no menu de definições do chat, faz isto para todos os comandos de uma pessoa. Os proprietários e administradores podem fazê-lo para todos os membros na página dos fornecedores de IA.

Os comandos executados quando não há nenhuma conversa aberta ficam em **Os meus comandos**. O assistente nunca os lê.

**O que está em execução?** Enquanto um comando está a ser executado, falhou sem que ninguém tenha visto ou aguarda uma resposta, um pequeno sinal junto ao botão de enviar indica-o. Um toque no sinal, ou `/runs` na caixa vazia, abre por cima da caixa uma lista curta, a partir da qual se abre cada tarefa. Noutras páginas, o sinal fica junto ao botão do assistente. Todas as tarefas dos últimos 30 dias estão em [Tarefas](/pt/docs/portal-runs).

## Definições do portal no chat

O chat também pode ajudar com o próprio portal. Responde com botões e cartões que a página desenha, e nada se abre nem se altera antes de um clique.

1. **Encontrar uma definição.** Pergunte onde está uma definição, por exemplo "Onde adiciono um membro?". A resposta tem um botão **Mostrar** que abre a página e realça a definição com uma moldura por um momento. Quando uma função não pode abrir uma página, o chat indica quem pode.
2. **Receber conselhos de segurança.** Pergunte "O que nos tornaria mais seguros?". Os proprietários e administradores veem no máximo três pontos em aberto da [lista de verificação de segurança](/pt/docs/organization-security), cada um com um botão para a respetiva página. É o navegador que cria esta lista, e a IA não a vê.
3. **Alterar uma definição pessoal.** Peça outro idioma do portal, um tema escuro ou claro, ou que os avisos em pop-up sejam ativados ou desativados. Um cartão mostra o valor antigo e o novo. **Alterar** aplica-o e **Anular** repõe o valor antigo.
4. **Tornar uma regra mais rigorosa.** Os proprietários e administradores podem exigir a autenticação de dois fatores a todos ou definir um tempo de inatividade mais curto. O cartão indica primeiro quem a regra afeta, e cada alteração precisa de uma chave de acesso. Uma regra só pode ser aliviada na respetiva página.

O chat não altera membros, funções, planos, pagamentos, palavras-passe nem o cofre. Indica a página onde uma pessoa o faz. Não escreva palavras-passe, chaves nem códigos de recuperação no chat, porque o chat fica guardado.

## Fornecedores de IA

A lista em **/account/console/ai-providers** decide quais os modelos que o assistente pode usar. Um fornecedor é um perfil: uma predefinição (como a Anthropic ou um endpoint personalizado), um URL base, um modelo, um tamanho máximo de saída e um esforço predefinido opcional. As chaves são escritas na configuração encriptada, e o servidor de conta só as armazena em forma encriptada. Para o chat, o serviço de comandos alojado abre na própria memória de trabalho apenas a chave do fornecedor em uso ([o que abre e durante quanto tempo](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Com um serviço de comandos autoalojado, a Rediacc não as consegue abrir.

1. Selecione **Adicionar fornecedor**, preencha o perfil e guarde. Edit altera um perfil existente, e uma chave em branco mantém a guardada.
2. Selecione **Testar**. Uma chamada real tem de usar uma ferramenta de teste e responder. O resultado mostra aprovação ou falha com um motivo, o estado HTTP, a latência e as capacidades observadas (streaming, ferramentas).
3. Selecione **Tornar predefinido** para definir o perfil com que o assistente começa. **Remover** elimina-o da configuração.

Os fornecedores têm o âmbito de uma configuração. Os fornecedores da organização aplicam-se a todas as equipas que não tenham o seu, e os fornecedores da equipa têm precedência nessa equipa. Os proprietários e administradores gerem os fornecedores da organização, e os administradores de equipa gerem os da sua equipa. O bloco de política de modelos na mesma página restringe os modelos que os membros podem usar.

Com cada mensagem, o assistente envia ao modelo o idioma do portal e a função da pessoa que escreve. Um proprietário ou administrador pode ativar que sejam também enviados o nome da pessoa, os nomes das equipas dela e o nome da organização. No início, esta opção está desativada. Para a ativar é precisa uma chave de acesso. Não são acrescentados endereços de e-mail. O modelo pode repetir estes dados numa resposta, e as respostas são guardadas com o chat.

## Rediacc AI

A Rediacc AI está planeada para o plano Enterprise e ainda não está disponível. Com ela, uma organização não precisa de uma chave de fornecedor própria. A Rediacc escolhe o modelo, e os pedidos são pagos com créditos. Será disponibilizada com o plano Enterprise, nos países que o fornecedor do modelo permite.

1. Quando estiver disponível, um proprietário ou administrador abre **/account/ai-credits** e aceita o texto sobre a Rediacc AI em nome da organização. Os membros podem ler o texto.
2. O consentimento pode ser retirado na mesma página ou por mensagem de correio eletrónico para [contact@rediacc.com](mailto:contact@rediacc.com). A Rediacc AI é então desativada para a organização.

A Anthropic Ireland, Limited responde ao chat, e a Cloudflare, Inc. transmite-o. São subcontratantes ulteriores da Rediacc, e o [Acordo de Tratamento de Dados](/pt/data-processing-agreement) indica-as. Os segredos conhecidos são mascarados antes; os segredos desconhecidos e os dados pessoais não. Os segredos com menos de seis caracteres nem sempre são mascarados. Não utilize a Rediacc AI com categorias especiais de dados pessoais (por exemplo, dados de saúde) ou informações sujeitas a sigilo profissional. A [Política de Privacidade](/pt/privacy-policy) indica durante quanto tempo o texto e os registos são conservados.

## Utilização e Créditos de IA

A página em **/account/ai-credits**, apresentada como o separador AI das definições da conta, mostra a utilização de modelos e o saldo de créditos da Rediacc AI.

1. Escolha um período. Define a janela de todas as tabelas.
2. Consulte a utilização por dia, por modelo e por membro: chamadas, chamadas falhadas e tokens de entrada, de saída e em cache. Os proprietários e administradores veem todos os membros, e os membros veem apenas a sua própria.
3. Selecione **Exportar CSV** para transferir o período.

Nos planos que incluem a Rediacc AI, os lotes de créditos mostram o que foi concedido, quando expira cada um e o seu estado (active, expired ou refunded). Um saldo baixo é assinalado, e os créditos são adicionados através do suporte. A página indica quando a Rediacc AI está desativada para a organização ou em pausa para todos. A utilização nas chaves de fornecedor da própria organização também aparece aqui.

## Relacionado

- [Operações Agênticas](/pt/docs/agentic-operations)
- [Consola web](/pt/docs/web-console)
- [Armazenamento de Configuração](/pt/docs/config-storage)
