---
title: "Hub"
description: "Dê a cada utilizador um ambiente de contentores autenticado e isolado, com o seu próprio daemon Docker, iniciado a pedido e removido quando está inativo, enquanto o espaço de trabalho se mantém."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: pt
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

O Hub oferece ambientes em contentores por utilizador, atrás de um início de sessão OAuth2. Os utilizadores abrem um URL, autenticam-se em qualquer fornecedor OAuth2 e entram num contentor pessoal. Os contentores arrancam a pedido, cada utilizador tem um daemon Docker isolado e um contentor inativo é removido, enquanto o seu espaço de trabalho se mantém.

O Hub é configurado inteiramente através de etiquetas num serviço do `docker-compose.yml` de um repositório. Corre como serviço no anfitrião, instalado na máquina com `sudo renet hub install`, um comando do agente Rediacc na máquina.

## Como funciona

1. Um utilizador abre `code.example.com`, ou qualquer outro prefixo configurado.
2. Sem cookie de sessão, o Hub redireciona para o fornecedor OAuth2.
3. Após o início de sessão, o Hub procura o contentor do utilizador. Se não existir, cria um daemon Docker dedicado e inicia o contentor.
4. Os pedidos são encaminhados por proxy para esse contentor.
5. Depois do tempo limite de inatividade, o contentor é removido e o daemon do utilizador pára para libertar memória. O espaço de trabalho e a pasta pessoal mantêm-se. A visita seguinte cria um contentor novo. Os ficheiros do espaço de trabalho e da pasta pessoal estão lá. Os programas em execução, as sessões de terminal e tudo o que foi instalado noutro local do contentor já não estão lá.

## Configurar um Hub

1. Adicione o serviço do Hub ao `docker-compose.yml` do repositório. A etiqueta `rediacc.install_as=systemd` executa-o como serviço do anfitrião, o que os daemons por utilizador exigem:

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   Cada rota precisa do seu próprio router Traefik a apontar para a porta do Hub, 7112.

2. Coloque as definições OAuth2 e `HUB_DOMAIN` em `hub/.env` (consulte [OAuth do Hub](/pt/docs/hub-oauth)). Defina aí também `HUB_ALLOWED_GROUPS` com os grupos cujos membros podem iniciar sessão, separados por vírgulas: sem isso, o Hub recusa todos os inícios de sessão.
3. Inicie o repositório uma vez com `rdc repo up`. Depois instale o serviço do anfitrião na máquina, como root. Execute o comando na pasta do ficheiro compose, porque é daí que ele lê as definições do repositório:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   O `sudo env` leva consigo as definições que a shell já tem, porque o `sudo` sozinho as descarta. Quando falta uma definição sem a qual o Hub não consegue arrancar, o comando indica qual é e não escreve nada. Caso contrário, também arranca o Hub.

## Comandos

| Comando | Finalidade |
|---|---|
| `sudo renet hub install <compose-file>` | Cria o serviço do anfitrião para os serviços com `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Remove o serviço. Os data-roots dos utilizadores são mantidos. |
| `sudo renet hub gc <workspace-dir>` | Remove os data-roots abandonados por utilizador (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Estado em JSON de todos os contentores |
| `sudo renet hub stop <username>` | Pára o contentor de um utilizador |
| `sudo renet hub signout <username>` | Termina de imediato a sessão de um utilizador. `--all` em vez do nome de utilizador termina todas as sessões. |

## Opções de arranque

| Opção | Predefinição | Significado |
|---|---|---|
| `--idle-timeout` | `30m` | Remove os contentores inativos há mais do que isto. O respetivo espaço de trabalho e a pasta pessoal mantêm-se. |
| `--max-containers` | `30` | Máximo de contentores em simultâneo |
| `--checkpoint` | off | Sem efeito nesta versão: um contentor inativo é removido e o seu espaço de trabalho mantém-se |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Imagem usada quando nenhuma etiqueta define uma |
| `--port` | `7112` | Porta de escuta do Hub |

## Relacionado

- [Configuração do Hub](/pt/docs/hub-configuration): modelos, limites, hooks e modos
- [OAuth do Hub](/pt/docs/hub-oauth): configuração do fornecedor
- [Operações do Hub](/pt/docs/hub-operations): painel, registo de auditoria e limpeza
- [Rede](/pt/docs/networking)
- [Ambientes de Desenvolvimento](/pt/docs/development-environments)
