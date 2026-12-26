---
title: "Resolução de Problemas"
description: "Soluções para problemas comuns de SSH, configuração, repositórios, serviços, Docker e terminal, e como contactar o suporte."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: pt
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# Resolução de Problemas

A maioria dos problemas aparece num de poucos sítios: a ligação SSH, a configuração da máquina, os serviços de um repositório ou o seu daemon Docker. Comece com o `rdc doctor`, que verifica a CLI, o agente Rediacc, o Docker e a configuração ativa e termina com `0`, `1` (avisos) ou `2` (erros).

## A ligação SSH falha

1. Teste a ligação com `rdc term connect server-1 -c "hostname"`. Verifica o DNS, a porta SSH e a autenticação por chave num só passo.
2. Confirme o endereço, o utilizador e a porta com `rdc machine list`.
3. Ligue-se à mão com `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` para separar um problema da CLI de um problema de rede.
4. Atualize as chaves de anfitrião com `rdc machine scan-keys server-1`.

## Chave de anfitrião não coincide

Um servidor reinstalado ou chaves SSH alteradas produzem "host key verification failed". Obtenha as chaves novas, o que atualiza a configuração:

```bash
rdc machine scan-keys server-1
```

## A configuração da máquina falha

- O utilizador SSH precisa de `sudo` sem palavra-passe.
- O servidor precisa de espaço livre em disco.
- Execute de novo com `--debug` para uma saída detalhada: `rdc machine setup server-1 --debug`.

As causas específicas de cada distribuição (SELinux, AppArmor, gestores de pacotes, um módulo do kernel em falta) estão em [Resolução de problemas: distribuições](/pt/docs/troubleshooting-distributions).

## A criação do repositório falha

- Confirme que a configuração da máquina terminou, para que o datastore exista.
- Verifique o espaço livre em disco.
- Execute de novo o setup para reinstalar o agente Rediacc, se estiver em falta.

## Os serviços não arrancam

1. Verifique se o Rediaccfile é Bash válido.
2. Verifique se chama `renet compose --`, e não `docker compose` ([Serviços](/pt/docs/services)).
3. Verifique se as imagens podem ser obtidas, por exemplo com `renet compose -- pull` no `up()`.
4. Leia os registos dos contentores:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permissão negada

- As operações de repositório correm através de `sudo` no servidor, pelo que o utilizador SSH tem de ter permissão para o usar.
- Verifique as permissões do diretório do datastore.

## Problemas com o Docker

Os contentores no Docker do anfitrião em vez do do repositório, a ausência de rede dentro de `docker run` e um daemon que falha depois de uma atualização do agente Rediacc estão descritos em [Resolução de problemas: Docker](/pt/docs/troubleshooting-docker).

## Erros de permissão do VS Code

Um erro como `scp: ... Permission denied` no `rdc vscode connect` vem de ficheiros deixados por uma sessão numa versão mais antiga do agente Rediacc. As versões atuais reparam a propriedade ao ligar. Se o erro persistir, [reinicie o daemon do repositório](/pt/docs/troubleshooting-docker) e ligue-se de novo.

## O terminal não abre

- Execute os comandos em linha com `rdc term connect server-1 -c "ls -la"`.
- Acrescente `--external` para forçar uma janela de terminal separada.
- Em Linux, instale o `gnome-terminal`, o `xterm` ou outro emulador de terminal.

## Contactar o suporte

Quando estas soluções não ajudam, a página Support do portal (`/account/support`) envia uma mensagem à equipa do Rediacc. Esperam-se respostas em 48 horas.

1. Execute `rdc doctor` e guarde a sua saída.
2. Escolha um assunto: General Inquiry, Technical Support, Partnership, Disaster Recovery ou Other.
3. Descreva o problema com o comando, o texto do erro e a máquina envolvida.
4. Selecione **Send Message**.

## Relacionado

- [Monitorização](/pt/docs/monitoring)
- [Resolução de problemas: Docker](/pt/docs/troubleshooting-docker)
- [Serviços](/pt/docs/services)
- [Requisitos](/pt/docs/requirements)
