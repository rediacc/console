---
title: 요구 사항
description: Rediacc를 실행하기 위해 지원되는 워크스테이션과 서버 플랫폼.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: ko
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 요구 사항

두 종류의 머신이 쓰입니다. `rdc` CLI를 실행하는 워크스테이션과, 리포지터리를 호스팅하는 하나 이상의 서버입니다. 워크스테이션이 SSH로 서버를 구동하므로 양쪽의 요구 사항이 다릅니다.

## 워크스테이션

| 플랫폼 | 최소 요구 사항 |
|----------|---------|
| macOS | 12(Monterey), Intel 또는 Apple Silicon |
| Linux x86_64 | glibc 2.31 이상(Ubuntu 20.04, Debian 11, Fedora 34 이상) |
| Windows | 10, PowerShell 설치 프로그램 사용 |

워크스테이션에는 SSH 키 쌍과 각 서버의 SSH 포트(기본값 22)에 대한 네트워크 접근도 필요합니다. Alpine 3.19+와 Arch Linux에도 CLI를 설치할 수 있지만 서버로는 쓸 수 없습니다. [설치](/ko/docs/installation)를 참고하세요.

## 서버

서버는 Rediacc 에이전트를 root로 실행합니다. 에이전트는 각 리포지터리를 암호화된 상태로 유지하고, 리포지터리마다 격리된 Docker 데몬을 따로 제공합니다. 어떤 도구가 어디에서 실행되는지는 [CLI와 서버 에이전트](/ko/docs/cli-and-server-agent)를 참고하세요.

### 지원되는 운영 체제

매 풀 리퀘스트마다 다섯 가지 배포판을 테스트하며, 지원되는 것은 이들뿐입니다. 모두 `x86_64`에서 실행됩니다.

| OS | 버전 | 커널 | 강제적 접근 통제 |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (권장) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor 사용 가능 |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, UEK 사용 | UEK | SELinux enforcing |

Docker가 있는 다른 systemd 배포판도 동작할 수 있지만 알림 없이 업그레이드에서 깨질 수 있습니다.

Rediacc의 암호화된 스토리지에는 기본 RHEL 10 커널에 포함되지 않은 커널 스토리지 모듈이 필요하므로, Rocky Linux 10, AlmaLinux 10, RHEL 10은 서버가 될 수 없습니다. Oracle Linux 10은 Unbreakable Enterprise Kernel(UEK)에 이 모듈이 포함되어 있으므로 서버가 될 수 있습니다.

### Oracle Linux 10: Landlock 켜기

Landlock은 UEK에 내장되어 있지만 기본 부팅 목록에는 빠져 있으며, 리포지터리 셸과 전송에 필요합니다. 추가한 뒤 재부팅하세요.

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### 보안 정책

설정은 사용자 정의 SELinux 정책이나 AppArmor 프로파일을 설치하지 않습니다. 리포지터리 컨테이너는 지원되는 모든 OS에서 호스트의 기본 컨테이너 정책 아래 실행됩니다. 서비스는 compose 파일에 `security_opt: [apparmor=unconfined]`를 지정한 경우에만 AppArmor 프로파일에서 벗어납니다. 컨테이너에 더 엄격한 제한이 필요한 호스트는 배포 전에 직접 구성해야 합니다. 설정 중 거부는 [Rediacc의 규칙](/ko/docs/rules-of-rediacc)과 [문제 해결](/ko/docs/troubleshooting)을 참고하세요.

### 계정과 리소스

- `sudo` 권한이 있는 사용자. 암호 없는 것이 바람직합니다
- `~/.ssh/authorized_keys`에 있는 워크스테이션의 공개 키
- 여유 디스크 20GB 이상. 더 큰 워크로드에는 더 많이
- Docker 이미지를 받기 위한 인터넷 접근, 또는 프라이빗 레지스트리

### 설정이 설치하는 것

`rdc machine setup`은 Docker, containerd, 디스크 암호화 도구, Rediacc 에이전트를 설치합니다. 어느 것도 직접 설치할 필요가 없습니다. `--offline`을 쓰면 Docker와 도구가 이미 있어야 합니다.

**머신이 둘 이상일 때.** 시작하려면 서버 한 대로 충분합니다. 그 이상으로 키우려면 최대 네 단계를 거치며, 각 단계는 선택 사항입니다.

1. **서버 한 대.** `rdc machine setup`은 서버 자체 디스크에 로컬 데이터스토어를 만듭니다. [데이터스토어](/ko/docs/setup-datastore)를 참고하세요.
2. **서버 여러 대.** `rdc repo push <repo> --to <machine>`은 리포지터리를 다른 서버로 복사하고, `rdc repo migrate <repo> --to <machine>`은 잠깐의 중단만으로 그 서버에 옮깁니다. [머신 간 복사](/ko/docs/backup-restore-machine-copy)와 [리포지터리 마이그레이션](/ko/docs/repositories-migrate)을 참고하세요.
3. **공유 스토리지.** 외부 Ceph 클러스터의 데이터스토어는 데이터를 여러 디스크와 머신에 분산합니다. 한 번에 한 머신이 이를 보유하며, `rdc datastore attach <datastore> --to <machine>`으로 다른 머신에 옮길 수 있어서 고장 난 머신의 스토리지를 넘겨받을 수 있습니다(`--force`는 깔끔하게 놓지 않은 보유자를 격리합니다). [공유 스토리지에 Ceph 사용](/ko/docs/setup-datastore#use-ceph-for-shared-storage)을 참고하세요.
4. **클러스터.** `rdc cluster create`는 Kubernetes(k3s) 클러스터를 만듭니다. 볼륨이 Ceph에 있으면 `rdc cluster fork`와 `rdc cluster migrate`로 실행 중인 클러스터 전체를 같은 Ceph 스토리지의 다른 머신으로 복사하거나 옮길 수 있습니다. [Kubernetes](/ko/docs/kubernetes)와 [Kubernetes 클러스터](/ko/docs/kubernetes-clusters)를 참고하세요.

클러스터 노드는 각각 머신 한 대로 계산합니다. [머신과 클러스터](/ko/docs/subscription-licensing-slots#clusters)를 참고하세요.

## 로컬 가상 머신

`rdc ops`로 배포를 로컬에서 테스트하려면 Linux의 KVM 또는 macOS의 QEMU가 필요합니다. [실험적 VM](/ko/docs/experimental-vms)을 참고하세요.

## 관련 문서

- [설치](/ko/docs/installation)
- [머신 설정](/ko/docs/setup)
- [빠른 시작](/ko/docs/quick-start)
- 요금제별 머신 한도는 [한도 및 할당량](/ko/docs/limits)과 [구독 및 라이선스](/ko/docs/subscription-licensing)
