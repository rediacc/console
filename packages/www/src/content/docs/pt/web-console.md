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
sourceHash: "e8f995153b58eca2"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Consola Web

A consola web é uma interface de navegador sobre a CLI `rdc`, em `/account/console`. É gerada a partir do contrato da CLI, pelo que cada comando tem um formulário, validação, seletores de recursos e um botão Run, e os comandos novos aparecem automaticamente.

A consola é uma funcionalidade paga, oculta no plano Gratuito, e condicionada por função, para que um administrador da organização controle quem a vê.

## Desbloquear a configuração

A consola lê as máquinas, os repositórios e outros recursos do [armazenamento de configuração](/pt/docs/config-storage) encriptado e desencripta-os apenas no navegador.

- **Bloqueada**, o catálogo de comandos e todos os formulários podem ser consultados.
- **Desbloqueada**, os comandos correm e os seletores preenchem-se a partir da configuração. Desbloqueie com uma passkey PRF ou com o código de recuperação.

Um desbloqueio serve todos os separadores abertos, e um recarregamento da página mantém-na desbloqueada. Os segredos aparecem mascarados, e um valor de cada vez é revelado durante 2 minutos. A configuração bloqueia a pedido, ao terminar a sessão ou após o tempo de inatividade que o membro escolher (5 minutos a 4 horas, 30 por omissão), limitado pela organização. Quando uma equipa tem várias configurações, a consola abre a predefinida da equipa. Consulte [Configurações por equipa](/pt/docs/config-storage#configs-per-team).

## Executar um comando

1. Encontre o comando no catálogo ou com a paleta de comandos (Cmd-K ou Ctrl-K).
2. Preencha o formulário. Os seletores listam máquinas, repositórios, datastores, armazenamentos, clusters, fornecedores de nuvem e estratégias de backup, e um valor escrito à mão também é aceite.
3. Clique em **Run**. O comando e apenas os segredos de que precisa viajam encriptados para o serviço de comandos, e a saída é transmitida de volta.
4. Copie para um terminal ou script a linha de comandos da CLI equivalente mostrada no formulário.

Os seletores filtram de forma dependente: escolher uma máquina restringe a ela o seletor de repositórios, e um construtor de refs compõe `name:tag@machine`. Alguns seletores executam um comando em direto, por exemplo os contentores de uma máquina.

Os comandos que apenas editam a configuração, como criar uma entrada de máquina, não correm remotamente. A consola envia-os para o seu editor de configuração, onde a alteração é encriptada e enviada como qualquer edição de configuração. Consulte [Proxy e Executor](/pt/docs/proxy-and-executor) para saber que comandos correm remotamente.

## Aprovações

Um comando perigoso altera ou elimina dados numa máquina ou num repositório e precisa de uma aprovação.

- **Modo seguro (predefinido).** A consola mostra o comando completo e pede um toque na chave de aprovação, válido uma só vez para esse comando.
- **Dangerously allow.** Quando a organização o ativa, um membro liga-o durante 15 minutos a 8 horas. Uma faixa mostra a hora de fim, e termina mais cedo quando a configuração bloqueia.
- **Não abrangido.** Os repositórios grand e as eliminações de repositórios inteiros também perguntam enquanto Dangerously allow está ligado, e Dangerously allow não abrange os comandos que uma IA propõe.

Por omissão, a passkey de desbloqueio também aprova. Consulte [Chaves de desbloqueio e chaves de aprovação](/pt/docs/config-storage#unlock-keys-and-approval-keys).

## Adicionar uma máquina

O serviço de comandos só se liga a máquinas com uma identidade de anfitrião registada. Para uma máquina nova, um administrador confirma uma vez a impressão digital que a consola mostra. Uma chave de anfitrião alterada é recusada até um administrador confirmar a nova.

## Navegar

- **As páginas de recursos** listam máquinas, repositórios e tarefas, com os comandos associados como ações.
- **O histórico de execuções** guarda as execuções passadas por sessão, para rever a saída e voltar a executar com os mesmos parâmetros.

## Relacionado

- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Proxy e Executor](/pt/docs/proxy-and-executor)
- [Modelo de Segurança](/pt/docs/security-model)
