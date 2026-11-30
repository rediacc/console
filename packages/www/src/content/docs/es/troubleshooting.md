---
title: "Solución de problemas"
description: "Soluciones para problemas comunes de SSH, configuración, repositorio, servicios y Docker."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: es
sourceHash: "9ddbeb186ad1245e"
sourceCommit: "f234573499da7213e9e04b6629ec748a7a593753"
---

# Solución de problemas

Problemas comunes y cómo resolverlos. En caso de duda, comience con `rdc doctor` para ejecutar una verificación de diagnóstico completa.

## Falla la conexión SSH

- Verifique que puede conectarse manualmente: `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`
- Ejecute `rdc machine scan-keys server-1` para actualizar las claves del host
- Compruebe que el puerto SSH coincida: `--port 22`
- Pruebe con un comando simple: `rdc term connect server-1 -c "hostname"`

## Discrepancia de clave del host

Si un servidor fue reinstalado o sus claves SSH cambiaron, verá "host key verification failed":

```bash
rdc machine scan-keys server-1
```

Este comando obtiene claves de host nuevas y actualiza su configuración.

## Falla la configuración de la máquina

- Asegúrese de que el usuario SSH tenga acceso sudo sin contraseña, o configure `NOPASSWD` para los comandos requeridos
- Verifique el espacio en disco disponible en el servidor
- Ejecute con `--debug` para una salida detallada: `rdc machine setup server-1 --debug`

## Problemas de configuración específicos de la distribución

Los cinco sistemas operativos de servidor oficialmente admitidos (Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0, Oracle Linux 10) vienen con diferentes políticas de seguridad y gestores de paquetes. La mayoría de las configuraciones funcionan sin problemas; los casos a continuación cubren los que no.

### Denegaciones de SELinux (Fedora 43, Oracle Linux 10)

Ambos ejecutan SELinux en modo enforcing. rdc setup no instala una política SELinux personalizada; el docker daemon por repositorio se ejecuta bajo el contexto estándar `container_t`. Si el setup falla con denegaciones AVC, revise el registro de auditoría e identifique el dominio:

```bash
sudo ausearch -m AVC -ts recent | head -40
# O:
sudo tail -f /var/log/audit/audit.log | grep AVC
```

Si una denegación apunta al binario de renet o a una ruta de archivo específica, la solución casi siempre es reetiquetarlo (`restorecon -v /path`) en lugar de deshabilitar SELinux. Como solución temporal mientras investiga, `sudo setenforce 0` pone el sistema en modo permisivo. Vuelva a habilitarlo con `sudo setenforce 1` una vez que confirme que el reetiquetado es permanente.

### Denegaciones de AppArmor (Ubuntu 24.04, openSUSE Leap 16.0)

Ambos ejecutan AppArmor por defecto; el docker daemon por repositorio usa el perfil de contenedor predeterminado. Si un contenedor dentro de un repositorio está siendo bloqueado:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

CRIU es el caso conocido que activa AppArmor. Renet establece automáticamente `security_opt: apparmor=unconfined` en los contenedores etiquetados con `rediacc.checkpoint=true`. No debería necesitar configurar perfiles de AppArmor manualmente para ninguna otra cosa. Consulte las notas de CRIU en [Reglas de Rediacc](/en/docs/rules-of-rediacc).

### Firmas de error del gestor de paquetes

| SO | Gestor de paquetes | Error típico | Resolución |
|---|---|---|---|
| Ubuntu / Debian | apt-get | `File has unexpected size (N != M). Mirror sync in progress?` | Caché de Cloudflare en el borde detrás del origen. Reintente `apt-get update` tras ~15 s; la verificación de integridad pasa en el siguiente sondeo. |
| Fedora / Oracle | dnf | `Problem: nothing provides rediacc-cli` | Los metadatos del repositorio RPM en caché en disco están desactualizados. Ejecute `sudo dnf clean all && sudo dnf makecache`. |
| openSUSE | zypper | `Repository 'rediacc' needs to be refreshed.` | Ejecute `sudo zypper refresh rediacc` una vez; las instalaciones posteriores deberían funcionar. |

