---
title: 지원 시스템과 체크포인트 한도
description: 지원되는 운영 체제, 커널 요구 사항, 체크포인트와 복원의 제약.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: ko
sourceHash: "1124f8ffe8c1acd4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 지원 시스템과 체크포인트 한도

원격 머신은 아래 CI에서 검증된 시스템 중 하나와 **6.1 이상**의 커널을 실행해야 합니다. 설정 단계에서 더 오래된 커널은 분명한 오류와 함께 거부됩니다. 이 목록은 [요구 사항](/en/docs/requirements)과 같습니다.

## 지원 운영 체제

| OS | 최소 버전 | 기본 커널 |
|---|---|---|
| Ubuntu | 24.04 LTS (권장) | 6.8 |
| Debian | 13 (Trixie), 12도 동작 | 6.12 (Debian 12는 6.1) |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

커널 6.1은 대용량 데이터스토어에 중요한 스토리지 개선을 담고 있으며, 리포지토리를 서로 분리하는 네트워크 격리에 필요합니다. Rocky Linux 10과 RHEL 10은 기본 커널에 Rediacc가 필요로 하는 스토리지 모듈이 없어서 지원하지 않습니다. Oracle Linux 10은 Unbreakable Enterprise Kernel에 이 모듈이 포함되어 있으므로 동작합니다.

다섯 시스템 모두 cgroups v2를 비롯해 Rediacc가 필요로 하는 커널 기능을 제공합니다. Landlock은 필수입니다. 샌드박스 검사에서 사용 가능으로 보고되지 않으면 Rediacc는 리포지토리 키 셸과 전송을 거부합니다. 네 시스템은 Landlock이 기본으로 켜져 있습니다. Oracle Linux 10은 부팅 `lsm=` 목록에 추가해야 합니다. [요구 사항](/en/docs/requirements)을 참고하세요.

## 체크포인트와 복원 한도

CRIU를 이용한 라이브 마이그레이션에는 다음과 같은 제약이 있습니다.

- **옵트인.** `rediacc.checkpoint=true` 레이블이 붙은 컨테이너만 체크포인트됩니다. 데이터베이스와 상태 비저장 서비스는 복원 시 새로 시작합니다.
- **커널.** 두 머신 모두 Linux 6.1 이상.
- **호스트 네트워킹.** 사용자 정의 네트워크 구성의 컨테이너는 체크포인트할 수 없습니다.
- **메모리.** 체크포인트의 크기는 프로세스의 상주 메모리만큼입니다. 4GB를 캐시하는 프로세스는 4GB 체크포인트를 만듭니다.
- **TCP 연결.** 활성 연결은 보존되지 않습니다. 복원된 프로세스는 닫힌 소켓을 보게 되며 다시 연결해야 합니다.
- **같은 머신의 라이브 포크.** `rdc repo fork <name> --tag <tag> --checkpoint` 다음에 `rdc repo up`을 실행하면 부모가 실행 중인 동안에도 동작합니다. 복원된 프로세스는 부모의 주소에서 포크 자신의 주소로 리다이렉트되며, 복원된 TCP 연결을 처음 재사용하면 여전히 실패합니다.

## 관련 문서

- [요구 사항](/en/docs/requirements)
- [한도 및 할당량](/en/docs/limits)
