---
title: VM experimentales
description: Crea un clúster local de VM para desarrollo y pruebas con rdc ops.
category: Concepts
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: es
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# VM experimentales

`rdc ops` crea un pequeño clúster de máquinas virtuales en una estación de trabajo. No necesita ningún proveedor de nube y usa la misma infraestructura que las pruebas de integración de CI. Sus usos típicos son probar la plataforma de forma aislada, depurar la configuración de un repositorio y ejecutar pruebas en local.

## Plataformas compatibles

| Plataforma | Backend | Estado |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Probado en CI |
| macOS Intel | QEMU con HVF | Probado en CI |
| Linux ARM64 | KVM (libvirt) | Compatible, sin probar en CI |
| macOS Apple Silicon | QEMU con HVF | Compatible, sin probar en CI |
| Windows | Hyper-V | Planificado |

Las VM de KVM usan red en puente y obtienen IP directas en `192.168.111.x`. En macOS, QEMU usa red en modo de usuario, y SSH pasa por puertos de localhost reenviados.

## Configuración

1. Instala los requisitos previos, o sigue los pasos manuales de abajo:

   ```bash
   rdc ops setup
   ```

   De forma manual, en Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, y después `sudo systemctl enable --now libvirtd`. En macOS: `brew install qemu cdrtools`.

2. Verifícalos. El comando informa de si cada requisito previo se cumple o no:

   ```bash
   rdc ops check
   ```

## Crear y usar un clúster

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Un `rdc ops up` completo crea el puente (ID 1) y dos workers (ID 11 y 12). `--basic` crea solo el puente y el primer worker.

## Opciones de `rdc ops up`

| Opción | Efecto |
|---|---|
| `--basic` | Puente y un worker |
| `--lite` | Omite el aprovisionamiento de VM, solo configura las claves SSH |
| `--force` | Vuelve a crear las VM existentes |
| `--parallel` | Aprovisiona las VM en paralelo |
| `--skip-orchestration` | Solo las VM, sin los servicios de Rediacc |
| `--backend <kvm\|qemu>` | Sustituye el backend detectado |
| `--os <name>` | Imagen del sistema operativo, `ubuntu-24.04` por defecto |
| `--debug` | Salida detallada |

## Tamaño de las VM

El puente tiene 1 CPU, 1024 MB de RAM y un disco de 8 GB. Los workers tienen por defecto 2 CPU, 4096 MB y 16 GB. Estas variables cambian el tamaño de los workers:

| Variable | Valor por defecto | Significado |
|---|---|---|
| `VM_CPU` | 2 | Núcleos de CPU por worker |
| `VM_RAM` | 4096 | RAM en MB por worker |
| `VM_DSK` | 16 | Disco en GB por worker |
| `VM_NET_BASE` | `192.168.111` | Prefijo de red (solo KVM) |
| `RENET_DATA_DIR` | Una carpeta oculta en el directorio personal | Ubicación de los discos y la configuración de las VM |

## Solución de problemas

Añade `--debug` a cualquier comando para obtener una salida detallada.

- **KVM no disponible:** comprueba que existe `/dev/kvm`, activa la virtualización en el firmware y carga `kvm_intel` o `kvm_amd` con `modprobe`.
- **libvirtd no se está ejecutando:** `sudo systemctl enable --now libvirtd`.
- **Falta QEMU en macOS:** `brew install qemu cdrtools`.
- **Las VM no arrancan:** comprueba el espacio libre en el disco que contiene los discos de las VM (por defecto, el disco del directorio personal), ejecuta `rdc ops check`, y después `rdc ops down` y `rdc ops up --force`.

## Relacionado

- [Requisitos](/es/docs/requirements)
- [La CLI y el agente de servidor](/es/docs/cli-and-server-agent)
- [Clústeres de Kubernetes](/es/docs/kubernetes-clusters)
