---
title: Acceso del ejecutor y pases de máquina
description: Cómo acceden a las máquinas las personas y el servicio de comandos, y cómo restringir las direcciones desde las que pueden conectarse las claves SSH
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: es
sourceHash: "2db6e84fc71217bb"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Acceso al ejecutor y pases de máquina

Las personas y el servicio de comandos acceden a las máquinas con pases de corta duración, y una organización puede restringir las direcciones de red desde las que se puede conectar cada clave SSH. Para el modelo de ejecución, consulta [Proxy y ejecutor](/es/docs/proxy-and-executor).

## Pases de máquina

Un pase de máquina es un certificado SSH válido durante unas 8 horas, firmado por una autoridad que tienen los administradores de la organización. Las máquinas confían en la autoridad, no en claves individuales. Un miembro eliminado pierde el acceso a las máquinas cuando caduca el pase, o al instante mediante el corte de emergencia.

## Registrar la identidad de un host

El servicio de comandos se conecta solo a las máquinas con una clave de host registrada. Una clave de host que cambia se rechaza hasta que un administrador confirma la nueva.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` muestra el análisis sin registrarlo. La consola web ofrece el mismo paso y muestra la huella para que se confirme.

## Restringir las direcciones de origen

La sección `access` de la configuración contiene los rangos IPv4 e IPv6 permitidos para las claves SSH, definidos para toda la configuración, por clave o por máquina. Una máquina acepta entonces una clave solo desde las direcciones desde las que se conecta su ejecutor.

1. Registra una clave con los rangos del ejecutor alojado:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Los dos rangos son rangos de salida observados del ejecutor alojado, no una lista publicada, así que pueden cambiar.

2. Asigna la clave a una máquina:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6` y `--clear-ranges` ajustan los rangos para esa máquina.

3. Previsualiza y después escribe en la máquina las líneas de acceso:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Lee las líneas vigentes con `rdc machine access show <machine>`.

`machine setup` vuelve a aplicar las líneas de acceso, así que una máquina reconstruida recupera sus restricciones.

## Envíos rechazados

| Error | Significado | Acción |
|---|---|---|
| `ACCESS_LOCKOUT` | El envío dejaría fuera la sesión SSH actual, porque su dirección está fuera de los rangos de la clave en uso. No se escribe nada. | Añade la dirección actual a los rangos, o haz el envío desde una dirección permitida |
| `ACCESS_FILE_CHANGED` | El archivo cambió en la máquina mientras tanto. No se aplicó nada. | Reintenta el envío |

## Relacionado

- [Proxy y ejecutor](/es/docs/proxy-and-executor)
- [Modelo de seguridad](/es/docs/security-model)
- [Consola web](/es/docs/web-console)
