---
title: "Modelo de seguridad: consola, máquinas y navegador"
description: "Cómo protegen los secretos el servicio de comandos, los pases de máquina y el navegador, y qué no puede impedir ningún diseño."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: es
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modelo de seguridad: consola, máquinas y navegador

Esta página cubre lo que protege un comando ejecutado desde la consola web, cómo acceden las personas a las máquinas y qué protege el navegador. El modelo más amplio está en [Modelo de seguridad](/es/docs/security-model).

## El servicio de comandos

El servicio de comandos ejecuta comandos para la [consola web](/es/docs/web-console) ([Proxy y ejecutor](/es/docs/proxy-and-executor)).

- El navegador verifica la clave firmada del servicio, fijada en la aplicación web y en la CLI, antes de sellar nada para él.
- Lo que sella el navegador está vinculado a la sesión, la organización y el destino.
- Las sesiones terminan tras 30 minutos de inactividad y 8 horas como máximo.
- Cada comando y su salida viajan sellados entre el navegador y el servicio de comandos, así que el servidor de cuentas que está entre ambos solo transporta texto cifrado.
- [La sección siguiente](#what-the-hosted-command-service-opens-and-for-how-long) dice qué abre el servicio de comandos alojado.
- Una máquina sin identidad de host registrada se rechaza hasta que un administrador la registra una vez: analizar y después confirmar.

## Qué abre el servicio de comandos alojado, y durante cuánto tiempo

Una configuración se guarda cifrada, en partes separadas. El navegador o `rdc` entrega al servicio de comandos alojado las claves de las partes que una labor abre, selladas para ese servicio. El servicio abre esas partes en su memoria de trabajo. Mientras están abiertas, son legibles dentro del servicio. El servicio de comandos alojado nunca recibe la clave de la organización.

| Labor | Qué abre el servicio | Hasta cuándo |
|---|---|---|
| Comando sobre una máquina o un repositorio | Esa máquina o ese repositorio y aquello de lo que depende, con las credenciales y los secretos de los repositorios incluidos en ello. Siempre también las partes base: la entrada de la cuenta, los valores predeterminados, la clave SSH de la configuración, los ajustes de infraestructura y la parte de estado (ids de red, y puede contener datos de certificados) y la lista de copias que rdc ha dejado en máquinas | El comando ha terminado, y también cualquier trabajo cuyo progreso sigue |
| Comando que no nombra ninguna máquina ni ningún repositorio, como `repo list` sobre todas las máquinas | Todas las máquinas, todos los repositorios con sus secretos, datastores, clústeres, estrategias de copia de seguridad, tokens de proveedores de nube y las partes base. No el token DNS de Cloudflare ni las claves de los proveedores de IA | Igual que arriba |
| Comando sobre la propia configuración, como `config show` o `config set` | Toda la configuración, incluidas las claves de todos los proveedores de IA. Unos pocos de estos comandos abren menos. `backup store key set` y `backup store key remove` abren solo la clave del almacén que indican | Igual que arriba |
| Chat de IA | Toda la configuración con la que funciona el chat: claves SSH, credenciales y secretos de todos los repositorios, tokens de proveedores de nube y el token DNS de Cloudflare. El registro de los repositorios eliminados se queda en el navegador. También se quedan en él las claves que pueden eliminar en los almacenes de copias de seguridad propios del cliente. De las claves de los proveedores de IA, solo la que está en uso, y ninguna con un modelo que proporciona Rediacc | La respuesta ha terminado, y han terminado todos los trabajos y tareas en segundo plano que haya iniciado |
| Prueba, lista de modelos y entrada de voz de un proveedor de IA | Solo ese proveedor: su clave, su dirección y sus ajustes | La respuesta ha terminado |
| Ejecución programada, ventana desatendida o clave de máquina | Las máquinas y los repositorios aprobados y las partes base. Ningún token de proveedores de nube ni claves de proveedores de IA | La ejecución ha terminado. Una tarea en curso puede continuar después de una ventana si la persona que abrió la ventana así lo elige, pero nunca después de que la aprobación haya caducado |
| IA conectada por MCP remoto | Las máquinas y los repositorios de la concesión con sus secretos (todos, si la concesión no fija ningún límite) y las partes base. Ningún token de proveedores de nube ni claves de proveedores de IA | La concesión ha terminado, una versión más reciente la ha sustituido o el servicio se ha puesto en reposo. Las partes permanecen abiertas entre llamadas |
| Servicio de comandos autoalojado, o `rdc` sin `--proxy` | El servicio de comandos alojado no se usa y no abre nada. Rediacc no recibe ninguna clave ni secreto legible de la configuración | No se aplica |

- Algunos comandos abren más que la máquina, el datastore o el clúster que nombran, porque lo comparan con el resto de la configuración:
  - Todos los repositorios con sus secretos: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Los repositorios eliminados que aún se conservan: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, y `repo undelete`, que recupera uno de ellos
  - Todas las máquinas: `cluster create`, `cluster scale`, `cluster destroy`
  - Todos los datastores: `datastore delete`, `config reconcile`, `cluster destroy`
  - El token DNS de Cloudflare: `cluster create`, `cluster destroy`, `machine infra push`
- El servicio recibe además claves que abren la política de la configuración y de la organización, y una que comprueba qué paso se aprobó. Ninguna de ellas abre otra parte de la configuración.
- El servicio no tiene ninguna clave que permita guardar una configuración. Devuelve cada cambio, y el navegador o `rdc` lo comprueba y lo guarda. Un cambio hecho por MCP remoto espera, sellado, hasta que una persona lo apruebe en el navegador.
- Un repositorio creado mediante el servicio de comandos alojado recibe allí su clave; el servicio la devuelve sellada y no guarda ninguna copia.
- Un chat de IA que espera una aprobación no conserva nada, salvo que un trabajo que haya iniciado siga en ejecución. Una tarea en segundo plano que espera conserva la configuración hasta que termina.
- El chat de un equipo no abre la configuración compartida de la organización, excepto el único proveedor de IA que el chat usa de ella.
- Pasado el momento indicado en la tabla, nada vuelve a usar las partes abiertas. La memoria no se sobrescribe en ese momento.
- Algunos comandos escriben una clave SSH en un archivo temporal mientras se conectan, y después eliminan el archivo.
- Ningún contenedor sirve a dos organizaciones.
- La aprobación de una ejecución programada permanece sellada en el servidor de cuentas hasta que caduca.
- Con `--proxy`, `rdc` trabaja a través del servicio de comandos al que se le dirige, alojado o autoalojado.

Esta sección trata de la configuración. La [Política de privacidad](/es/privacy-policy) dice qué chats, resultados de comandos e informes de actividad trata Rediacc.

## Acceso a las máquinas

Las personas acceden a las máquinas con pases de máquina de corta duración: certificados SSH válidos durante unas 8 horas, emitidos bajo una autoridad que tienen los administradores. Un miembro eliminado pierde el acceso a las máquinas cuando caduca el pase, o al instante mediante el corte de emergencia.

## En el navegador

- La clave de la organización permanece dentro de un worker en segundo plano y no se puede exportar.
- Las páginas muestran los secretos enmascarados y revelan un valor cada vez, durante 2 minutos.
- Una política de seguridad de contenido estricta permite scripts solo del propio origen de la aplicación web.

## Lo que ningún diseño puede impedir

- Las herramientas de desarrollo del propio navegador desbloqueado de una persona.
- Un script que se ejecute en la página mientras está desbloqueada.
- Una aplicación web maliciosa servida por un servidor no fiable.
- Las extensiones del navegador con acceso a la página.

## Relacionado

- [Modelo de seguridad](/es/docs/security-model)
- [Consola web](/es/docs/web-console)
- [Proxy y ejecutor](/es/docs/proxy-and-executor)
