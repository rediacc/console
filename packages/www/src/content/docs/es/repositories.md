---
title: Repositorios
description: "Crea, monta, lista, bifurca y elimina repositorios cifrados con LUKS en máquinas remotas."
category: Guides
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: es
sourceHash: "a55e02da7f8ec219"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Repositorios

Un repositorio es una imagen de disco cifrada con LUKS en una máquina remota. Una vez montado, ofrece un sistema de archivos aislado para los datos de la aplicación, un daemon de Docker dedicado separado del del host y un rango privado de IP de loopback para sus servicios.

## Crear un repositorio

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` y `--size` (por ejemplo `5G` o `50G`) son obligatorios. El comando imprime tres valores generados:

- **GUID del repositorio**: identifica la imagen cifrada en la máquina.
- **Credencial**: la frase de contraseña que desbloquea la imagen. Se guarda en la configuración local de la CLI y no se almacena en la máquina.
- **ID de red**: selecciona la subred de loopback del repositorio.

> **Guarda la credencial en un lugar seguro.** Si se pierde la credencial, los datos no se pueden recuperar.

## Montar y desmontar

El montaje forma parte del despliegue: `rdc repo up` descifra y monta el repositorio y después ejecuta su Rediaccfile. No hay un comando de montaje aparte.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` crea un punto de control CRIU de los contenedores con la etiqueta `rediacc.checkpoint=true` antes de desmontar. Consulta [Servicios](/es/docs/services) para iniciar y detener.

## Comprobar el estado y listar

```bash
rdc repo status my-app
rdc repo list -m server-1
```

La lista muestra una columna `Type`:

| Tipo | Significado |
|---|---|
| `grand` | Un repositorio de nivel superior |
| `fork` | Un fork copy-on-write de otro repositorio |
| `unknown` | La CLI no puede clasificar el repositorio, normalmente un resto de una operación interrumpida |

Limpia las entradas desconocidas con [`rdc machine prune --prune-unknown`](/es/docs/pruning#phase-3---prune-unknown-surgical).

## Fork

Un fork es un repositorio nuevo con su propio GUID e ID de red que comparte los datos del original mediante copy-on-write. Hacer un fork tarda más o menos lo mismo con cualquier tamaño.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- Un fork comparte la credencial y los datos en disco del original, incluidas las credenciales guardadas en archivos. Consulta [Lo que Rediacc no aísla](/es/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Los secretos, las concesiones de GPU y las concesiones de privilegios no se copian. Un fork empieza sin ellos. Consulta [Secretos](/es/docs/repositories-secrets).
- `--no-wait` vuelve cuando los contenedores han arrancado. Sigue el progreso con `rdc machine status <machine> --containers`.

Para congelar, nombrar y fusionar forks como commits de git, consulta [Ramificación al estilo git](/es/docs/repo-branching).

## Corregir la propiedad

Los archivos subidos desde una estación de trabajo llegan con el UID local. Asígnalos al usuario universal (UID 7111):

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` fija otro propietario. `--root-owned` entrega a ese propietario los archivos que pertenecen a root, con `--dry-run` para previsualizar y `--undo` para revertir. La [Guía de migración](/es/docs/migration) muestra cuándo usarlo.

## Validar y aplicar una plantilla

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` comprueba la integridad del sistema de archivos. `template list` muestra las plantillas disponibles.

## Eliminar

```bash
rdc repo delete my-app
```

Eliminar destruye la imagen cifrada y no se puede deshacer. La entrada de configuración de un fork se archiva y se puede restaurar con `rdc repo admin archive restore`. En un repositorio grand, `--archive-config` archiva también la entrada. Añade `--dry-run` para previsualizar, o `--purge-backups` para eliminar ahora sus copias de seguridad en la nube en lugar de dejar que caduquen.

## Relacionado

- [Almacenamiento y tamaño](/es/docs/repositories-storage): redimensionar, trim y crecimiento automático
- [Límites de recursos](/es/docs/repositories-limits): memoria, CPU, E/S y volumen en RAM
- [Secretos](/es/docs/repositories-secrets): credenciales para el momento del despliegue
- [Mover un repositorio](/es/docs/repositories-migrate): migración en vivo y limpieza
- [Servicios](/es/docs/services)
