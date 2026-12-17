---
title: Hub
description: "Da a cada usuario un entorno de contenedores autenticado y aislado, con su propio daemon de Docker, que se inicia bajo demanda y recibe un punto de control cuando está inactivo."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: es
sourceHash: "e6b810a3d351c5ba"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hub

El Hub ofrece entornos en contenedores por usuario tras un inicio de sesión OAuth2. Los usuarios abren una URL, se autentican con cualquier proveedor OAuth2 y llegan a un contenedor personal. Los contenedores se inician bajo demanda, cada usuario obtiene un daemon de Docker aislado, y las sesiones inactivas reciben un punto de control con CRIU para reanudarse en segundos.

El Hub se configura por completo mediante etiquetas en un servicio del `docker-compose.yml` de un repositorio. Se ejecuta como servicio en el host, instalado en la máquina con `sudo renet hub install`.

## Cómo funciona

1. Un usuario abre `code.example.com`, o cualquier otro prefijo configurado.
2. Sin una cookie de sesión, el Hub redirige al proveedor OAuth2.
3. Tras iniciar sesión, el Hub busca el contenedor del usuario. Si no existe, crea un daemon de Docker dedicado e inicia el contenedor.
4. Las peticiones se envían mediante proxy a ese contenedor.
5. Pasado el tiempo de inactividad, el contenedor recibe un punto de control y el daemon del usuario se detiene para liberar memoria. El siguiente inicio de sesión restaura ambos.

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
         - --checkpoint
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

2. Pon los ajustes de OAuth2 en `hub/.env` (consulta [OAuth del Hub](/es/docs/hub-oauth)).
3. Instala la unidad del host, una sola vez, como root:

   ```bash
   sudo renet hub install /path/to/docker-compose.yml
   systemctl daemon-reload && systemctl enable --now rediacc-hub
   ```

## Comandos

| Comando | Finalidad |
|---|---|
| `sudo renet hub install <compose-file>` | Crea el servicio del host para los servicios con `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Elimina el servicio. Los data-roots de los usuarios se conservan. |
| `sudo renet hub gc <workspace-dir>` | Elimina los data-roots abandonados por usuario (`--max-age`, `--dry-run`) |
| `renet hub status` | Estado JSON de todos los contenedores |
| `renet hub stop <username>` | Detiene el contenedor de un usuario |

## Opciones de inicio

| Opción | Valor por defecto | Significado |
|---|---|---|
| `--idle-timeout` | `30m` | Aplica un punto de control o detiene los contenedores inactivos durante más que esto |
| `--max-containers` | `30` | Máximo de contenedores simultáneos |
| `--checkpoint` | desactivado | Aplica puntos de control con CRIU a los contenedores inactivos |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Imagen usada cuando ninguna etiqueta define una |
| `--port` | `7112` | Puerto de escucha del Hub |

## Relacionado

- [Configuración del Hub](/es/docs/hub-configuration): plantillas, límites, hooks y modos
- [OAuth del Hub](/es/docs/hub-oauth): configuración del proveedor
- [Operaciones del Hub](/es/docs/hub-operations): panel, registro de auditoría y limpieza
- [Redes](/es/docs/networking)
- [Entornos de desarrollo](/es/docs/development-environments)
