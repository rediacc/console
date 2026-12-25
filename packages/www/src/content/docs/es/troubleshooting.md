---
title: Solución de problemas
description: "Soluciones para los problemas habituales de SSH, configuración, repositorios, servicios, Docker y terminal, y cómo contactar con el soporte."
category: Guides
tags:
  - operations
subcategory: operations
order: 10
language: es
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# Solución de problemas

La mayoría de los problemas aparecen en unos pocos sitios: la conexión SSH, la configuración de la máquina, los servicios de un repositorio o su daemon de Docker. Empieza con `rdc doctor`, que comprueba la CLI, el agente de Rediacc, Docker y la configuración activa y termina con `0`, `1` (advertencias) o `2` (errores).

## Falla la conexión SSH

1. Prueba la conexión con `rdc term connect server-1 -c "hostname"`. Verifica el DNS, el puerto SSH y la autenticación por clave en un solo paso.
2. Confirma la dirección, el usuario y el puerto con `rdc machine list`.
3. Conéctate a mano con `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` para distinguir un problema de la CLI de uno de red.
4. Actualiza las claves de host con `rdc machine scan-keys server-1`.

## La clave de host no coincide

Un servidor reinstalado o unas claves SSH cambiadas producen "host key verification failed". Obtén las claves nuevas, lo que actualiza la configuración:

```bash
rdc machine scan-keys server-1
```

## Falla la configuración de la máquina

- El usuario SSH necesita `sudo` sin contraseña.
- El servidor necesita espacio libre en disco.
- Vuelve a ejecutar con `--debug` para obtener una salida detallada: `rdc machine setup server-1 --debug`.

Las causas específicas de cada distribución (SELinux, AppArmor, gestores de paquetes, un módulo del kernel que falta) están en [Solución de problemas: distribuciones](/es/docs/troubleshooting-distributions).

## Falla la creación del repositorio

- Confirma que la configuración de la máquina terminó, de modo que el datastore existe.
- Comprueba el espacio libre en disco.
- Vuelve a ejecutar la configuración para reinstalar el agente de Rediacc si falta.

## Los servicios no arrancan

1. Comprueba que el Rediaccfile es Bash válido.
2. Comprueba que llama a `renet compose --`, no a `docker compose` ([Servicios](/es/docs/services)).
3. Comprueba que se pueden descargar las imágenes, por ejemplo con `renet compose -- pull` en `up()`.
4. Lee los registros de los contenedores:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permiso denegado

- Las operaciones de repositorio se ejecutan mediante `sudo` en el servidor, así que el usuario SSH debe tener permitido usarlo.
- Comprueba los permisos del directorio del datastore.

## Problemas con Docker

Los contenedores en el Docker del host en lugar del del repositorio, la falta de red dentro de `docker run` y un daemon que falla tras una actualización del agente de Rediacc se tratan en [Solución de problemas: Docker](/es/docs/troubleshooting-docker).

## Errores de permisos de VS Code

Un error como `scp: ... Permission denied` en `rdc vscode connect` procede de archivos que dejó una sesión de una versión antigua del agente de Rediacc. Las versiones actuales reparan la propiedad al conectar. Si el error persiste, [reinicia el daemon del repositorio](/es/docs/troubleshooting-docker) y vuelve a conectar.

## La terminal no se abre

- Ejecuta los comandos en línea con `rdc term connect server-1 -c "ls -la"`.
- Añade `--external` para forzar una ventana de terminal aparte.
- En Linux, instala `gnome-terminal`, `xterm` u otro emulador de terminal.

## Contactar con el soporte

Cuando estas soluciones no ayudan, la página Support del portal (`/account/support`) envía un mensaje al equipo de Rediacc. Se espera respuesta en un plazo de 48 horas.

1. Ejecuta `rdc doctor` y conserva su salida.
2. Elige un asunto: General Inquiry, Technical Support, Partnership, Disaster Recovery u Other.
3. Describe el problema con el comando, el texto del error y la máquina implicada.
4. Selecciona **Send Message**.

## Relacionado

- [Monitorización](/es/docs/monitoring)
- [Solución de problemas: Docker](/es/docs/troubleshooting-docker)
- [Servicios](/es/docs/services)
- [Requisitos](/es/docs/requirements)
