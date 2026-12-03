---
title: "문제 해결: 배포판"
description: "지원되는 서버 운영 체제에서 SELinux와 AppArmor 거부, 패키지 관리자 오류, 누락된 btrfs 모듈을 해결합니다."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: ko
sourceHash: "26191e73191bd3e8"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# 문제 해결: 배포판

지원되는 서버 운영 체제는 Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0, Oracle Linux 10입니다([요구 사항](/en/docs/requirements)). 보안 정책과 패키지 관리자가 서로 다릅니다. 대부분의 설정은 그대로 동작하며, 아래는 예외 사례입니다.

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

알려진 사례는 체크포인트와 복원입니다. `rediacc.checkpoint=true` 레이블이 붙은 컨테이너는 자동으로 제한 없이 실행됩니다. 그 외의 프로파일 설정은 필요 없습니다. [Rediacc의 규칙](/en/docs/rules-of-rediacc)을 참고하세요.

## 패키지 관리자 오류

| OS | 오류 | 해결 |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | 캐시가 잠시 뒤처진 상태입니다. 약 15초 후 `apt-get update`를 다시 실행하세요 |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | 리포지토리 메타데이터가 오래되었습니다. `sudo dnf clean all && sudo dnf makecache`를 실행하세요 |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | `sudo zypper refresh rediacc`를 한 번 실행하세요 |

## btrfs 모듈을 찾을 수 없음

RHEL 10, Rocky Linux 10, AlmaLinux 10에서는 `rdc machine setup`이 다음 오류로 실패합니다.

```
Module btrfs not found
```

기본 RHEL 10 커널은 btrfs 없이 배포됩니다. 배포판의 결정이며 Rediacc의 결함이 아닙니다. 대신 Oracle Linux 10을 사용하세요. 기본 Unbreakable Enterprise Kernel이 btrfs를 유지합니다. [요구 사항](/en/docs/requirements)을 참고하세요.

## 관련 문서

- [문제 해결](/en/docs/troubleshooting)
- [요구 사항](/en/docs/requirements)
