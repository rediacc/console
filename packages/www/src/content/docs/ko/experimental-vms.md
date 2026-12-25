---
title: "실험적 VM"
description: "rdc ops로 개발과 테스트용 로컬 VM 클러스터를 만듭니다."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: ko
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# 실험적 VM

`rdc ops`는 워크스테이션에 작은 가상 머신 클러스터를 만듭니다. 클라우드 공급자가 필요 없으며 CI의 통합 테스트와 같은 인프라를 사용합니다. 격리된 환경에서 플랫폼을 시험하거나, 리포지터리 구성을 디버깅하거나, 테스트를 로컬에서 실행하는 데 주로 씁니다.

## 플랫폼 지원

| 플랫폼 | 백엔드 | 상태 |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | CI에서 테스트됨 |
| macOS Intel | HVF를 쓰는 QEMU | CI에서 테스트됨 |
| Linux ARM64 | KVM (libvirt) | 지원, CI 테스트 없음 |
| macOS Apple Silicon | HVF를 쓰는 QEMU | 지원, CI 테스트 없음 |
| Windows | Hyper-V | 계획됨 |

KVM VM은 브리지 네트워킹을 사용하며 `192.168.111.x`의 직접 IP를 받습니다. macOS에서는 QEMU가 사용자 모드 네트워킹을 쓰며 SSH는 포워딩된 localhost 포트를 거칩니다.

## 설정

1. 사전 요구 사항을 설치하거나 아래 수동 단계를 따릅니다.

   ```bash
   rdc ops setup
   ```

   Linux에서 수동으로 하려면 `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`를 실행한 뒤 `sudo systemctl enable --now libvirtd`를 실행합니다. macOS에서는 `brew install qemu cdrtools`입니다.

2. 확인합니다. 명령은 요구 사항마다 통과 또는 실패를 보고합니다.

   ```bash
   rdc ops check
   ```

## 클러스터 생성과 사용

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

전체 `rdc ops up`은 브리지(ID 1)와 워커 둘(ID 11과 12)을 만듭니다. `--basic`은 브리지와 첫 번째 워커만 만듭니다.

## `rdc ops up` 옵션

| 옵션 | 효과 |
|---|---|
| `--basic` | 브리지와 워커 하나 |
| `--lite` | VM 프로비저닝을 건너뛰고 SSH 키만 설정 |
| `--force` | 기존 VM을 다시 생성 |
| `--parallel` | VM을 병렬로 프로비저닝 |
| `--skip-orchestration` | Rediacc 서비스 없이 VM만 |
| `--backend <kvm\|qemu>` | 감지된 백엔드를 재정의 |
| `--os <name>` | OS 이미지, 기본값 `ubuntu-24.04` |
| `--debug` | 자세한 출력 |

## VM 크기

브리지는 CPU 1개, RAM 1024MB, 디스크 8GB입니다. 워커의 기본값은 CPU 2개, 4096MB, 16GB입니다. 다음 변수로 워커 크기를 재정의할 수 있습니다.

| 변수 | 기본값 | 의미 |
|---|---|---|
| `VM_CPU` | 2 | 워커당 CPU 코어 |
| `VM_RAM` | 4096 | 워커당 RAM(MB) |
| `VM_DSK` | 16 | 워커당 디스크(GB) |
| `VM_NET_BASE` | `192.168.111` | 네트워크 접두사(KVM만) |
| `RENET_DATA_DIR` | 홈 디렉터리 안의 숨김 폴더 | VM 디스크와 구성 위치 |

## 문제 해결

자세한 출력을 보려면 아무 명령에나 `--debug`를 추가하세요.

- **KVM을 쓸 수 없음:** `/dev/kvm`이 있는지 확인하고, 펌웨어에서 가상화를 켜고, `modprobe`로 `kvm_intel` 또는 `kvm_amd`를 로드합니다.
- **libvirtd가 실행되지 않음:** `sudo systemctl enable --now libvirtd`.
- **macOS에 QEMU가 없음:** `brew install qemu cdrtools`.
- **VM이 시작되지 않음:** VM 디스크가 있는 디스크(기본값은 홈 디렉터리가 있는 디스크)의 여유 공간을 확인하고, `rdc ops check`를 실행한 뒤 `rdc ops down`과 `rdc ops up --force`를 실행합니다.

## 관련 문서

- [요구 사항](/en/docs/requirements)
- [CLI와 서버 에이전트](/en/docs/cli-and-server-agent)
- [Kubernetes 클러스터](/en/docs/kubernetes-clusters)
