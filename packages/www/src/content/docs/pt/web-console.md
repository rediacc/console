---
title: Consola Web
description: Execute toda a CLI rdc no navegador, com formulários, seletores de recursos, aprovações e histórico de execuções
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: pt
sourceHash: "4b1ca8c6ba7c7344"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Consola Web

A consola web é uma interface de navegador sobre toda a CLI `rdc`. Cada comando da CLI aparece na consola com um formulário, validação, seletores de recursos e um botão Executar. A consola é gerada a partir do contrato da CLI, por isso qualquer comando que a CLI tenha também existe na consola, e os comandos novos surgem automaticamente.

Encontra-se no portal web, em `/account/console`.

## Disponibilidade

A consola web é uma funcionalidade paga. Está incluída nos planos pagos e escondida no plano Community. O acesso depende ainda da função, pelo que um administrador da organização controla quem a vê.

## Relação com o armazenamento de configuração

A consola lê os recursos (máquinas, repositórios, etc.) do armazém de configuração encriptado e só os desencripta no navegador.

- **Enquanto está bloqueada**, o catálogo completo de comandos, o formulário de cada um e os seus parâmetros podem ser consultados livremente.
- **Para executar comandos e usar os seletores**, a configuração é primeiro desbloqueada com uma chave de desbloqueio: uma passkey com PRF ou o código de recuperação (ver [Armazenamento de Configuração](/pt/docs/config-storage)).

A chave da organização fica dentro de um worker em segundo plano do navegador e não pode ser exportada. Um único desbloqueio serve todos os separadores abertos, e recarregar a página mantém-no desbloqueado. Os segredos aparecem mascarados e revela-se um valor de cada vez, durante 2 minutos. A configuração bloqueia a pedido, ao terminar a sessão ou após o tempo de inatividade que o membro escolher (de 5 minutos a 4 horas, 30 por predefinição), limitado pelo máximo da organização.

## Seletores de recursos

Depois de desbloqueada, os formulários de comandos substituem os campos de texto livre por seletores alimentados pela configuração desencriptada: máquinas, repositórios, datastores, armazenamentos, clusters, fornecedores de cloud e estratégias de backup. Alguns seletores são resolvidos em direto, executando um comando, por exemplo os contentores de uma máquina ou os snapshots de um datastore.

Os seletores filtram-se entre si: escolher uma máquina restringe o seletor de repositórios a essa máquina. Nas referências de repositório, um construtor de referências compõe a forma completa `name:tag@machine` a partir de cada escolha. Os seletores são sugestões, não restrições, e um valor escrito à mão também é aceite.

## Executar comandos

O botão Executar envia o comando para o serviço de comandos, selado de ponta a ponta, apenas com os segredos de que esse comando precisa. O serviço executa-o, devolve a saída selada em streaming e esquece os segredos quando o comando termina. Veja [Proxy e Executor](/pt/docs/proxy-and-executor) para saber como funciona e que comandos correm assim.

Os comandos que apenas editam a configuração (por exemplo, criar uma entrada de máquina) não correm remotamente. A consola encaminha-os para o editor de configuração integrado, onde a alteração é encriptada e enviada como qualquer outra edição da configuração.

Cada formulário mostra também a linha de comando equivalente da CLI, pelo que tudo o que for preparado na consola pode ser copiado diretamente para um terminal ou um script.

## Aprovações

Um comando perigoso, isto é, que altera ou elimina dados numa máquina ou repositório, precisa de aprovação.

- **Modo seguro (predefinição).** A consola mostra o comando completo e pede um toque com a chave de aprovação. A aprovação cobre exatamente esse comando, uma só vez.
- **Dangerously allow.** Quando a organização o ativa, um membro liga-o por um período de 15 minutos a 8 horas. Os comandos perigosos correm então sem toque, uma faixa mostra a hora de fim em todas as páginas e termina mais cedo se a configuração bloquear.
- **Pergunta sempre.** Os repositórios grand, a eliminação de repositórios inteiros e todos os comandos propostos por uma IA pedem aprovação em qualquer modo.

Uma chave de aprovação é qualquer passkey; por predefinição, a passkey de desbloqueio também aprova. Ver [Armazenamento de Configuração](/pt/docs/config-storage#unlock-keys-and-approval-keys).

## Máquinas e identidade do anfitrião

O serviço de comandos só se liga a máquinas cuja identidade de anfitrião esteja registada. Numa máquina nova, um administrador regista-a uma vez: a consola analisa a chave de anfitrião da máquina e mostra a sua impressão digital, e o administrador confirma-a. Uma máquina cuja chave de anfitrião mude é recusada até um administrador confirmar a nova.

## Orientar-se na consola

- **Páginas de recursos**: as máquinas, os repositórios e os jobs têm páginas de lista e de detalhe, com os comandos relevantes como ações.
- **Paleta de comandos**: Cmd-K (Ctrl-K) salta para qualquer comando ou recurso pelo nome.
- **Histórico de execuções**: as execuções anteriores ficam guardadas por sessão, para rever a saída e voltar a executar com os mesmos parâmetros.

## Páginas relacionadas

- [Armazenamento de Configuração](/pt/docs/config-storage), configurar e desbloquear o armazém de configuração encriptado
- [Proxy e Executor](/pt/docs/proxy-and-executor), o modelo de execução por trás do botão Executar
- [Modelo de Segurança](/pt/docs/security-model), aprovações, o serviço de comandos e o que o navegador protege
