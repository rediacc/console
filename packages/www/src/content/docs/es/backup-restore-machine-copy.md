---
title: Copias entre máquinas
description: Envía un repositorio a otra máquina, tráelo de vuelta, lista lo que dejó un envío y migra un repositorio entre máquinas.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: es
sourceHash: "19df592b8f855896"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Copias entre máquinas

`rdc repo push` y `rdc repo pull` copian un repositorio cifrado entre dos máquinas que ya están en la configuración, por SSH. En la copia en sí no interviene ningún servidor de cuentas ni almacenamiento en la nube. Ambos comandos necesitan una licencia de repositorio válida, y basta con una Licencia gratuita ([Qué necesita cada operación](/es/docs/subscription-licensing-operations)). Para un historial punto a punto, usa en su lugar las [instantáneas](/es/docs/backup-restore-snapshots).

Cada comando actúa sobre un repositorio, indicado por referencia (`name`, `name:tag` o `name@machine`). No existe una forma para todos los repositorios.

## Push

```bash
rdc repo push my-app --to server-1
```

La imagen se copia con el mismo GUID, así que es una copia de seguridad o una migración, no un fork. Para una copia independiente, ejecuta antes `rdc repo fork` y envía el fork. El primer envío lleva la imagen completa. Los siguientes envían solo los bloques modificados respecto a una imagen base conservada, sin ninguna opción. La copia llega como un artefacto de copia de seguridad, no como un repositorio en ejecución. Conviértela en uno con:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opción | Efecto |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destino. Un nombre de almacenamiento se rechaza |
| `--provision <provider>` | Crea el destino mediante un proveedor de nube si no existe |
| `--checkpoint` | Crea antes un punto de control CRIU, para contenedores etiquetados con `rediacc.checkpoint=true` |
| `--force` | Sobrescribe una copia de seguridad existente |
| `--bwlimit <limit>` | Límite de transferencia, como `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Elige explícitamente la imagen base o la estrategia de delta de bloques |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Desmonta el repositorio si está montado. Pull se niega a sobrescribir un repositorio montado, salvo los basados en directorios.
2. Ejecuta el pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` y `--strategy` equivalen a los de push.
3. Pasa `--up` para montar y desplegar en el mismo comando, o ejecuta `rdc repo up` después.

## Ver lo que dejó un envío

```bash
rdc repo list --machine server-1
```

La copia aparece con su propio nombre. Una segunda fila con un GUID en bruto es la base conservada que hace incremental el siguiente envío. `rdc backup list --machine <machine>` lee solo las carpetas `hot/` y `cold/` de las ejecuciones programadas, así que no muestra una copia enviada.

## Migrar

```bash
rdc repo migrate my-app@server-1 --to server-2
```

La migración transfiere en dos fases, una copia masiva mientras el repositorio funciona y una breve parada para el delta. Mueve el repositorio, así que las imágenes de origen se eliminan después. Pasa `--keep-source` para conservarlas. Push deja intacto el origen.

| Opción | Efecto |
|--------|--------|
| `--provision <provider>` | Crea el destino mediante un proveedor como `hetzner` o `linode` |
| `--checkpoint` | Mueve también la memoria de los procesos |
| `--skip-dns` | Omite la actualización de los registros DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Igual que en push |

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Descarga de copias de seguridad](/es/docs/backup-download)
- [Repositorios](/es/docs/repositories)
