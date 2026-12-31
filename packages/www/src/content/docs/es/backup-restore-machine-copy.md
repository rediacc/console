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
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Copias entre máquinas

`rdc repo push` y `rdc repo pull` copian un repositorio cifrado entre dos máquinas que ya están en la configuración, por SSH. En la copia en sí no interviene ningún servidor de cuentas ni almacenamiento en la nube. Ambos comandos necesitan una licencia de repositorio válida, y basta con una Licencia gratuita ([Qué necesita cada operación](/es/docs/subscription-licensing-operations)). Para un historial punto a punto, usa en su lugar las [instantáneas](/es/docs/backup-restore-snapshots).

Cada comando actúa sobre un repositorio, indicado por referencia (`name`, `name:tag` o `name@machine`). No existe una forma para todos los repositorios.

## Un fork en otra máquina

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Esto crea un fork temporal, lo envía a `server-1`, elimina el fork temporal de la primera máquina y arranca la copia en la otra máquina. La configuración la registra como `my-app-server-1:staging`. Sin `--up`, la copia no se arranca.

- El original sigue funcionando y no cambia.
- Todos los datos de la aplicación van con ella, incluidas las contraseñas guardadas. Los límites de recursos, también.
- Tras una interrupción, ejecuta de nuevo el mismo comando. Continúa desde donde se quedó.

Si `server-1` no tiene dominio, la copia no tiene dirección pública. Para darle una:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

La imagen se copia con el mismo GUID, así que es una copia de seguridad o una migración, no un fork. Para una copia independiente, [crea un fork en la otra máquina](#a-fork-on-another-machine). El primer envío lleva la imagen completa. Los siguientes envían solo los bloques modificados respecto a una imagen base conservada, sin ninguna opción. La copia llega como un artefacto de copia de seguridad, no como un repositorio en ejecución. Conviértela en uno con:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opción | Efecto |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destino. Un nombre de almacenamiento se rechaza |
| `--provision <provider>` | Crea el destino mediante un proveedor de nube si no existe |
| `--checkpoint` | No se acepta en esta versión. La aplicación arranca desde su disco |
| `--force` | Sobrescribe una copia de seguridad existente |
| `--bwlimit <limit>` | Límite de transferencia, como `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Elige explícitamente la imagen base o la estrategia de delta de bloques |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Desmonta el repositorio si está montado. Pull se niega a sustituir un repositorio que está en uso, incluido uno basado en directorios.
2. Ejecuta el pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` y `--strategy` equivalen a los de push.
3. Pasa `--up` para montar y desplegar en el mismo comando, o ejecuta `rdc repo up` después.

## Cuando la copia del destino puede ser más reciente

Un push o un pull solo sustituye la copia de su destino cuando esa copia es un estado anterior de lo que se envía. Cualquier actualización normal lo es, y no se pregunta nada.

| La copia del destino | Qué ocurre |
|-----------------------------|--------------|
| Es lo que una transferencia anterior desde aquí dejó allí | Se sustituye |
| Se ha usado allí desde entonces, o se ha puesto otra cosa en su lugar | La transferencia se rechaza antes de enviar nada, también con `--force` |
| Nada demuestra cuál es más antigua | Se aparta, y la transferencia continúa |

El resultado de la transferencia nombra la copia que se ha apartado, con su tamaño y su última escritura. Se conserva hasta que una persona la elimina. `rdc machine health` la notifica, y notifica también las transferencias rechazadas, con el código de salida 1 hasta que alguien decide. En la máquina que tiene la copia, esto muestra cada una con los comandos que la recuperan o la eliminan:

```bash
sudo renet repository put-aside --list
```

La primera transferencia después de una actualización puede apartar una copia una vez, porque ninguna anterior dejó un registro. Se conserva una copia por cada repositorio. Cuando hay una segunda en duda, la transferencia se rechaza.

Arrancar una réplica en espera cuenta como usarla, y el siguiente push hacia ella se rechaza. Para probar una réplica en espera, haz un fork de la copia allí y arranca el fork.

Una escritura cuenta por su hora. rdc no ve una que devuelve a un archivo de un repositorio basado en directorios exactamente su hora anterior, como pueden hacer `rsync --inplace -t` o un contenedor de VeraCrypt.

Un pull no comprueba antes el espacio libre. En la máquina que descarga necesita un espacio de hasta el tamaño del repositorio. Cuando el disco se llena, el pull falla, lo que había descargado se elimina y la copia que hay allí queda como estaba.

El rdc que inicia la transferencia es el que decide esto, así que todo ordenador y toda tarea que haga push necesita un rdc actualizado.

## Ver lo que dejó un envío

```bash
rdc repo list --machine server-1
```

La copia aparece con su propio nombre. Una segunda fila con un GUID en bruto es la base conservada que hace incremental el siguiente envío. `rdc backup list --machine <machine>` lee solo las carpetas `hot/` y `cold/` de las ejecuciones programadas, así que no muestra una copia enviada.

## Migrar

```bash
rdc repo migrate my-app@server-1 --to server-2
```

La migración transfiere en dos fases, una copia masiva mientras el repositorio funciona y una breve parada para el delta. Mueve el repositorio: después no se ejecuta nada en la máquina antigua. Su disco se conserva allí al menos 7 días, o con `--keep-source` hasta que una persona lo elimine. Consulta [el disco antiguo](/es/docs/repositories-migrate#the-old-disk). Push deja intacto el origen.

| Opción | Efecto |
|--------|--------|
| `--provision <provider>` | Crea el destino mediante un proveedor como `hetzner` o `linode` |
| `--checkpoint` | No se acepta en esta versión. La aplicación arranca desde su disco |
| `--skip-dns` | Omite la actualización de los registros DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Igual que en push |

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Descarga de copias de seguridad](/es/docs/backup-download)
- [Repositorios](/es/docs/repositories)
