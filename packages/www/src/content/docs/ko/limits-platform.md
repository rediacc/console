---
title: 지원 시스템과 체크포인트 한도
description: "지원되는 운영 체제와 커널 요구 사항."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: ko
sourceHash: "3d91bf5fb2f17272"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# 지원 시스템과 체크포인트 한도

원격 머신은 아래 CI에서 검증된 시스템 중 하나와 **6.1 이상**의 커널을 실행해야 합니다. 설정 단계에서 더 오래된 커널은 분명한 오류와 함께 거부됩니다. 이 목록은 [요구 사항](/en/docs/requirements)과 같습니다.

## 지원 운영 체제

| OS | 최소 버전 | 기본 커널 |
|---|---|---|
| Ubuntu | 24.04 LTS (권장) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

커널 6.1은 대용량 데이터스토어에 중요한 스토리지 개선을 담고 있으며, 리포지터리를 서로 분리하는 네트워크 격리에 필요합니다. Rocky Linux 10과 RHEL 10은 기본 커널에 Rediacc가 필요로 하는 스토리지 모듈이 없어서 지원하지 않습니다. Oracle Linux 10은 Unbreakable Enterprise Kernel에 이 모듈이 포함되어 있으므로 동작합니다.

다섯 시스템 모두 cgroups v2를 비롯해 Rediacc가 필요로 하는 커널 기능을 제공합니다. Landlock은 필수입니다. 샌드박스 검사에서 사용 가능으로 보고되지 않으면 Rediacc는 리포지터리 키 셸과 전송을 거부합니다. 네 시스템은 Landlock이 기본으로 켜져 있습니다. Oracle Linux 10은 부팅 `lsm=` 목록에 추가해야 합니다. [요구 사항](/en/docs/requirements)을 참고하세요.

## 체크포인트와 복원 한도

`--checkpoint`는 이 버전에서 허용되지 않습니다. 앱은 디스크에서 시작됩니다. 지금까지 이 옵션에 필요했던 것은 [라이브 마이그레이션 규칙](/ko/docs/rules-of-rediacc-criu)에 설명되어 있습니다.

## 관련 문서

- [요구 사항](/en/docs/requirements)
- [한도 및 할당량](/en/docs/limits)