### Módulo btrfs ausente (RHEL 10 / Rocky Linux 10 / AlmaLinux 10)

Si `rdc machine setup` o `renet system check-btrfs` falla con:

```
Module btrfs not found
```

...el servidor está ejecutando el kernel estándar de RHEL 10, que no incluye el módulo btrfs integrado. Esto no es un error de Rediacc; RHEL 10 eliminó btrfs intencionalmente. La solución es usar **Oracle Linux 10 en su lugar**. Oracle 10 usa por defecto el Unbreakable Enterprise Kernel (UEK), que conserva btrfs. Consulte [Requisitos → ¿Por qué UEK?](/en/docs/requirements) para la historia completa.

## Falla la creación de repositorio

- Verifique que la configuración se haya completado: el directorio del almacén de datos debe existir
- Compruebe el espacio en disco del servidor
- Asegúrese de que el binario de renet esté instalado (ejecute la configuración nuevamente si es necesario)

## Los servicios no se inician

- Verifique la sintaxis del Rediaccfile: debe ser Bash válido
- Asegúrese de que su Rediaccfile use `renet compose --` (no `docker compose`)
- Verifique que las imágenes Docker sean accesibles (considere `renet compose -- pull` en `up()`)
- Revise los registros del contenedor usando el socket Docker del repositorio:

```bash
rdc repo logs my-app -c <container-name>
```

O vea todos los contenedores:

```bash
rdc machine status server-1 --containers
```

## Errores de permiso denegado

- Las operaciones de repositorio requieren root en el servidor (renet se ejecuta mediante `sudo`)
- Verifique que su usuario SSH esté en el grupo `sudo`
- Compruebe que el directorio del almacén de datos tenga los permisos correctos

## Problemas con el socket de Docker

Cada repositorio tiene su propio Docker daemon. Al ejecutar comandos Docker manualmente, debe especificar el socket correcto:

```bash
# Usando rdc term (configurado automáticamente):
rdc term connect my-app -c "docker ps"

# O manualmente con el socket:
docker -H unix:///var/run/rediacc/net-2816/docker-2816.sock ps
```

Reemplace `2816` con el ID de red de su repositorio (se encuentra en `rediacc.json` o `rdc repo status`).

## `docker run` no tiene red, `apt update` falla, `curl` se queda colgado

Dentro de la shell de un repositorio, ejecutar un contenedor sin `--network host` le da un contenedor aislado con solo una interfaz de loopback, sin DNS y sin conectividad saliente. Comandos como `apt update`, `pip install`, `curl https://...` o cualquier descarga de red fallarán inmediatamente con errores de DNS.

Esto es intencional. El modelo de red de Rediacc es **red de host para cada servicio**, impuesto por `renet compose`. Un bridge de Docker predeterminado con NAT evitaría el aislamiento de loopback a nivel de kernel que impide que un repo alcance los servicios de otro repo, por lo que el daemon de Docker por repositorio (`FlavorRediacc`) está configurado con `"bridge": "none"` e `"iptables": false`. No hay un bridge enrutable al que un simple contenedor `docker run` pueda conectarse. (Los daemons Hub por usuario (`FlavorHub`) utilizados por entornos de desarrollo son la excepción: habilitan bridge e iptables para que los contenedores del usuario tengan conectividad de red saliente.)

**Para obtener acceso de red en un contenedor ad-hoc, use la red de host:**

```bash
# Dentro de un shell de repositorio (rdc term connect <repo>)
docker run --rm --network host -it ubuntu bash
# Ahora apt update, curl, pip install todos funcionan.
```

**Para servicios de producción, use un Rediaccfile con `renet compose`** en lugar de un `docker run` directo. `renet compose` inyecta `network_mode: host`, las etiquetas de IP de servicio y las etiquetas de enrutamiento de Traefik automáticamente. Consulte [Servicios](/en/docs/services) para más detalles.

