---
title: Requisitos
description: Plataformas de estación de trabajo y de servidor compatibles para ejecutar Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: es
sourceHash: "b8b4753d2bab81c4"
sourceCommit: "c069840acb0ffb53e2cd02b1e09f1d7bfd502425"
---

# Requisitos

Intervienen dos máquinas: una estación de trabajo que ejecuta la CLI `rdc` y uno o más servidores que alojan repositorios. La estación de trabajo maneja los servidores por SSH, así que los requisitos de cada lado difieren.

## Estación de trabajo

| Plataforma | Mínimo |
|----------|---------|
| macOS | 12 (Monterey), Intel o Apple Silicon |
| Linux x86_64 | glibc 2.31 o posterior (Ubuntu 20.04, Debian 11, Fedora 34 o más recientes) |
| Windows | 10, mediante el instalador de PowerShell |

La estación de trabajo necesita también un par de claves SSH y acceso de red al puerto SSH de cada servidor (22 por defecto). Alpine 3.19+ y Arch Linux también pueden instalar la CLI, pero no como servidores. Consulta [Instalación](/es/docs/installation).

## Servidor

El servidor ejecuta `renet` como root. Gestiona las imágenes de disco cifradas y un daemon de Docker aislado por repositorio. Para elegir entre los dos binarios, consulta [rdc frente a renet](/es/docs/rdc-vs-renet).

### Sistemas operativos compatibles

Cinco distribuciones se prueban en cada pull request y son las únicas compatibles. Todas se ejecutan en `x86_64`.

| SO | Versión | Kernel | Control de acceso obligatorio |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (recomendada) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor disponible |
| Fedora | 43 | 6.12 | SELinux en modo enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, con UEK | UEK | SELinux en modo enforcing |

Otras distribuciones con systemd, Docker y cryptsetup pueden funcionar, pero pueden dejar de hacerlo al actualizar sin previo aviso.

El almacenamiento cifrado de Rediacc necesita el módulo de kernel `btrfs`. El kernel de serie de RHEL 10 se distribuye sin él, así que Rocky Linux 10, AlmaLinux 10 y RHEL 10 no pueden ser servidores. Oracle Linux 10 sí puede, porque su Unbreakable Enterprise Kernel (UEK) incluye btrfs.

### Oracle Linux 10: activar Landlock

Landlock está integrado en UEK pero falta en la lista de arranque predeterminada, y los shells y las transferencias de los repositorios lo necesitan. Añádelo y reinicia:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Políticas de seguridad

La configuración no instala ninguna política de SELinux ni perfil de AppArmor personalizados. Los contenedores de los repositorios se ejecutan bajo la política de contenedores predeterminada del host en todos los sistemas operativos compatibles. La única excepción es un contenedor etiquetado para punto de control y restauración, que se ejecuta sin confinamiento de AppArmor. Los hosts que necesiten un confinamiento de contenedores más estricto deben configurarlo antes de desplegar. Consulta [Reglas de Rediacc](/es/docs/rules-of-rediacc) y [Solución de problemas](/es/docs/troubleshooting) para las denegaciones durante la configuración.

### Cuenta y recursos

- Un usuario con permisos de `sudo`, preferiblemente sin contraseña
- La clave pública de la estación de trabajo en `~/.ssh/authorized_keys`
- Al menos 20 GB de disco libre, más para cargas mayores
- Acceso a internet para descargar imágenes de Docker, o un registro privado

### Lo que instala la configuración

`rdc machine setup` instala Docker, containerd, cryptsetup y el binario `renet`. Ninguno necesita instalación manual. Con `--offline`, Docker y sus herramientas deben estar ya presentes.

**Más de una máquina.** Un servidor basta para empezar. Crecer más allá requiere hasta cuatro pasos, todos opcionales:

1. **Un servidor.** `rdc machine setup` crea un datastore local, un sistema de archivos btrfs respaldado por un archivo en el propio disco del servidor. Consulta [Datastores](/es/docs/setup-datastore).
2. **Varios servidores.** `rdc repo push <repo> --to <machine>` copia un repositorio a otro servidor, y `rdc repo migrate <repo> --to <machine>` lo traslada allí mientras sigue en ejecución. Consulta [Copias de máquina a máquina](/es/docs/backup-restore-machine-copy) y [Migrar un repositorio](/es/docs/repositories-migrate).
3. **Almacenamiento compartido.** Un datastore en un clúster Ceph externo reparte sus datos entre muchos discos y máquinas. Una máquina lo tiene en cada momento, y `rdc datastore attach <datastore> --to <machine>` lo pasa a otra, de modo que el almacenamiento de una máquina averiada puede asumirse (`--force` aísla a un titular que no lo soltó limpiamente). Consulta [Usar Ceph para almacenamiento compartido](/es/docs/setup-datastore#usar-ceph-para-almacenamiento-compartido).
4. **Clústeres.** `rdc cluster create` crea un clúster Kubernetes (k3s). Con sus volúmenes en Ceph, `rdc cluster fork` y `rdc cluster migrate` copian o trasladan un clúster en ejecución completo a otras máquinas sobre el mismo almacenamiento Ceph. Consulta [Kubernetes](/es/docs/kubernetes) y [Clústeres de Kubernetes](/es/docs/kubernetes-clusters).

Cada máquina de un clúster usa una licencia flotante. Consulta [Plazas de máquina y clústeres](/es/docs/subscription-licensing-slots#clústeres).

## Máquinas virtuales locales

Probar despliegues en local con `rdc ops` necesita KVM en Linux o QEMU en macOS. Consulta [VM experimentales](/es/docs/experimental-vms).

## Relacionado

- [Instalación](/es/docs/installation)
- [Configuración de la máquina](/es/docs/setup)
- [Inicio rápido](/es/docs/quick-start)
- [Límites y cuotas](/es/docs/limits) y [Suscripción y licencias](/es/docs/subscription-licensing) para los límites de máquinas de cada plan
