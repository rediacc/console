---
title: Destinos de copia de seguridad
description: Envía cada estrategia de copia de seguridad a más de un almacén, restaura desde el almacén que tenga la mejor instantánea y lee una fila de estado por destino.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: es
sourceHash: "b01b885de3164b32"
sourceCommit: "ca087e2d584b89f26a36ed19fba9705c57671b42"
---

# Destinos de copia de seguridad

Una estrategia de copia de seguridad puede escribir en más de un almacén. Cada destino es un punto de recuperación independiente, con su propia instantánea y su propia fila de estado, de modo que un almacén que falla nunca estropea a otro. Todos los almacenes pertenecen a una misma cuenta.

## Almacenes

Cada suscripción tiene un almacén llamado `home`, en el que escribe un destino que no nombra ningún almacén. Se pueden registrar otros dos tipos.

- `hosted-r2`: una segunda región alojada. El registro requiere un id y la región.
- `customer-s3`: un bucket en S3, RustFS o cualquier servicio compatible con S3. El registro requiere un id, el endpoint HTTPS, el bucket, la región de firma (por defecto `us-east-1`) y un par de claves de acceso.

Una máquina nunca guarda las claves de un bucket del cliente, solo URL de corta duración para un almacén.

El registro es una llamada a la API de la cuenta, no un comando de `rdc`: `POST /backups/stores` registra, `GET /backups/stores` lista y `DELETE /backups/stores/<id>` da de baja. Los cambios necesitan un token de API con el ámbito `backup:manage`, creado por un propietario o administrador actual de la organización, y para listar hace falta `backup:read`. Cada cambio se audita, y ningún listado muestra un secreto.

El servidor comprueba un almacén antes de aceptarlo. Se rechazan los almacenes que no aplican sumas de verificación, un endpoint debe usar HTTPS en el puerto 443 y no puede estar en una red interna, y un almacén que rechaza un borrado se registra con la limpieza desactivada. Registrar un id existente rota sus credenciales. Un almacén no se puede dar de baja mientras un destino activado lo nombre, y `home` no se puede dar de baja.

El plan limita el número de almacenes, `home` incluido: 1 con la licencia gratuita, 2 en el plan Gratis, 3 en Professional, 5 en Business y 10 en Enterprise.

## Nombrar el almacén de un destino

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` necesita `--destination` y por defecto vale `home`. Dos destinos activados de una misma estrategia no pueden nombrar el mismo almacén, y un almacén no registrado se rechaza mostrando la lista de ids registrados.

Cada ejecución programada toma una instantánea por destino activado, en el orden de declaración. Un destino que falla no omite el siguiente, y la ejecución termina igualmente con un código distinto de cero. `--replicate-from <storeId>` convierte un destino en una réplica que el servidor de cuentas rellena desde otro almacén, de modo que la máquina no sube nada a él.

## Restaurar desde un almacén

`backup restore`, `backup browse --at` y `backup download --store` aceptan `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Sin `--from`, el servidor de cuentas ordena los almacenes que contienen el linaje, empezando por aquel cuya instantánea más reciente superó su última verificación. El comando empieza por ahí y pasa al siguiente cuando el fallo pertenece al almacén: un error del servidor, una concesión rechazada o un endpoint que no responde. Una instantánea que falta, caducada o dañada se ve igual en todas partes, así que en ese caso se muestra ese error. Con `--from`, solo se lee ese almacén. Si no se puede leer el orden, se usa `home`.

## Estado por destino

`rdc backup status` imprime una fila por destino: el almacén, su última ejecución y resultado, su instantánea más reciente, el resultado de la última verificación y si la limpieza está activada. La instantánea más reciente es la de cualquier repositorio de la máquina, así que dos columnas más nombran repositorios concretos: `stopped` enumera los que tienen atrasada su propia copia de seguridad, y `noBackup` los que no tienen ninguna propia. Una copia detenida hace que el comando termine con código de salida 1. Que falte una copia no lo hace, porque una programación puede dejar fuera un repositorio a propósito. Un almacén sobre el que la cuenta no puede informar muestra `-`, y la comprobación de ejecuciones omitidas se hace por almacén.

## Cuota y limpieza

Los almacenes alojados cuentan para la cuota del plan según los bytes únicos físicos almacenados, que muestra `rdc backup usage`. Los bytes de un bucket del cliente no se cuentan, pero los metadatos que se guardan para él se miden igual que los de un almacén alojado.

Un almacén con la limpieza desactivada conserva todos los objetos. Las instantáneas caducadas dejan de ofrecerse para restaurar, y el bucket crece hasta que se vuelva a registrar el mismo id con claves que puedan borrar.

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Retención y almacenamiento](/es/docs/backup-restore-retention)
- [Copias de seguridad programadas](/es/docs/backup-restore-schedules)
