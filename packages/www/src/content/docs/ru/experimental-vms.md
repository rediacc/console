---
title: "Экспериментальные ВМ"
description: "Создание локального кластера ВМ для разработки и тестирования командой rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: ru
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Экспериментальные ВМ

`rdc ops` создаёт на рабочей станции небольшой кластер виртуальных машин. Ему не нужен облачный провайдер, и он использует ту же инфраструктуру, что и интеграционные тесты в CI. Типичные применения: опробовать платформу в изоляции, отладить конфигурацию репозитория и запускать тесты локально.

## Поддерживаемые платформы

| Платформа | Бэкенд | Статус |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Тестируется в CI |
| macOS Intel | QEMU с HVF | Тестируется в CI |
| Linux ARM64 | KVM (libvirt) | Поддерживается, в CI не тестируется |
| macOS Apple Silicon | QEMU с HVF | Поддерживается, в CI не тестируется |
| Windows | Hyper-V | Запланировано |

ВМ KVM используют мостовую сеть и получают прямые IP-адреса в `192.168.111.x`. В macOS QEMU использует сеть в пользовательском режиме, а SSH проходит через проброшенные порты localhost.

## Настройка

1. Установите предварительные требования или выполните ручные шаги ниже:

   ```bash
   rdc ops setup
   ```

   Вручную в Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, затем `sudo systemctl enable --now libvirtd`. В macOS: `brew install qemu cdrtools`.

2. Проверьте их. Команда сообщает об успехе или сбое для каждого требования:

   ```bash
   rdc ops check
   ```

## Создание и использование кластера

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Полный `rdc ops up` создаёт мост (ID 1) и два рабочих узла (ID 11 и 12). `--basic` создаёт только мост и первый рабочий узел.

## Параметры `rdc ops up`

| Параметр | Действие |
|---|---|
| `--basic` | Мост и один рабочий узел |
| `--lite` | Пропустить создание ВМ, настроить только ключи SSH |
| `--force` | Пересоздать существующие ВМ |
| `--parallel` | Создавать ВМ параллельно |
| `--skip-orchestration` | Только ВМ, без сервисов Rediacc |
| `--backend <kvm\|qemu>` | Переопределить определённый бэкенд |
| `--os <name>` | Образ ОС, по умолчанию `ubuntu-24.04` |
| `--debug` | Подробный вывод |

## Размер ВМ

У моста 1 CPU, 1024 МБ ОЗУ и диск 8 ГБ. У рабочих узлов по умолчанию 2 CPU, 4096 МБ и 16 ГБ. Эти переменные переопределяют размер рабочего узла:

| Переменная | По умолчанию | Значение |
|---|---|---|
| `VM_CPU` | 2 | Ядер CPU на рабочий узел |
| `VM_RAM` | 4096 | ОЗУ в МБ на рабочий узел |
| `VM_DSK` | 16 | Диск в ГБ на рабочий узел |
| `VM_NET_BASE` | `192.168.111` | Префикс сети (только KVM) |
| `RENET_DATA_DIR` | Скрытая папка в домашнем каталоге | Расположение дисков ВМ и конфигурации |

## Устранение неполадок

Добавьте `--debug` к любой команде для подробного вывода.

- **KVM недоступен:** проверьте, что `/dev/kvm` существует, включите виртуализацию в прошивке и загрузите `kvm_intel` или `kvm_amd` через `modprobe`.
- **libvirtd не работает:** `sudo systemctl enable --now libvirtd`.
- **В macOS нет QEMU:** `brew install qemu cdrtools`.
- **ВМ не запускаются:** проверьте свободное место на диске, где лежат диски ВМ (по умолчанию это диск с домашним каталогом), выполните `rdc ops check`, затем `rdc ops down` и `rdc ops up --force`.

## Связанные материалы

- [Требования](/ru/docs/requirements)
- [CLI и серверный агент](/ru/docs/cli-and-server-agent)
- [Кластеры Kubernetes](/ru/docs/kubernetes-clusters)
