---
title: 요구 사항
description: Rediacc를 실행하기 위해 지원되는 워크스테이션과 서버 플랫폼.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: ko
sourceHash: "b8b4753d2bab81c4"
sourceCommit: "c069840acb0ffb53e2cd02b1e09f1d7bfd502425"
---

# 요구 사항

두 종류의 머신이 쓰입니다. `rdc` CLI를 실행하는 워크스테이션과, 리포지토리를 호스팅하는 하나 이상의 서버입니다. 워크스테이션이 SSH로 서버를 구동하므로 양쪽의 요구 사항이 다릅니다.

## 워크스테이션

| 플랫폼 | 최소 요구 사항 |
|----------|---------|
| macOS | 12(Monterey), Intel 또는 Apple Silicon |
| Linux x86_64 | glibc 2.31 이상(Ubuntu 20.04, Debian 11, Fedora 34 이상) |
| Windows | 10, PowerShell 설치 프로그램 사용 |

워크스테이션에는 SSH 키 쌍과 각 서버의 SSH 포트(기본값 22)에 대한 네트워크 접근도 필요합니다. Alpine 3.19+와 Arch Linux에도 CLI를 설치할 수 있지만 서버로는 쓸 수 없습니다. [설치](/en/docs/installation)를 참고하세요.

## 서버

서버는 `renet`을 root로 실행합니다. 암호화된 디스크 이미지와 리포지토리마다 격리된 Docker 데몬 하나를 관리합니다. 두 바이너리 중 어느 것을 쓸지는 [rdc와 renet 비교](/en/docs/rdc-vs-renet)를 참고하세요.

### 지원되는 운영 체제

매 풀 리퀘스트마다 다섯 가지 배포판을 테스트하며, 지원되는 것은 이들뿐입니다. 모두 `x86_64`에서 실행됩니다.

| OS | 버전 | 커널 | 강제적 접근 통제 |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (권장) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor 사용 가능 |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, UEK 사용 | UEK | SELinux enforcing |

Docker와 cryptsetup이 있는 다른 systemd 배포판도 동작할 수 있지만 알림 없이 업그레이드에서 깨질 수 있습니다.

Rediacc의 암호화된 스토리지에는 `btrfs` 커널 모듈이 필요합니다. 기본 RHEL 10 커널은 이것 없이 배포되므로 Rocky Linux 10, AlmaLinux 10, RHEL 10은 서버가 될 수 없습니다. Oracle Linux 10은 Unbreakable Enterprise Kernel(UEK)이 btrfs를 포함하므로 서버가 될 수 있습니다.

### Oracle Linux 10: Landlock 켜기

Landlock은 UEK에 내장되어 있지만 기본 부팅 목록에는 빠져 있으며, 리포지토리 셸과 전송에 필요합니다. 추가한 뒤 재부팅하세요.

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### 보안 정책

설정은 사용자 정의 SELinux 정책이나 AppArmor 프로파일을 설치하지 않습니다. 리포지토리 컨테이너는 지원되는 모든 OS에서 호스트의 기본 컨테이너 정책 아래 실행됩니다. 유일한 예외는 체크포인트와 복원용 레이블이 붙은 컨테이너이며, AppArmor 제한 없이 실행됩니다. 컨테이너에 더 엄격한 제한이 필요한 호스트는 배포 전에 직접 구성해야 합니다. 설정 중 거부는 [Rediacc의 규칙](/en/docs/rules-of-rediacc)과 [문제 해결](/en/docs/troubleshooting)을 참고하세요.

### 계정과 리소스

- `sudo` 권한이 있는 사용자. 암호 없는 것이 바람직합니다
- `~/.ssh/authorized_keys`에 있는 워크스테이션의 공개 키
- 여유 디스크 20GB 이상. 더 큰 워크로드에는 더 많이
- Docker 이미지를 받기 위한 인터넷 접근, 또는 프라이빗 레지스트리

### 설정이 설치하는 것

`rdc machine setup`은 Docker, containerd, cryptsetup, `renet` 바이너리를 설치합니다. 어느 것도 직접 설치할 필요가 없습니다. `--offline`을 쓰면 Docker와 도구가 이미 있어야 합니다.

**머신이 둘 이상일 때.** 시작하려면 서버 한 대로 충분합니다. 그 이상으로 키우려면 최대 네 단계를 거치며, 각 단계는 선택 사항입니다.

1. **서버 한 대.** `rdc machine setup`은 서버 자체 디스크 위의 파일 기반 btrfs 파일 시스템인 로컬 데이터스토어를 만듭니다. [데이터스토어](/en/docs/setup-datastore)를 참고하세요.
2. **서버 여러 대.** `rdc repo push <repo> --to <machine>`은 리포지토리를 다른 서버로 복사하고, `rdc repo migrate <repo> --to <machine>`은 실행 중인 상태로 그 서버에 옮깁니다. [머신 간 복사](/en/docs/backup-restore-machine-copy)와 [리포지토리 마이그레이션](/en/docs/repositories-migrate)을 참고하세요.
3. **공유 스토리지.** 외부 Ceph 클러스터의 데이터스토어는 데이터를 여러 디스크와 머신에 분산합니다. 한 번에 한 머신이 이를 보유하며, `rdc datastore attach <datastore> --to <machine>`으로 다른 머신에 옮길 수 있어서 고장 난 머신의 스토리지를 넘겨받을 수 있습니다(`--force`는 깔끔하게 놓지 않은 보유자를 격리합니다). [공유 스토리지에 Ceph 사용](/en/docs/setup-datastore#use-ceph-for-shared-storage)을 참고하세요.
4. **클러스터.** `rdc cluster create`는 Kubernetes(k3s) 클러스터를 만듭니다. 볼륨이 Ceph에 있으면 `rdc cluster fork`와 `rdc cluster migrate`로 실행 중인 클러스터 전체를 같은 Ceph 스토리지의 다른 머신으로 복사하거나 옮길 수 있습니다. [Kubernetes](/en/docs/kubernetes)와 [Kubernetes 클러스터](/en/docs/kubernetes-clusters)를 참고하세요.

클러스터의 각 머신은 플로팅 라이선스 하나를 사용합니다. [머신 슬롯과 클러스터](/en/docs/subscription-licensing-slots#clusters)를 참고하세요.

## 로컬 가상 머신

`rdc ops`로 배포를 로컬에서 테스트하려면 Linux의 KVM 또는 macOS의 QEMU가 필요합니다. [실험적 VM](/en/docs/experimental-vms)을 참고하세요.

## 관련 문서

- [설치](/en/docs/installation)
- [머신 설정](/en/docs/setup)
- [빠른 시작](/en/docs/quick-start)
- 요금제별 머신 한도는 [한도 및 할당량](/en/docs/limits)과 [구독 및 라이선스](/en/docs/subscription-licensing)
