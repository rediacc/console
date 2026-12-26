---
title: Estructura de la configuración
description: El archivo de configuración de la CLI, qué contiene cada sección y cómo editarlo con seguridad
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: es
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Estructura de la configuración

Cada configuración es un archivo JSON en `~/.config/rediacc/`. El predeterminado es `rediacc.json`, y una configuración con nombre usa su nombre como nombre de archivo (`production.json`). Los campos se agrupan por finalidad, y el `schemaVersion` de nivel superior (actualmente `3`) permite a la CLI rechazar los archivos que no entiende.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Secciones

| Sección | Contenido |
|---|---|
| `id`, `version` | Un UUID fijo y un contador que aumenta con cada cambio, usado para detectar ediciones simultáneas en el almacén de configuración |
| `defaults` | Valores predeterminados no sensibles, como `machine`, `language` y `universalUser` |
| `credentials` | El par de claves SSH y los hosts conocidos, y el token de la API de DNS |
| `resources.machines` | Los datos de conexión SSH de cada máquina |
| `resources.repositories` | El GUID y la clave de disco de cada repositorio |
| `resources.backupStrategies` | Programación, modo, retención y destinos |
| `infra` | Ajustes de certificados y DNS |
| `encryption.mode` | `plaintext` (predeterminado) o `master-password` |
| `remote` | Solo está presente cuando la configuración se sincroniza con el [almacén de configuración cifrado](/es/docs/config-storage) |

Con `master-password`, cada secreto se cifra por separado, y solo aparece una solicitud cuando un comando lee un secreto, así que `rdc machine list` nunca la pide.

## Editar con seguridad

Es preferible usar la CLI antes que un editor de texto.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` cambia un valor. Los campos sensibles necesitan `--current`, que demuestra que se conoce el valor anterior.
- Un secreto nunca va en la línea de comandos. `-` lo lee de la entrada estándar, lo que lo mantiene fuera del historial del shell y de la lista de procesos. Cada llamada lee un solo valor, así que `config field unset` quita primero el antiguo, y `--current null` indica después que no hay ninguno. Un valor que no es secreto, como un puerto, puede quedarse en la línea de comandos.
- `config edit` abre un editor con los secretos ocultos para personas. `--dump` imprime una copia de solo lectura que es segura para scripts y agentes.
- `config audit` lista cada cambio, rechazo y revelación.

El archivo contiene claves SSH, claves de disco y tokens, por lo que se escribe con permisos `0600`. Nunca lo compartas ni lo subas a un repositorio. Los campos sensibles están [ocultos por defecto](/es/docs/ai-agents-safety) y solo aparecen en texto plano con `--reveal` en una terminal interactiva.

## Configuraciones sincronizadas

Una configuración sincronizada envía solo contenido cifrado, y el servidor rechaza una escritura que intente cambiar un valor sensible sin demostrar el anterior, o que elimine un campo protegido. Consulta [Seguridad del almacenamiento de configuración](/es/docs/config-storage-security) y el [Modelo de seguridad](/es/docs/security-model).

## Relacionado

- [Arquitectura](/es/docs/architecture)
- [Almacenamiento de configuración](/es/docs/config-storage)
- [Registro y sincronización](/es/docs/config-storage-sync)
