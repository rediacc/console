---
title: "Modelo de Segurança: Consola, Máquinas e Navegador"
description: "Como o serviço de comandos, os passes de máquina e o navegador protegem os segredos, e o que nenhuma conceção consegue impedir."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: pt
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modelo de segurança: consola, máquinas e navegador

Esta página trata do que protege um comando executado a partir da consola web, de como as pessoas chegam às máquinas e do que o navegador guarda. O modelo mais amplo está em [Modelo de segurança](/pt/docs/security-model).

## O serviço de comandos

O serviço de comandos executa comandos para a [consola web](/pt/docs/web-console) ([Proxy e Executor](/pt/docs/proxy-and-executor)).

- O navegador verifica a chave assinada do serviço, fixada na aplicação web e na CLI, antes de lhe selar o que quer que seja.
- O que o navegador sela fica associado à sessão, à organização e ao alvo.
- As sessões terminam após 30 minutos de inatividade e 8 horas no máximo.
- Cada comando e o seu resultado viajam selados entre o navegador e o serviço de comandos, pelo que o servidor de conta entre eles transporta apenas texto cifrado.
- [A secção seguinte](#what-the-hosted-command-service-opens-and-for-how-long) diz o que o serviço de comandos alojado abre.
- Uma máquina sem identidade de anfitrião registada é recusada até um administrador a registar uma vez: analisar e depois confirmar.

## O que o serviço de comandos alojado abre e durante quanto tempo

Uma configuração é armazenada encriptada, em partes separadas. O navegador ou o `rdc` dá ao serviço de comandos alojado as chaves das partes que uma operação abre, seladas para esse serviço. O serviço abre essas partes na própria memória de trabalho. Enquanto estão abertas, são legíveis dentro do serviço. O serviço de comandos alojado nunca recebe a chave da organização.

| Operação | O que o serviço abre | Até quando |
|---|---|---|
| Comando numa máquina ou num repositório | Essa máquina ou esse repositório e aquilo de que depende, com as credenciais e os segredos dos repositórios que aí se incluam. Sempre também as partes de base: a entrada da conta, as predefinições, a chave SSH da configuração, as definições de infraestrutura e a parte de estado (ids de rede, e pode conter dados de certificados) e a lista de cópias que o rdc deixou em máquinas | O comando terminou, e também qualquer trabalho cujo progresso ele acompanhe |
| Comando que não indica nenhuma máquina nem repositório, como `repo list` em todas as máquinas | Todas as máquinas, todos os repositórios com os seus segredos, datastores, clusters, planos de backup, tokens de fornecedores de nuvem e as partes de base. Não o token DNS da Cloudflare e não as chaves dos fornecedores de IA | Como acima |
| Comando sobre a própria configuração, como `config show` ou `config set` | A configuração inteira, incluindo as chaves de todos os fornecedores de IA. Uns poucos destes comandos abrem menos. `backup store key set` e `backup store key remove` abrem apenas a chave do armazenamento de cópias de segurança que indicam | Como acima |
| Chat com IA | Toda a configuração com que o chat trabalha: chaves SSH, credenciais e segredos de todos os repositórios, tokens de fornecedores de nuvem e o token DNS da Cloudflare. O registo dos repositórios eliminados fica no navegador. O mesmo acontece com as chaves que permitem eliminar dados nos armazenamentos de cópias de segurança do próprio cliente. Das chaves dos fornecedores de IA, apenas a que está em uso, e nenhuma com um modelo que a Rediacc fornece | A resposta terminou, e todos os trabalhos e tarefas em segundo plano que ela iniciou terminaram |
| Teste, lista de modelos e entrada de voz de um fornecedor de IA | Apenas esse fornecedor: a sua chave, o endereço e as definições | A resposta terminou |
| Execução agendada, janela sem supervisão ou chave de máquina | As máquinas e os repositórios aprovados e as partes de base. Nenhum token de fornecedor de nuvem e nenhuma chave de fornecedores de IA | A execução terminou. Uma tarefa em curso pode continuar depois de uma janela se a pessoa que abriu a janela o escolher, mas nunca depois de a aprovação ter expirado |
| IA ligada através de MCP remoto | As máquinas e os repositórios da concessão com os seus segredos (todos, se a concessão não definir um limite) e as partes de base. Nenhum token de fornecedor de nuvem e nenhuma chave de fornecedores de IA | A concessão terminou, uma versão mais recente substituiu-a ou o serviço entrou em repouso. As partes ficam abertas entre chamadas |
| Serviço de comandos autoalojado, ou `rdc` sem `--proxy` | O serviço de comandos alojado não é usado e não abre nada. A Rediacc não recebe chaves nem segredos legíveis da configuração | Não se aplica |

- Alguns comandos abrem mais do que a máquina, o datastore ou o cluster que indicam, porque o comparam com o resto da configuração:
  - Todos os repositórios com os seus segredos: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Os repositórios eliminados que ainda são conservados: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, e `repo undelete`, que recupera um deles
  - Todas as máquinas: `cluster create`, `cluster scale`, `cluster destroy`
  - Todos os datastores: `datastore delete`, `config reconcile`, `cluster destroy`
  - O token DNS da Cloudflare: `cluster create`, `cluster destroy`, `machine infra push`
- O serviço recebe também chaves que abrem a política da configuração e a da organização, e uma que verifica que passo foi aprovado. Nenhuma delas abre outra parte da configuração.
- O serviço não detém nenhuma chave que possa guardar uma configuração. Devolve cada alteração, e o navegador ou o `rdc` verifica-a e guarda-a. Uma alteração através de MCP remoto aguarda, selada, até uma pessoa a aprovar no navegador.
- Um repositório criado através do serviço de comandos alojado recebe aí a sua chave; o serviço devolve-a selada e não armazena nenhuma cópia.
- Um chat com IA que aguarda uma aprovação não detém nada, a menos que um trabalho que tenha iniciado ainda esteja em execução. Uma tarefa em segundo plano que aguarda detém a configuração até terminar.
- O chat de uma equipa não abre a configuração partilhada da organização, exceto o único fornecedor de IA que o chat usa a partir dela.
- Depois do momento indicado na tabela, já nada usa as partes abertas. A memória não é sobrescrita nesse momento.
- Alguns comandos escrevem uma chave SSH num ficheiro temporário enquanto se ligam e eliminam o ficheiro depois.
- Nenhum contentor serve duas organizações.
- A aprovação de uma execução agendada fica selada no servidor de conta até expirar.
- Com `--proxy`, o `rdc` trabalha através do serviço de comandos para o qual é apontado, alojado ou autoalojado.

Esta secção trata da configuração. A [Política de Privacidade](/pt/privacy-policy) indica que chats, resultados de comandos e relatórios de atividade a Rediacc trata.

## Acesso às máquinas

As pessoas chegam às máquinas com passes de máquina de curta duração: certificados SSH válidos durante cerca de 8 horas, emitidos por uma autoridade que os administradores detêm. Um membro removido perde o acesso às máquinas quando o passe expira, ou de imediato através do corte de emergência.

## No navegador

- A chave da organização fica dentro de um worker em segundo plano e não pode ser exportada.
- As páginas mostram os segredos mascarados e revelam um valor de cada vez, durante 2 minutos.
- Uma política de segurança de conteúdo rigorosa só permite scripts da própria origem da aplicação web.

## O que nenhuma conceção consegue impedir

- As ferramentas de programador no navegador desbloqueado da própria pessoa.
- Um script a correr na página enquanto está desbloqueada.
- Uma aplicação web maliciosa servida por um servidor não fidedigno.
- Extensões do navegador com acesso à página.

## Relacionado

- [Modelo de segurança](/pt/docs/security-model)
- [Consola web](/pt/docs/web-console)
- [Proxy e Executor](/pt/docs/proxy-and-executor)
