---
title: Arquitetura
description: Como o Rediacc funciona - a divisão entre rdc e renet, daemons Docker isolados por repositório e onde vive o estado
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: pt
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Arquitetura

O Rediacc são duas ferramentas que comunicam por SSH: o `rdc` na estação de trabalho do operador e o `renet` em cada servidor. Esta página explica como dividem o trabalho, como os repositórios são isolados e onde vive a configuração.

## Pilha completa

O tráfego flui da internet para daemons Docker isolados através de um proxy inverso, cada um assente em armazenamento encriptado.

![Full Stack Architecture](/img/arch-full-stack.svg)

Cada repositório tem o seu próprio daemon Docker, a sua sub-rede de IPs de loopback (uma /26, 64 endereços) e um volume BTRFS encriptado com LUKS. Um servidor de rotas descobre os contentores em execução em todos os daemons e alimenta o encaminhamento do Traefik.

## Duas ferramentas

![Two-Tool Architecture](/img/arch-two-tool.svg)

- O **rdc** corre em macOS, Linux ou Windows. Lê a configuração local, liga-se aos servidores por SSH e invoca o renet.
- O **renet** corre no servidor com privilégios de root. Gere as imagens de disco encriptadas, os daemons Docker, a orquestração de serviços e o proxy inverso.

Cada comando `rdc` torna-se uma chamada SSH que executa o renet no servidor, pelo que não é preciso entrar por SSH manualmente. Para uma regra prática sobre qual a ferramenta a usar, consulte [rdc vs renet](/pt/docs/rdc-vs-renet). Para um cluster de teste local, consulte [VMs Experimentais](/pt/docs/experimental-vms).

## O utilizador rediacc

O `rdc machine setup` cria um utilizador de sistema `rediacc` (UID 7111, shell `/sbin/nologin`) que é dono dos ficheiros dos repositórios e executa as funções do Rediaccfile. Ninguém inicia sessão com ele. O `rdc` liga-se como o utilizador SSH configurado (por exemplo `deploy`), e o renet executa o trabalho dos repositórios como `rediacc` através do `sudo`.

1. O utilizador SSH precisa de privilégios de `sudo`.
2. Todos os dados dos repositórios pertencem ao `rediacc`, seja qual for o utilizador SSH que os gere.
3. O `up()` e o `down()` de um Rediaccfile correm como `rediacc`.

## Isolamento Docker

Quando um repositório é montado, o renet inicia um daemon Docker dedicado para ele, com o seu próprio socket, nomeado pelo ID de rede do repositório:

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- Os contentores de repositórios diferentes não se veem uns aos outros.
- Cada repositório tem a sua própria cache de imagens, redes e volumes.
- O daemon Docker do próprio anfitrião, se existir, permanece separado.

As funções do Rediaccfile recebem o `DOCKER_HOST` definido automaticamente para o socket certo. Os dados do daemon ficam dentro da montagem encriptada do repositório, pelo que estão isolados do anfitrião e dos outros repositórios.

Um agente de IA que entre num repositório com `rdc term connect <repo>` obtém o mesmo isolamento: uma sessão `rediacc` sem privilégios, no seu próprio espaço de nomes de montagem, restrita a esse único daemon. O fluxo de trabalho com fork primeiro acrescenta um fork copy-on-write por tarefa, pelo que o agente nunca toca num repositório grand (de produção). Consulte [Segurança e Salvaguardas dos Agentes de IA](/pt/docs/ai-agents-safety).

## Estrutura da configuração

Todo o estado da CLI é um único ficheiro JSON em `~/.config/rediacc/`, como o `rediacc.json`. A configuração predefinida é criada na primeira utilização, e o `rdc config init <name>` cria uma com nome. O SSH direto não precisa de nenhum serviço externo. A [sincronização de configuração encriptada](/pt/docs/config-storage) opcional guarda o mesmo ficheiro por equipa. Os campos, os grupos e a edição segura estão em [Estrutura da configuração](/pt/docs/architecture-config).

## Mais detalhe

- [Armazenamento e encriptação](/pt/docs/architecture-storage), repositórios LUKS, backends de armazenamento e repositórios Kubernetes
- [Estrutura da configuração](/pt/docs/architecture-config), o ficheiro de configuração e como o editar

## Relacionado

- [rdc vs renet](/pt/docs/rdc-vs-renet)
- [Referência do Servidor](/pt/docs/server-reference)
- [Modelo de Segurança](/pt/docs/security-model)
