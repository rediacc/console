---
title: Repositorios
description: "Crea, monta, lista, bifurca y elimina repositorios cifrados en máquinas remotas."
category: Guides
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: es
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repositorios

Un repositorio es una unidad cifrada y aislada en una máquina remota, con su propia clave, que se guarda en la configuración del cliente. Una vez montado, ofrece un sistema de archivos aislado para los datos de la aplicación, un daemon de Docker dedicado separado del del host y un rango de red privado con una dirección propia para cada servicio.

## Crear un repositorio

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` y `--size` (por ejemplo `5G` o `50G`) son obligatorios. El comando genera los valores del repositorio, entre ellos:

- **GUID del repositorio**: identifica el repositorio en la máquina.
- **Clave de disco**: la frase de contraseña que abre el disco del repositorio y sus copias de seguridad. Se guarda en la configuración del cliente, en el campo `credential`, y no se almacena en la máquina.

> **Guarda la clave de disco en un lugar seguro.** Si se pierde la clave de disco, los datos no se pueden recuperar.

## Montar y desmontar

El montaje forma parte del despliegue: `rdc repo up` descifra y monta el repositorio y después ejecuta su Rediaccfile. No hay un comando de montaje aparte.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` no se acepta en esta versión. La aplicación arranca desde su disco. Consulta [Servicios](/es/docs/services) para iniciar y detener.

## Comprobar el estado y listar

```bash
rdc repo status my-app
rdc repo list -m server-1
```

La lista muestra una columna `Type`:

| Tipo | Significado |
|---|---|
| `grand` | Un repositorio de nivel superior |
| `fork` | Un fork de otro repositorio |
| `unknown` | La CLI no puede clasificar el repositorio, normalmente un resto de una operación interrumpida |

Limpia las entradas desconocidas con [`rdc machine prune --prune-unknown`](/es/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Un fork es un repositorio nuevo e independiente con su propio GUID y su propio rango de red. Comparte con su original los datos sin cambios, así que está listo en segundos sea cual sea el tamaño y solo ocupa disco extra a medida que cambia.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Un fork empieza con la clave de disco y los datos del original, incluidas las credenciales guardadas en archivos. Consulta [Lo que Rediacc no aísla](/es/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Los secretos, las concesiones de GPU y las concesiones de privilegios no se copian. Un fork empieza sin ellos. Consulta [Secretos](/es/docs/repositories-secrets).
- `--no-wait` vuelve cuando los contenedores han arrancado. Sigue el progreso con `rdc machine status <machine> --containers`.

Para congelar, nombrar y fusionar forks como commits de git, consulta [Ramificación al estilo git](/es/docs/repo-branching).

## Corregir la propiedad

Los archivos subidos desde una estación de trabajo conservan la propiedad del usuario local. Entrégalos al usuario universal `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` fija otro propietario. `--root-owned` entrega a ese propietario los archivos que pertenecen a root, con `--dry-run` para previsualizar y `--undo` para revertir. La [Guía de migración](/es/docs/migration) muestra cuándo usarlo.

## Validar y aplicar una plantilla

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` comprueba la integridad del sistema de archivos. `template list` muestra las plantillas disponibles.

## Eliminar

```bash
rdc repo delete my-app
```

La aplicación se detiene, y su máquina conserva el disco al menos 7 días. Hasta entonces se puede recuperar con sus datos, sus secretos y sus copias de seguridad en la nube:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Un fork se elimina de inmediato, y sus datos no se pueden recuperar. Una persona también puede eliminar una aplicación de inmediato, con `--now` en un terminal. Un agente de IA no puede.

Añade `--dry-run` para previsualizar. Con `--now`, añade `--purge-backups` para que sus copias de seguridad en la nube se eliminen tras el plazo de [destrucción diferida](/es/docs/backup-restore-retention#delayed-destruction), de 7 días por defecto, en lugar de dejar que caduquen.

## Relacionado

- [Almacenamiento y tamaño](/es/docs/repositories-storage): redimensionar, trim y crecimiento automático
- [Límites de recursos](/es/docs/repositories-limits): memoria, CPU, E/S y volumen en RAM
- [Secretos](/es/docs/repositories-secrets): credenciales para el momento del despliegue
- [Mover un repositorio](/es/docs/repositories-migrate): desarrollo de un traslado y limpieza
- [Servicios](/es/docs/services)
