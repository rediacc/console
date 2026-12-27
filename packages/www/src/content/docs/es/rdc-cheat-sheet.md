---
title: Hoja de referencia de la CLI RDC
description: "Referencia rápida de los comandos rdc que se usan en todos los despliegues. Añade --help a cualquier comando para ver el conjunto completo de opciones."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
language: es
sourceHash: "680d4ae26532d270"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Hoja de referencia de la CLI RDC

Los comandos que aparecen en todos los despliegues, agrupados por tarea. Un repositorio se nombra con una referencia: `name`, `name:tag` para un fork, y opcionalmente `name@machine`. Los comandos de copia de seguridad y migración están en la [Hoja de referencia de copias de seguridad](/es/docs/rdc-cheat-sheet-backup). Ejecuta cualquier comando con `--help` para ver todas las opciones.

## Ciclo de vida del repositorio

| Comando | Descripción |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Crea un repositorio |
| `rdc repo up <repo>` | Monta y despliega un repositorio |
| `rdc repo down <repo>` | Detiene un repositorio; `--unmount` también lo bloquea |
| `rdc repo list [-m <machine>]` | Lista los repositorios |
| `rdc repo fork <repo> --tag <tag>` | Fork casi instantáneo que comparte los datos sin cambios; `--up` lo inicia |
| `rdc repo promote <repo>:<tag>` | Promueve un fork validado a producción |
| `rdc repo resize <repo> --size <size>` | Cambia el tamaño de un repositorio detenido; `repo expand` hace crecer uno en ejecución |
| `rdc repo delete <repo>` | Elimina un repositorio. El disco de una aplicación se conserva al menos 7 días |
| `rdc repo undelete <repo>` | Recupera una aplicación eliminada |

## Listas exactas de archivos en las copias de seguridad

`rdc backup browse --at` muestra los archivos de una instantánea almacenada. En un repositorio que no arranca por sí solo al iniciar la máquina, esa lista se lee de los archivos actuales y puede diferir un poco de la instantánea. Los archivos restaurados son correctos en ambos casos. La exploración exacta hace que la lista sea exacta. Está desactivada de forma predeterminada y necesita cryptsetup 2.7 o posterior en la máquina.

| Comando | Descripción |
|---------|-------------|
| `rdc repo exact-browse enable <repo>` | La activa; empieza en el próximo montaje. `--yes` omite la pregunta |
| `rdc repo exact-browse disable <repo>` | La desactiva y elimina la clave de inmediato; `-m <machine>` en lugar de un repositorio abarca toda la máquina |
| `rdc repo exact-browse status <repo>` | Muestra el ajuste; `keyActive` indica si la clave está en memoria |

Mientras el repositorio está montado, una segunda copia de su clave de cifrado permanece en la memoria del kernel. Los programas no pueden leerla y nunca se escribe en disco. Root en la máquina puede usarla para abrir otras copias del repositorio. Conviene dejarla desactivada en una máquina cuyo kernel funcione con `lockdown=confidentiality`: allí da a root un poder que root no tiene de otro modo.

Después de `disable`, `status` debe mostrar `keyActive` como `no`. En la máquina, `sudo keyctl search @u logon rediacc:vk:<guid>` no encuentra entonces ninguna clave.

## Secretos por repositorio

Credenciales de solo escritura para el momento del despliegue. `get` devuelve un resumen, nunca el valor. Los forks no heredan secretos, así que defínelos explícitamente en el fork. Consulta [Repositorios](/es/docs/repositories-secrets).

| Comando | Descripción |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Crea un secreto, con el valor desde la entrada estándar; `--mode env\|file` elige cómo se entrega |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Quita un secreto, con su valor desde la entrada estándar como prueba; después hay que definir el nuevo. `--rotate-secret` omite la comprobación y se audita |
| `rdc repo secret list <repo>` | Nombres y modos de entrega |
| `rdc repo secret get <repo> --key <KEY>` | Resumen y modo |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Elimina un secreto |

## Máquinas

| Comando | Descripción |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Registra una máquina |
| `rdc machine setup <machine>` | Aprovisiona una máquina |
| `rdc machine status <machine>` | Estado completo; añade `--system`, `--containers`, `--repositories`, `--services`, `--network` o `--block-devices` para acotar |
| `rdc machine prune <machine>` | Elimina recursos huérfanos; `--dry-run` previsualiza |
| `rdc machine deprovision <machine>` | Destruye una máquina aprovisionada en la nube |

## Terminal, contenedores y sincronización

| Comando | Descripción |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Shell en una máquina, o dentro de un repositorio |
| `rdc term connect <repo> -c "<command>"` | Ejecuta un comando y sale |
| `rdc repo sync upload <repo> --local <paths...>` | Sube archivos o directorios |
| `rdc repo sync download <repo> --local <dir>` | Descarga un directorio |
| `rdc repo logs <repo> -c <container> --follow` | Muestra en flujo los registros de un contenedor |
| `rdc repo exec <repo> -c <container> -- <command>` | Ejecuta un comando en un contenedor; `-i` para un shell |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Reenvía un puerto de un contenedor |
| `rdc vscode connect <repo>` | Sesión SSH remota; `--browser` sirve el editor en un navegador |

## Configuración

| Comando | Descripción |
|---------|-------------|
| `rdc config init <name>` | Crea una configuración con nombre |
| `rdc config list` | Lista las configuraciones; `show` y `current` las inspeccionan |
| `rdc --config <name> <command>` | Ejecuta con una configuración con nombre |
| `rdc doctor` | Comprueba las herramientas y la configuración |

## Comentarios

| Comando | Descripción |
|---------|-------------|
| `rdc feedback report --last` | Previsualiza un informe del último comando fallido; `--yes` lo envía |
| `rdc feedback list` | Sigue los informes |

## Relacionado

- [Hoja de referencia de copias de seguridad](/es/docs/rdc-cheat-sheet-backup)
- [Referencia de la CLI](/es/docs/cli-application)
- [Herramientas](/es/docs/tools)
- [Solución de problemas](/es/docs/troubleshooting)