## VS Code Permission Denied en archivos del sandbox

Al conectarse con `rdc vscode connect <repo>` después de una sesión previa de VS Code, las versiones antiguas de renet producían errores como `scp: .../.vscode-server/vscode-cli-*.tar.gz: Permission denied`. La causa: propiedad mixta de archivos dentro del directorio del sandbox, donde tanto su usuario SSH como el usuario interno `rediacc` habían escrito archivos.

Las versiones modernas de renet solucionan esto de la siguiente forma:

- Creando el workspace del sandbox por repositorio (`/mnt/rediacc/.interim/sandbox/<repo>/`) con grupo `rediacc` y el bit set-group-ID (modo `2775`), de modo que todo archivo escrito debajo hereda el grupo correcto.
- Aplicando la umask `002` dentro del runtime del sandbox para que los archivos nuevos se creen con permisos de escritura para el grupo (`0664`/`0775`).
- Normalizando al arrancar un subárbol `.vscode-server/` existente, de modo que los archivos obsoletos anteriores al arreglo se reparan automáticamente.

Si aún ve errores de permisos, reinicie una vez el daemon de Docker del repo con `sudo systemctl restart rediacc-docker-<network-id>` desde una shell en la máquina para que se ejecute la pasada de normalización, y después reintente `rdc vscode connect`.

## El daemon no arranca tras una actualización de renet

Antes de cada arranque, `renet daemon start-foreground` reescribe `daemon.json` y `containerd.toml` en el directorio de configuración del repositorio a partir de las plantillas actuales, por lo que un repositorio cuya configuración fue generada por una versión antigua de renet recoge automáticamente el nuevo formato. No es necesario ejecutar ningún comando de migración, y tampoco hay que regenerar manualmente la unidad systemd. Basta con reiniciar el servicio:

```bash
sudo systemctl restart rediacc-docker-<network-id>
```

Si la unidad sigue fallando, revise el journal para obtener un error específico:

```bash
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

## Contenedores creados en el Docker daemon incorrecto

Si sus contenedores aparecen en el Docker daemon del sistema host en lugar del daemon aislado del repositorio, la causa más común es usar `sudo docker` dentro de un Rediaccfile.

`sudo` restablece las variables de entorno, por lo que `DOCKER_HOST` se pierde y Docker usa por defecto el socket del sistema (`/var/run/docker.sock`). Rediacc bloquea esto automáticamente, pero si lo encuentra:

- **Use `docker` directamente**, las funciones del Rediaccfile ya se ejecutan con privilegios suficientes
- Si debe usar sudo, use `sudo -E docker` para preservar las variables de entorno
- Revise su Rediaccfile en busca de comandos `sudo docker` y elimine el `sudo`

## La terminal no funciona

Si `rdc term` no logra abrir una ventana de terminal:

- Use el modo en línea con `-c` para ejecutar comandos directamente:
  ```bash
  rdc term connect server-1 -c "ls -la"
  ```
- Fuerce una terminal externa con `--external` si el modo en línea tiene problemas
- En Linux, asegúrese de tener instalado `gnome-terminal`, `xterm` u otro emulador de terminal

## Ejecutar diagnósticos

```bash
rdc doctor
```

Este comando verifica su entorno, la instalación de renet, la config y el estado de autenticación. Cada verificación reporta OK, Warning o Error con una breve explicación.

## Contactar con soporte

Cuando las soluciones anteriores no resuelven un problema, la página Soporte, en **/account/support**, envía un mensaje al equipo de Rediacc. Conviene ejecutar antes `rdc doctor` e incluir su salida.

Acciones principales:

- **Elegir un asunto** entre Consulta general, Soporte técnico, Alianzas, Recuperación ante desastres u Otro.
- **Describir el problema** en el mensaje, con el comando, el texto del error y la máquina implicada.
- **Enviar mensaje** envía la solicitud con la cuenta que tiene la sesión iniciada, con una comprobación de captcha donde el portal la active. Se esperan respuestas en un plazo de 48 horas.
