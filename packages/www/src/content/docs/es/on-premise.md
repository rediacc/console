---
title: Instalación on-premise
description: "Instala el servidor de cuentas de Rediacc en una máquina bajo el control del operador con un solo comando, y mantenlo actualizado."
category: Guides
tags:
  - account
  - operations
subcategory: setup
order: 5
language: es
sourceHash: "1dd0a3795414c4d9"
sourceCommit: "079f0b93db1aa6c2dc92e6057931bdde7660b1c4"
---

# Instalación on-premise

Rediacc puede ejecutar el servidor de cuentas, el portal web y la distribución de la CLI en una infraestructura que controla el cliente. `rdc server install` se encarga de todo el trabajo en una máquina accesible por SSH: comprobaciones de la máquina, configuración del agente de Rediacc, DNS, TLS, generación de claves, licencias, arranque y la cuenta del propietario. Hace falta una cuenta registrada (`rdc auth login`). Después, el servidor gestiona sus propias licencias dentro de los límites del plan.

Todos los valores tienen una opción. En una terminal, se pregunta por los valores que faltan. Con `--yes` no se pregunta nada y un valor que falta se rechaza. Cada paso se registra, así que una nueva ejecución omite lo que ya está hecho.

## Instalar

La máquina debe existir ya: un servidor en un centro de datos o un dispositivo de la LAN. Las VM en la nube se crean antes con `rdc machine provision`.

1. Instala en una máquina ya configurada, o registra una nueva por su dirección:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` y `--name` fijan el puerto SSH y el nombre de la máquina registrada.

2. Crea los registros DNS que imprime la instalación. Lista los registros A y AAAA del dominio del servidor y del dominio de su almacén de copias de seguridad (`--store-domain`) y espera hasta que ambos se resuelven. No se escribe ningún registro en una zona. `--no-dns-wait` los imprime y continúa, lo que sirve para un nombre de LAN.

3. Elige un método de TLS con `--tls`:

   | Método | Necesita |
   |---|---|
   | `letsencrypt` | Puerto 443 accesible desde internet. Let's Encrypt recibe la dirección de `--cert-email`, pero no envía avisos de vencimiento. |
   | `cloudflare` | `--cf-token`, para el desafío DNS-01 |
   | `byo` | `--tls-cert` y `--tls-key` para un certificado PEM que cubra ambos dominios. `--tls-ca` nombra la CA que usa la comprobación de salud. |

4. Guarda el paquete de recuperación. En una terminal, la instalación termina imprimiéndolo una sola vez: las claves de firma y las credenciales del almacén de objetos. Nunca se registra y nunca forma parte de `--output json`. Vuelve a escribirlo en cualquier momento:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` escribe el archivo con permisos solo para el propietario. Sin él, el paquete va a la salida estándar. `--bws-project <id>` copia además las claves a un proyecto de Bitwarden Secrets Manager. Sin él, las claves salen de la máquina solo en el paquete de recuperación.

La imagen del servidor es por defecto `ghcr.io/rediacc/server:latest`. `--image` selecciona otra referencia, `--image-file` envía un tar de `docker save` y `--local-image` guarda la `--image` desde el Docker local y la envía. Las dos últimas evitan el acceso al registro desde la máquina.

## Comprobar el estado

```bash
rdc server status accounts.example.com
```

El estado muestra la salud, el nivel, el certificado y la imagen. `--machine` y `--repo` nombran el destino cuando el dispositivo no tiene un registro de instalación para el dominio.

## Passkeys y almacenamiento de configuración

El [almacenamiento de configuración](/es/docs/config-storage) necesita passkeys, y el navegador vincula cada passkey al dominio del portal. El servidor obtiene ambos valores de su dirección pública, así que una instalación con `--domain` no requiere ningún ajuste más. Dos variables del archivo `secrets.env` del servidor permiten cambiarlos:

| Variable | Valor |
|---|---|
| `WEBAUTHN_ORIGIN` | La dirección en la que se abre el portal, por ejemplo `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | El dominio al que se vinculan las passkeys: el host de esa dirección o un dominio superior |

Si un valor indicado no puede funcionar, el servidor no arranca y el registro dice cuál hay que corregir. Con una dirección IP o por HTTP sin cifrar, los navegadores no ofrecen passkeys. En ese caso el servidor funciona sin almacenamiento de configuración y anota el motivo en el registro.

Si el dominio cambia más adelante, las passkeys existentes dejan de servir. Los miembros vuelven a abrir el almacenamiento de configuración con su kit de recuperación y añaden una passkey nueva.

## Actualizar

| Componente | Comando |
|---|---|
| CLI | `rdc update` |
| El agente de Rediacc en la máquina | `rdc machine setup <machine>` |
| Imagen y plantilla del servidor | `rdc server upgrade <domain>` |

`rdc server upgrade` hace un fork del repositorio como punto de reversión, coloca la imagen nueva, vuelve a aplicar la plantilla cuando la integrada es más reciente y reinicia. Acepta `--image`, `--image-file` y `--local-image` igual que la instalación.

## Endpoint MCP remoto

El servidor también aloja el [endpoint MCP remoto](/es/docs/ai-agents-mcp-remote) en `/mcp`, de modo que un agente se conecta a `/mcp/g/<grantId>` en el propio dominio del servidor en lugar de a una dirección `mcp.<region>.rediacc.cloud`. Aquí se ejecuta el mismo manejador que en la nube, sobre la base de datos del propio servidor y con los mismos límites de 60 llamadas por minuto y 5 en curso por concesión.

Las llamadas a herramientas se ejecutan en un daemon que controla la organización, iniciado con `rdc serve --mode daemon` y con `REDIACC_TOKEN` definido con un token que tenga los ámbitos `proxy:exec` y `audit:write`, creado por un propietario o administrador (consulta [Proxy y ejecutor](/es/docs/proxy-and-executor)). El servidor lo alcanza mediante el ajuste `EXECUTOR_URL` o mediante una URL de ejecutor guardada en la organización cuando una instalación da servicio a varias. La URL debe ser HTTPS, o HTTP solo hacia una dirección de loopback, y un certificado de CA guardado fija el certificado del daemon. Una organización sin un daemon utilizable recibe `EXECUTOR_NOT_MAPPED` o `EXECUTOR_ENDPOINT_REFUSED`, nunca el daemon de otra organización. La licencia que necesita un comando se emite a nombre de la persona que lo invocó.

Diferencias con la nube:

- No hay Cloudflare en el camino. Los secretos que la nube guarda como secretos de Worker son aquí variables de entorno o configuración del host del servidor, así que el acceso a ese host sustituye el límite de los secretos de Worker.
- Las dos claves de firma de solicitudes son aleatorias en cada proceso. Un inicio de sesión o una confirmación en curso durante un reinicio se vuelve a solicitar.
- Los clientes OAuth que se registran mediante un documento de metadatos necesitan que el servidor lo descargue, por lo que un host sin acceso a internet no puede registrarlos. El token de portador del agente sigue funcionando.

## Relacionado

- [Licencias on-premise](/es/docs/on-premise-licensing): certificados de delegación y renovación
- [On-premise sin conexión y CLI](/es/docs/on-premise-offline): instalaciones aisladas de la red y la CLI desde el servidor
- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Canales de versiones](/es/docs/release-channels)
