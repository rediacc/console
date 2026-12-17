---
title: Herramientas
description: "Sincroniza archivos, abre terminales, haz túneles de puertos y conecta VS Code a máquinas y repositorios por SSH."
category: Guides
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: es
sourceHash: "bb3fdb758215a1a5"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Herramientas

Cuatro comandos cubren el trabajo diario en máquinas y repositorios: `repo sync` mueve archivos, `term` abre shells, `repo logs` y `repo exec` llegan a los contenedores y `vscode` abre un editor. Todos funcionan por SSH y no necesitan ningún agente en el servidor. Las actualizaciones automáticas de la CLI están en [Instalación](/es/docs/installation).

## Sincronizar archivos

`repo sync` usa rsync por SSH. Las rutas remotas son relativas al montaje del repositorio.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` acepta varias rutas al subir. `--remote` y `--remote-file` son mutuamente excluyentes, y `--remote-file` admite exactamente un archivo local.

| Opción | Descripción |
|--------|-------------|
| `--dry-run` | Previsualiza los cambios sin transferir |
| `--mirror` | Elimina los archivos sobrantes en el destino; solo para orígenes que son directorios |
| `--verify` | Verifica las sumas de verificación tras la transferencia |
| `--exclude <patterns...>` | Omite las rutas que coinciden |

## Abrir una terminal

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Un nombre de máquina abre un shell en el servidor. Un nombre de repositorio abre un shell dentro del sandbox del repositorio, con `DOCKER_HOST` apuntando al daemon propio del repositorio, así que `docker ps` lista solo sus contenedores. `-c` ejecuta un comando y sale.

## Llegar a los contenedores

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Ambos comandos nombran el contenedor con `-c`. `repo logs` acepta además `--lines <n>` y `--timestamps`. `repo exec` acepta `-i` para mantener abierta la entrada estándar, que necesita un shell, y `-u <user>`.

El estado de los contenedores de toda una máquina se obtiene con `rdc machine status server-1 --containers`.

## Reenviar un puerto

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

El túnel abre un puerto local que llega al contenedor. Sin `--port`, el comando detecta el puerto de un único contenedor en ejecución.

## Usar VS Code

Instala la extensión [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) y después:

```bash
rdc vscode connect my-app
```

El comando encuentra VS Code, escribe la configuración SSH y abre una ventana Remote SSH en la ruta del repositorio. Comandos relacionados:

`rdc vscode list` muestra las conexiones que creó, `rdc vscode cleanup` las elimina (`--all` para todas) y `rdc vscode check` verifica VS Code y la extensión.

### VS Code en el navegador

Sin un VS Code local, sirve el editor desde dentro del sandbox del repositorio y ábrelo en cualquier navegador:

```bash
rdc vscode connect my-app --browser
```

El servidor del editor se instala una sola vez en la máquina y se ejecuta dentro del sandbox, de modo que el árbol de archivos y la terminal ven exactamente lo que ve el repositorio. Un túnel SSH y una URL por sesión abren el navegador. El servidor sigue funcionando cuando se cierra el túnel, así que una reconexión lo reutiliza. Gestiónalo con `rdc vscode serve status my-app` y `rdc vscode serve stop my-app`.

| Opción | Descripción |
|--------|-------------|
| `--no-open` | Imprime la URL en lugar de abrir el navegador |
| `--url-only` | Imprime una línea con la URL para scripts y mantiene el túnel |
| `--server-provider <id>` | `openvscode` (predeterminado) o `code-server` |
| `--server-archive <file>` | Instala desde un tarball que ya está en la máquina, sin internet |

## Relacionado

- [Repositorios](/es/docs/repositories)
- [La CLI y el agente de servidor](/es/docs/rdc-vs-renet)
- [Hoja de referencia](/es/docs/rdc-cheat-sheet)
- [Solución de problemas](/es/docs/troubleshooting)
