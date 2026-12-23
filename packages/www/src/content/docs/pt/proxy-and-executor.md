---
title: Proxy e Executor
description: Como os comandos do navegador e dos thin clients correm através de um serviço de comandos que prova a sua identidade e vê apenas o que cada comando precisa
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: pt
sourceHash: "4fcfedce94f27ac6"
sourceCommit: "a084c802ff374ed7b66ac79a1a6bf0f82657d717"
---

# Proxy e Executor

Por omissão, o `rdc` corre na máquina do operador com a sua configuração e chaves SSH e liga-se diretamente aos servidores. O modelo de proxy divide isto em dois: um thin client e um **serviço de comandos** (o executor) que executa o trabalho. O botão Run da [consola web](/pt/docs/web-console) e a opção `--proxy` da CLI são ambos thin clients e falam o mesmo protocolo.

## Intenção do comando

Um thin client envia o identificador do comando (o seu caminho no contrato da CLI, por exemplo `repo up`) e os seus parâmetros. O serviço de comandos resolve o comando no mesmo contrato e executa-o através da sua própria ligação SSH. A saída é transmitida de volta ao cliente.

O serviço de comandos é a CLI iniciada como servidor com `rdc serve`, numa de duas colocações:

- **`--mode daemon`** corre num anfitrião que a organização controla e inscreve-se como qualquer CLI (consulte [Inscrição e sincronização](/pt/docs/config-storage-sync)). O SSH nunca sai da rede da organização, e nenhum sistema do Rediacc vê um segredo. Precisa de `REDIACC_TOKEN` definido com um token de conta com os âmbitos `proxy:exec` e `audit:write`, criado por um proprietário ou administrador, e escuta em `127.0.0.1`, a menos que `--host` indique outra coisa. Um endereço que não seja de loopback é recusado, a não ser que sejam indicados `--tls-cert` e `--tls-key`; nesse caso o daemon serve HTTPS, e os tokens de portador nunca atravessam uma rede em claro.
- **`--mode container`** corre num contentor com chave da organização, alojado por região. Não tem nenhuma chave de configuração e recebe apenas o que cada comando precisa.

## Sessões alojadas

O serviço de comandos alojado nunca recebe a chave da organização.

1. **Identidade comprovada.** O serviço assina a sua oferta de sessão, e o navegador ou a CLI verifica a assinatura face às chaves incorporadas no cliente. Uma oferta reescrita falha na verificação e nada lhe é enviado.
2. **Sessão associada.** O material enviado para uma sessão, organização e alvo não se abre noutra.
3. **Material por comando.** Para cada comando, o cliente envia o comando, a sua aprovação e apenas os segredos de que precisa, como o endereço e a chave SSH da máquina de destino. O serviço descarta-os quando o comando termina.
4. **Saída selada.** A saída regressa encriptada, pelo que o servidor de contas e a borda só transportam texto cifrado.
5. **Limites.** Uma sessão termina após 30 minutos de inatividade, após 8 horas no máximo e quando a configuração é bloqueada no navegador.

Uma sessão pertence a uma concessão e a uma equipa. Um utilizador em duas equipas obtém duas sessões com duas configurações, e a configuração de uma equipa nunca é entregue à outra. Uma concessão dura 30 minutos desde a última utilização. Quando o executor deixa de conhecer uma sessão (`EXECUTOR_SESSION_UNKNOWN`, por exemplo após um reinício), a CLI abre uma nova e repete o comando uma vez.

Os comandos perigosos levam uma aprovação assinada pela chave de aprovação do membro para exatamente esse comando, e o serviço executa cada aprovação uma só vez. O trabalho autónomo, como as rotinas agendadas e as concessões de agentes, recebe apenas as máquinas e os repositórios aprovados para ele. Os dados de execução locais do anfitrião numa configuração nunca chegam ao serviço.

## Alterações de configuração

Um comando que altera a configuração, como `repo create`, `repo fork` ou `repo delete`, guarda a alteração no armazenamento de configuração antes de tocar numa máquina. O serviço alojado envia-a com o acesso de escrita da própria concessão, dentro do que a equipa do membro pode alterar, e uma alteração simultânea vinda de outro dispositivo é fundida e repetida. Quando a alteração não pode ser guardada, o comando para antes de qualquer trabalho em máquinas e comunica `CONFIG_WRITE_UNAVAILABLE` ou `CONFIG_WRITE_FAILED`, de modo que não existe nenhum volume nem fork sem entrada na configuração. Um tempo limite excedido ou uma stream perdida nunca remove a entrada de um repositório cujo trabalho ainda possa estar em execução. Um comando que altera dados também falha com `AUDIT_UNAVAILABLE` quando o seu evento de auditoria não pode ser entregue.

## O que pode correr através de um proxy

Cada comando do contrato tem uma marca `proxyCapable`, e o serviço de comandos impõe-na independentemente do que o cliente enviar.

| Tipo de comando | Compatível com proxy |
|---|:---:|
| Plano de máquina, não interativo (implementação, backup, estado, registos) | Sim |
| Plano de configuração (a consola web encaminha-os para o seu editor de configuração) | Não |
| Interativo (terminais, sessões do VS Code) | Não, não há TTY |
| Transferências do lado do cliente, como o `rdc repo sync` | Não, o executor não tem acesso aos ficheiros do cliente |

A consola web lê a mesma marca para decidir se um comando recebe um botão Run.

## Máquinas conhecidas e acesso

O serviço de comandos recusa uma máquina sem identidade de anfitrião registada (`SSH_HOST_KEY_UNPINNED`). Registe-a uma vez com `rdc machine scan-keys <machine>`, ou confirme a impressão digital na consola web. Os passes de máquina, as restrições de endereço de origem e os respetivos erros estão em [Acesso e passes de máquina](/pt/docs/proxy-and-executor-access).

## Tarefas

Cada comando do plano de máquina corre como uma tarefa na máquina, pelo que uma ligação interrompida nunca pára o trabalho. As tarefas curtas devolvem o seu resultado no mesmo pedido, e as mais longas devolvem um id de tarefa para consultar ou aguardar. Consulte [Tarefas, tickets e sondagem](/pt/docs/proxy-and-executor-jobs).

## Relacionado

- [Consola Web](/pt/docs/web-console)
- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Modelo de Segurança](/pt/docs/security-model)
