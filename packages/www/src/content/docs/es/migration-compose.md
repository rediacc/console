---
title: Migrar archivos compose
description: "Adapta un docker-compose.yml a un repositorio de Rediacc: red del host, nombres de servicio y enlace automático."
category: Guides
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: es
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Migrar archivos compose

Cada repositorio ejecuta su propio daemon de Docker, y cada uno de sus servicios recibe su propia dirección. Un archivo compose escrito para Docker normal necesita eliminar unas pocas cosas antes de ejecutarse con `renet compose`, el comando del agente de Rediacc que inicia los servicios. No hace falta añadir nada.

`rdc repo import-check` enumera los cambios que necesita un archivo compose, comprobados contra las reglas que aplica un repositorio. Consulta [Revisa primero la aplicación](/es/docs/migration#check-the-app-first).

## Antes y después

Archivo tradicional:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Archivo del repositorio:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Qué cambia

1. **Elimina las asignaciones `ports:`.** La red del host las ignora. Para exponer un servicio por HTTP, añade la etiqueta `rediacc.service_port`. El reenvío TCP y UDP usa `rediacc.tcp_ports` y `rediacc.udp_ports`.
2. **Elimina `network_mode`.** `renet compose` activa la red del host en todos los servicios.
3. **Conserva las políticas de reinicio.** Se gestionan automáticamente, y un vigilante recupera los contenedores detenidos.
4. **Conéctate por el nombre del servicio.** Cada nombre de servicio se resuelve a la dirección correcta dentro del repositorio, por ejemplo `postgres` o `redis`. Las IP en bruto en las cadenas de conexión, sobre todo las guardadas en bases de datos o archivos de configuración, rompen el aislamiento de los forks. Los nombres se resuelven correctamente en todos los forks.
5. **No toques el enlace.** Un servicio puede escuchar en `0.0.0.0` o en `localhost` y aun así acaba en su propia dirección. No pueden producirse conflictos de puertos entre repositorios.

La dirección de un servicio también está disponible como `{SERVICE}_IP`: el nombre del servicio en mayúsculas, con los guiones sustituidos por guiones bajos. El servicio `listmonk-app` pasa a ser `LISTMONK_APP_IP`. El enlace explícito a ella es opcional.

## Ajustes bloqueados

`privileged: true`, `pid: host`, `ipc: host` y los montajes bind del host sobre rutas del sistema se rechazan. No definas las etiquetas que inyecta `renet compose`, como `rediacc.service_ip`. Las etiquetas que se definen a mano figuran en [Etiquetas de enrutamiento](/es/docs/networking-labels).

## Comprobar el resultado

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Si un servicio se comporta mal, confirma que se inició mediante `renet compose` y no con `docker compose`.

## Relacionado

- [Guía de migración](/es/docs/migration)
- [Servicios](/es/docs/services-networking) para la asignación de direcciones
- [Redes](/es/docs/networking) para rutas y dominios
- [Reglas de Rediacc](/es/docs/rules-of-rediacc)
