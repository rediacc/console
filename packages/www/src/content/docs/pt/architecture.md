---
title: Arquitetura
description: O que o Rediacc dá a cada repositório - a CLI e o agente do servidor, um daemon Docker isolado e encriptação por repositório, e onde vive a configuração
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: pt
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Arquitetura

O Rediacc tem duas partes que comunicam por SSH: a CLI `rdc` na estação de trabalho do operador e o agente Rediacc em cada servidor. Esta página explica como dividem o trabalho, que isolamento recebe cada repositório e onde vive a configuração.

## Pilha completa

O tráfego flui da internet, através de um proxy inverso, para os repositórios de um servidor. Cada repositório é uma unidade isolada:

- **O seu próprio daemon Docker.** Os contentores, as imagens, as redes e os volumes pertencem a um único repositório.
- **A sua própria gama de rede privada.** Cada serviço recebe o seu próprio endereço, e os contentores de repositórios diferentes não se conseguem alcançar.
- **A sua própria chave de encriptação.** O repositório está encriptado em repouso, e a chave é guardada na configuração do cliente.

O proxy inverso (Traefik) descobre os contentores em execução em todos os repositórios e encaminha para eles o tráfego público, sem configuração manual do proxy. Consulte [Rede](/pt/docs/networking).

## Duas ferramentas

- O **rdc** corre em macOS, Linux ou Windows. Lê a configuração local, liga-se aos servidores por SSH e comanda o agente Rediacc.
- O **agente Rediacc** corre no servidor com privilégios de root. Gere os repositórios encriptados, os respetivos daemons Docker, a orquestração de serviços e o proxy inverso. O `rdc` instala-o e mantém-no atualizado.

Cada comando `rdc` faz o seu trabalho por SSH, pelo que não é preciso entrar por SSH manualmente. Para uma regra prática sobre as duas partes, consulte [A CLI e o agente do servidor](/pt/docs/cli-and-server-agent). Para um cluster de teste local, consulte [VMs Experimentais](/pt/docs/experimental-vms).

## O utilizador rediacc

O `rdc machine setup` cria um utilizador de sistema `rediacc` que é dono dos ficheiros dos repositórios e executa as funções do Rediaccfile. Ninguém inicia sessão com ele. O `rdc` liga-se como o utilizador SSH configurado (por exemplo `deploy`), e o trabalho dos repositórios corre como `rediacc`.

1. O utilizador SSH precisa de privilégios de `sudo`.
2. Todos os dados dos repositórios pertencem ao `rediacc`, seja qual for o utilizador SSH que os gere.
3. O `up()` e o `down()` de um Rediaccfile correm como `rediacc`.

## Isolamento Docker

Quando um repositório arranca, recebe um daemon Docker dedicado:

- Os contentores de repositórios diferentes não se veem uns aos outros.
- Cada repositório tem a sua própria cache de imagens, redes e volumes.
- O daemon Docker do próprio anfitrião, se existir, permanece separado.

As funções do Rediaccfile e as shells do repositório chegam automaticamente ao daemon certo, com o `DOCKER_HOST` já definido. Os dados do daemon ficam dentro do repositório encriptado, pelo que estão isolados do anfitrião e dos outros repositórios.

Um agente de IA que entre num repositório com `rdc term connect <repo>` obtém o mesmo isolamento: uma sessão `rediacc` sem privilégios, confinada a esse repositório e ao seu único daemon. O fluxo de trabalho com fork primeiro dá a cada tarefa o seu próprio fork, pelo que o agente nunca toca num repositório grand (de produção). Consulte [Segurança e Salvaguardas dos Agentes de IA](/pt/docs/ai-agents-safety).

## Estrutura da configuração

Todo o estado da CLI é um único ficheiro JSON em `~/.config/rediacc/`, como o `rediacc.json`. A configuração predefinida é criada na primeira utilização, e o `rdc config init <name>` cria uma com nome. O SSH direto não precisa de nenhum serviço externo. A [sincronização de configuração encriptada](/pt/docs/config-storage) opcional guarda o mesmo ficheiro por equipa. As suas secções e a edição segura estão em [Estrutura da configuração](/pt/docs/architecture-config).

## Mais detalhe

- [Armazenamento e encriptação](/pt/docs/architecture-storage), repositórios encriptados, backends de armazenamento e repositórios Kubernetes
- [Estrutura da configuração](/pt/docs/architecture-config), o ficheiro de configuração e como o editar

## Relacionado

- [A CLI e o agente do servidor](/pt/docs/cli-and-server-agent)
- [Referência do Servidor](/pt/docs/server-reference)
- [Modelo de Segurança](/pt/docs/security-model)
