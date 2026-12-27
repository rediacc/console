---
title: Hub
description: "Da a cada usuario un entorno de contenedores autenticado y aislado, con su propio daemon de Docker, que se inicia bajo demanda y se elimina cuando está inactivo, mientras que el espacio de trabajo se conserva."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: es
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

El Hub ofrece entornos en contenedores por usuario tras un inicio de sesión OAuth2. Los usuarios abren una URL, se autentican con cualquier proveedor OAuth2 y llegan a un contenedor personal. Los contenedores se inician bajo demanda, cada usuario obtiene un daemon de Docker aislado, y un contenedor inactivo se elimina mientras su espacio de trabajo se conserva.

El Hub se configura por completo mediante etiquetas en un servicio del `docker-compose.yml` de un repositorio. Se ejecuta como servicio en el host, instalado en la máquina con `sudo renet hub install`, un comando del agente de Rediacc en la máquina.

## Cómo funciona

1. Un usuario abre `code.example.com`, o cualquier otro prefijo configurado.
2. Sin una cookie de sesión, el Hub redirige al proveedor OAuth2.
3. Tras iniciar sesión, el Hub busca el contenedor del usuario. Si no existe, crea un daemon de Docker dedicado e inicia el contenedor.
4. Las peticiones se envían mediante proxy a ese contenedor.
5. Pasado el tiempo de inactividad, el contenedor se elimina y el daemon del usuario se detiene para liberar memoria. El espacio de trabajo y la carpeta personal se conservan. La siguiente visita crea un contenedor nuevo. Los archivos del espacio de trabajo y de la carpeta personal están ahí. Los programas en ejecución, las sesiones de terminal y todo lo instalado en otro lugar del contenedor ya no están.

## Configurar un Hub

1. Añade el servicio Hub al `docker-compose.yml` del repositorio. La etiqueta `rediacc.install_as=systemd` lo ejecuta como servicio del host, que es lo que requieren los daemons por usuario:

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

   Cada ruta necesita su propio router de Traefik que apunte al puerto del Hub, 7112.

2. Pon los ajustes de OAuth2 y `HUB_DOMAIN` en `hub/.env` (consulta [OAuth del Hub](/es/docs/hub-oauth)). Define ahí también `HUB_ALLOWED_GROUPS` con los grupos cuyos miembros pueden iniciar sesión, separados por comas: sin esa variable, el Hub rechaza todo inicio de sesión.
3. Inicia el repositorio una vez con `rdc repo up`. Después instala el servicio del host en la máquina, como root. Ejecuta el comando en la carpeta del archivo compose, porque lee desde ahí los ajustes del repositorio:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` conserva los ajustes que la shell ya tiene, porque `sudo` por sí solo los descarta. Cuando falta un ajuste sin el cual el Hub no puede iniciarse, el comando lo nombra y no escribe nada. En caso contrario, también inicia el Hub.

## Comandos

| Comando | Finalidad |
|---|---|
| `sudo renet hub install <compose-file>` | Crea el servicio del host para los servicios con `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Elimina el servicio. Los data-roots de los usuarios se conservan. |
| `sudo renet hub gc <workspace-dir>` | Elimina los data-roots abandonados por usuario (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Estado JSON de todos los contenedores |
| `sudo renet hub stop <username>` | Detiene el contenedor de un usuario |
| `sudo renet hub signout <username>` | Termina ahora la sesión de un usuario. `--all` en lugar del nombre de usuario termina todas las sesiones. |

## Opciones de inicio

| Opción | Valor por defecto | Significado |
|---|---|---|
| `--idle-timeout` | `30m` | Elimina los contenedores inactivos durante más que esto. Su espacio de trabajo y su carpeta personal se conservan. |
| `--max-containers` | `30` | Máximo de contenedores simultáneos |
| `--checkpoint` | desactivado | Sin efecto en esta versión: un contenedor inactivo se elimina y su espacio de trabajo se conserva |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Imagen usada cuando ninguna etiqueta define una |
| `--port` | `7112` | Puerto de escucha del Hub |

## Relacionado

- [Configuración del Hub](/es/docs/hub-configuration): plantillas, límites, hooks y modos
- [OAuth del Hub](/es/docs/hub-oauth): configuración del proveedor
- [Operaciones del Hub](/es/docs/hub-operations): panel, registro de auditoría y limpieza
- [Redes](/es/docs/networking)
- [Entornos de desarrollo](/es/docs/development-environments)
