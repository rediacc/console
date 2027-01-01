---
title: Consola Web
description: Execute toda a CLI rdc a partir do navegador com formulários, seletores de recursos, aprovações e histórico de execuções
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: pt
sourceHash: "e6ce3d4fb23bbd02"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Consola Web

A consola web é uma interface de navegador sobre a CLI `rdc`, em `/account/console`. É gerada a partir do contrato da CLI, pelo que cada comando tem um formulário com validação e seletores de recursos, e os comandos novos aparecem automaticamente. Cada comando que pode [ser executado através de um proxy](/pt/docs/proxy-and-executor#what-can-run-through-a-proxy) tem também um botão Run.

A consola é uma funcionalidade paga, oculta no plano Gratuito, e condicionada por função, para que um administrador da organização controle quem a vê.

## Desbloquear a configuração

A consola lê as máquinas, os repositórios e outros recursos do [armazenamento de configuração](/pt/docs/config-storage) encriptado e desencripta-os no navegador.

- **Bloqueada**, o catálogo de comandos e todos os formulários podem ser consultados.
- **Desbloqueada**, os comandos correm e os seletores preenchem-se a partir da configuração. Desbloqueie com uma chave de desbloqueio ou com o código de recuperação.

Um desbloqueio serve todos os separadores abertos, e um recarregamento da página mantém-na desbloqueada. Os segredos aparecem mascarados, e um valor de cada vez é revelado durante 2 minutos. A configuração bloqueia a pedido, ao terminar a sessão ou após o tempo de inatividade que o membro escolher (5 minutos a 4 horas, 30 minutos por omissão), limitado pela organização. Quando uma equipa tem várias configurações, a consola abre a predefinida da equipa. Consulte [Configurações por equipa](/pt/docs/config-storage#configs-per-team).

## Executar um comando

1. Encontre o comando no catálogo ou com a paleta de comandos (Cmd-K ou Ctrl-K).
2. Preencha o formulário. Os seletores listam máquinas, repositórios, datastores, armazenamentos, clusters, fornecedores de nuvem e estratégias de backup, e um valor escrito à mão também é aceite.
3. Clique em **Executar**. Quando o comando pergunta primeiro, a pergunta aparece na página, abaixo do formulário ([Aprovações](#approvals)). O comando e as chaves das partes da configuração que o serviço abre para ele viajam encriptados para o serviço de comandos, e a saída é transmitida de volta. Consulte [o que o serviço de comandos alojado abre e durante quanto tempo](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copie para um terminal ou script a linha de comandos da CLI equivalente mostrada no formulário.

Uma execução é apresentada como um cartão, com os passos e o resultado em **Execução** e o texto impresso em **Saída**. Um comando demorado continua em segundo plano, e é possível sair da página. Se entretanto a configuração bloquear, o cartão pede o desbloqueio e depois continua.

Os seletores filtram de forma dependente: escolher uma máquina restringe a ela o seletor de repositórios, e um construtor de refs compõe `name:tag@machine`. Alguns seletores executam um comando em direto, por exemplo os contentores de uma máquina.

Muitos comandos que alteram a configuração, como `config set` ou `machine add`, também correm no serviço de comandos. O serviço devolve a alteração, e o navegador verifica-a e guarda-a. Os comandos que não podem correr aí, como `config edit`, vão para o editor de configuração da consola, onde a alteração é encriptada e enviada. Consulte [Proxy e Executor](/pt/docs/proxy-and-executor) para saber que comandos correm remotamente.

## Escrever um comando

A caixa de texto do assistente também aceita comandos, tanto na própria página como no painel ao lado de todas as outras páginas. Uma linha que começa por `rdc` é executada diretamente, e nenhum modelo é consultado. Ao escrever `/`, abre-se um menu com os comandos e as receitas. Consulte [Comandos na caixa de texto](/pt/docs/ai-console#commands-in-the-text-box).

## Receitas

Uma receita conduz uma tarefa, uma pergunta de cada vez, por exemplo um primeiro servidor, uma cópia de uma aplicação ou uma cópia de segurança com um teste. As receitas aparecem acima da lista de todos os comandos, em **Primeiros passos**, num chat vazio e no menu aberto com `/`.

1. Escolha uma receita. Um cartão indica o que ela faz, que comandos executa aqui e o que fica depois.
2. Responda a cada pergunta com **Sim** ou **Agora não**. Só é perguntado o que falta neste sistema, e cada comando pede as aprovações de que sempre precisa.
3. No fim, a receita propõe eliminar o que criou ou mantê-lo.

Uma receita continua quando se abre outra página. **Agora não** termina-a e indica o que foi criado até então.

## Aprovações

Um comando perigoso altera ou elimina dados numa máquina ou num repositório e precisa de uma aprovação.

- **Modo seguro (predefinido).** A consola mostra o comando completo e pede um toque na chave de aprovação, válido uma só vez para esse comando. Um comando que destrói algo também pede o nome do alvo, escrito à mão.
- **Permitir por sua conta e risco.** Quando a organização o ativa, um membro liga-o durante 15 minutos a 8 horas. Uma faixa mostra a hora de fim, e termina mais cedo quando a configuração bloqueia.
- **Não abrangido.** Os repositórios grand e as eliminações de repositórios inteiros também perguntam enquanto Permitir por sua conta e risco está ligado, e Permitir por sua conta e risco não abrange os comandos que uma IA propõe. A IA pergunta-lhe antes de alguns passos, e outros passos podem correr sem uma pergunta.

Por omissão, a passkey de desbloqueio também aprova. Consulte [Chaves de desbloqueio e chaves de aprovação](/pt/docs/config-storage#unlock-keys-and-approval-keys).

## Adicionar uma máquina

O serviço de comandos só se liga a máquinas com uma identidade de anfitrião registada. Para uma máquina nova, a consola mostra a impressão digital, e um administrador confirma-a uma vez. Uma chave de anfitrião alterada é recusada até um administrador confirmar a nova.

## Navegar

- **Comandos**, no menu, reúne as receitas, um mosaico para cada tipo de recurso e todos os comandos.
- **As páginas de recursos** listam máquinas, repositórios e tarefas, com os comandos associados como ações.
- **[Tarefas](/pt/docs/portal-runs)** guarda os comandos dos últimos 30 dias, para rever um resultado e executar novamente um comando.

## Relacionado

- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Proxy e Executor](/pt/docs/proxy-and-executor)
- [Modelo de Segurança](/pt/docs/security-model)
