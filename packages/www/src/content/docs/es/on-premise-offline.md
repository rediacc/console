---
title: On-premise sin conexión y CLI
description: "Instala el servidor en una máquina aislada de la red, e instala y actualiza la CLI desde el servidor on-premise."
category: Guides
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: es
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# On-premise sin conexión y CLI

Las máquinas aisladas de la red se instalan desde un paquete firmado creado en otro sitio. Una vez que el servidor funciona, la CLI se puede instalar desde él y configurar para actualizarse desde él. Para la instalación estándar, consulta [Instalación on-premise](/es/docs/on-premise).

## Instalar en una máquina aislada de la red

1. En una máquina con acceso a internet, crea el paquete:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   El comando imprime la huella del firmante. Llévala al lado aislado por un camino distinto del paquete.

2. Lleva el paquete a la estación de trabajo que llega a la máquina e inicia la instalación:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   La instalación verifica el paquete, no llama a nada en origen y se detiene en el paso de licencias. Escribe un archivo de solicitud de certificado. Sin conexión solo funciona `--tls byo`.

3. En una máquina con conexión y con la sesión iniciada, genera el certificado:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Vuelve a ejecutar la instalación del paso 2 con `--cert cert.json`.

Actualiza del mismo modo, con `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Instalar la CLI desde el servidor

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

El script descarga la CLI desde el servidor, lee del servidor el canal de actualización y escribe una configuración predeterminada que apunta a él. Entonces `rdc update` consulta el servidor. No hace falta ninguna variable de canal.

Sin acceso a internet, define también la ubicación de las versiones para que las actualizaciones procedan del servidor y no de la CDN pública:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Usar varios servidores

Las configuraciones con nombre mantienen separados los entornos. Cada una guarda su propia URL del servidor de cuentas y su propio token de API, así que cambiar de configuración cambia todo el contexto.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variables

| Variable | La usa | Finalidad |
|---|---|---|
| `REDIACC_SERVER_URL` | Script de instalación | URL del servidor de cuentas |
| `REDIACC_RELEASES_URL` | Script de instalación, actualizador | Endpoint de versiones. Por defecto: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Script de instalación | Sustituye el canal de actualización detectado en el servidor |
| `REDIACC_ACCOUNT_SERVER` | CLI | Sustituye el servidor de cuentas en todos los comandos |
| `REDIACC_UPDATE_CHANNEL` | CLI | Sustituye el canal de `rdc update` |

La CLI obtiene del propio servidor su clave pública de cifrado, la versión mínima compatible de la CLI y el canal de actualización, así que solo hace falta la URL del servidor.

## Relacionado

- [Instalación on-premise](/es/docs/on-premise)
- [Licencias on-premise](/es/docs/on-premise-licensing)
- [Canales de versiones](/es/docs/release-channels)
