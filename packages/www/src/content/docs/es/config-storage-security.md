---
title: Seguridad del almacenamiento de configuración
description: "¿Puede Rediacc leer contraseñas y claves guardadas? Qué protege el almacenamiento de configuración, qué no puede proteger y cómo resolver errores habituales."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: es
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Seguridad de Config Storage

Rediacc no puede leer contraseñas, claves ni otros valores de una configuración almacenada, porque su servidor no tiene ninguna clave que la abra. Un comando o un chat que se ejecuta en el servicio de comandos alojado es distinto: ese servicio abre las partes que necesita en su memoria de trabajo durante un tiempo limitado ([qué abre, y durante cuánto tiempo](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

El almacenamiento de configuración está diseñado para que un compromiso de los datos almacenados en el servidor no exponga ninguna configuración. Un servidor que sirve una aplicación web modificada es un caso distinto. Esta página explica qué está protegido, qué no puede impedir ningún diseño y cómo resolver los errores habituales.

## Qué está protegido

Las configuraciones almacenadas siguen siendo confidenciales frente a un compromiso del servidor: este no tiene ninguna clave de la organización, ningún secreto de desbloqueo ni ninguna clave privada. Cada configuración está vinculada a su almacén, su equipo y su versión, de modo que el servidor no puede intercambiar ni alterar una sin que se detecte.

De forma predeterminada, los equipos se separan mediante **un control de acceso en el servidor, no un aislamiento criptográfico**: una clave de la organización cifra las configuraciones de todos los equipos, y el servidor controla qué equipos puede leer un miembro. Con el [aislamiento por equipo](/es/docs/config-storage#team-isolation), cada equipo tiene su propia clave; pasar una organización a él no está disponible en esta versión.

## Lo que ningún diseño puede impedir

Las herramientas de desarrollo del propio navegador desbloqueado de una persona, un script que se ejecute en la página mientras está desbloqueada, una aplicación web maliciosa servida por un servidor no fiable y las extensiones del navegador con acceso a la página.

## Qué puede y qué no puede hacer el servidor

| El servidor puede | El servidor no puede |
|---|---|
| Ver ids de configuración, equipos, números de versión, marcas de tiempo, tamaños de blob, recuentos y tipos de campos, y direcciones IP de clientes | Ver nombres de máquinas, repositorios o almacenamientos (están ocultos) ni ningún valor de configuración |
| Ver el número de partes selladas de una configuración (cada máquina, repositorio y proveedor de IA es una parte propia, y también los ajustes y las claves), y así ver que se ha añadido o quitado una parte | Ver el nombre de una parte |
| Rechazar, retrasar o eliminar configuraciones y su historial | Servir el contenido de una configuración como si fuera de otra, ni modificarlo, sin que el dispositivo lo detecte |
| Servir una versión antigua a un dispositivo que nunca vio una más reciente | Servir a la CLI una versión anterior a una que ya vio |
| Ocultarte una versión o guardar una copia de una que borraste | Hacer pasar una versión por otra |

## En el navegador

- La clave de la organización permanece dentro de un worker en segundo plano del navegador y no se puede exportar. Un desbloqueo sirve a todas las pestañas abiertas.
- Los secretos aparecen enmascarados, y se revela un valor cada vez durante 2 minutos.
- La configuración se bloquea a petición, al cerrar sesión o tras el tiempo de inactividad que elija el miembro (de 5 minutos a 4 horas, 30 minutos por defecto), con el tope que fije la organización. Un bloqueo también termina las sesiones de comandos y Permitir con riesgo.

## Otras salvaguardas

- **Borrar exige conocimiento.** Eliminar un valor confirmado requiere demostrar que se conocía el valor, de modo que un agente con acceso parcial no puede eliminar campos en silencio.
- **Tokens rotatorios.** Los tokens de configuración rotan en cada petición, quedan vinculados a la dirección IP del primer uso y caducan tras 7 días sin uso.
- **Sellado en reposo.** la caché local y los archivos de token guardan los secretos solo como texto cifrado bajo una clave del llavero del sistema operativo, de modo que un archivo de configuración o una copia de seguridad copiados no los exponen mientras el sellado esté activo (`rdc config seal off` y `REDIACC_SECRET_STORE=file` lo desactivan; consulta [Sincronización del almacenamiento de configuración](/es/docs/config-storage-sync)).
- **Revocación.** Quitar a un miembro elimina sus claves y tokens al instante. Lo que ya descargó permanece en su dispositivo, y el siguiente cambio de clave impide que su clave antigua abra versiones posteriores.

## Solución de problemas

| Error | Causa | Solución |
|---|---|---|
| PRF not supported | La passkey no puede generar un secreto PRF | Úsala como clave de aprobación y desbloquea con un proveedor PRF o un teléfono mediante QR |
| X25519 not supported | Navegador demasiado antiguo | Actualiza a Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+ |
| Already configured | Ya existe un almacén para la organización | Gestiónalo en `/account/config-storage` |
| Token expired | Sin actividad durante 7 días, o un cambio de red | Ejecuta `rdc auth login` o `rdc vault enable` |
| Config came back at an older version | El servidor devolvió una copia más antigua que la que el dispositivo ya había visto | Reintenta, e infórmalo si persiste |
| Cannot remove last member | Bloquearía el almacén de forma permanente | Añade antes a otro miembro |
| Approval refused | El comando cambió tras la aprobación, o la aprobación ya se usó | Vuelve a ejecutar el comando y apruébalo |

## Relacionado

- [Almacenamiento de configuración](/es/docs/config-storage)
- [Modelo de seguridad](/es/docs/security-model)
- [Proxy y ejecutor](/es/docs/proxy-and-executor)
