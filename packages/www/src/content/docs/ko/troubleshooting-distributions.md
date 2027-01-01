---
title: "문제 해결: 배포판"
description: "지원되는 서버 운영 체제에서 SELinux와 AppArmor 거부, 패키지 관리자 오류, 누락된 커널 모듈을 해결합니다."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: ko
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 문제 해결: 배포판

지원되는 서버 운영 체제는 Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0, Oracle Linux 10입니다([요구 사항](/ko/docs/requirements)). 보안 정책과 패키지 관리자가 서로 다릅니다. 대부분의 설정은 그대로 동작하며, 아래는 예외 사례입니다.

## SELinux 거부

Fedora 43과 Oracle Linux 10은 SELinux를 enforcing 모드로 실행합니다. 설정 과정에서 사용자 정의 정책은 설치하지 않습니다. 접근 거부로 설정이 실패하면 감사 로그에서 찾으세요.

```bash
sudo ausearch -m AVC -ts recent | head -40
```

거부 메시지에 파일 경로가 나오면 SELinux를 끄지 말고 `restorecon -v /path`로 레이블을 다시 지정하세요. SELinux가 원인인지 잠깐 가려내려면 `sudo setenforce 0`을 실행하고, 레이블 재지정이 자리 잡으면 `sudo setenforce 1`을 실행하세요.

## AppArmor 거부

Ubuntu 24.04와 openSUSE Leap 16.0은 AppArmor를 실행합니다. 컨테이너가 차단되면 거부 기록을 찾으세요.

```bash
dmesg | grep -i apparmor
sudo aa-status
```

프로파일이 차단하는 서비스는 compose 파일에 `security_opt: [apparmor=unconfined]`를 지정할 수 있습니다. 그러면 서비스가 이 보호 없이 실행되므로, 다른 방법이 전혀 통하지 않을 때만 사용하세요. [Rediacc의 규칙](/ko/docs/rules-of-rediacc)을 참고하세요.

## 패키지 관리자 오류

| OS | 오류 | 해결 |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | 캐시가 잠시 뒤처진 상태입니다. 약 15초 후 `apt-get update`를 다시 실행하세요 |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | 리포지터리 메타데이터가 오래되었습니다. `sudo dnf clean all && sudo dnf makecache`를 실행하세요 |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | `sudo zypper refresh rediacc`를 한 번 실행하세요 |

## 커널 모듈이 없음

RHEL 10, Rocky Linux 10, AlmaLinux 10에서는 `rdc machine setup`이 `failed to load`와 `module`이 포함된 메시지를 내고 중단됩니다. Rediacc가 스토리지에 필요로 하는 커널 모듈이 없는 것입니다.

기본 RHEL 10 커널은 이 모듈 없이 배포됩니다. 배포판의 결정이며 Rediacc의 결함이 아닙니다. 대신 Oracle Linux 10을 사용하세요. 기본 Unbreakable Enterprise Kernel에 이 모듈이 포함되어 있습니다. [요구 사항](/ko/docs/requirements)을 참고하세요.

## 관련 문서

- [문제 해결](/ko/docs/troubleshooting)
- [요구 사항](/ko/docs/requirements)
