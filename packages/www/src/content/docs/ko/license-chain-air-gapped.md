---
title: "에어갭 갱신과 감사"
description: "외부 접속 없이 위임 인증서를 갱신하고, 공유된 인증서를 탐지하고, 온프레미스 서버의 이메일을 구성합니다."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: ko
sourceHash: "e0bfa479a963d287"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 에어갭 갱신과 감사

외부 HTTPS 접근이 없는 온프레미스 설치는 손으로 옮기는 서명된 파일을 통해 위임 인증서를 갱신합니다.

## 오프라인으로 인증서 갱신

1. 온프레미스 관리자 페이지에서 **Download renewal request**를 선택합니다. 파일에는 로컬 체인 위치가 들어 있으며 설치본이 서명합니다.
2. 파일을 USB나 암호화된 이메일로 포털에 접근할 수 있는 머신에 옮깁니다.
3. 포털의 **/account/delegation-certs**에서 **Upload renewal request**를 선택하고 파일을 고릅니다.
4. 새 인증서를 내려받아 온프레미스 서버로 다시 옮깁니다.
5. 온프레미스 관리자 페이지에서 업로드합니다.

상위 서버는 7일보다 오래된 요청, 활성 인증서와 다른 키로 서명된 요청, 갱신할 활성 인증서가 없는 요청을 거부합니다. 체인 불일치로 거부된 요청은 탐지된 포크입니다(아래 참고). 거부된 요청은 현재 인증서를 그대로 둡니다.

파일이 이동하는 동안에도 설치본은 계속 라이선스를 발급합니다. 새 인증서가 업로드되면, 로컬 원장의 알려진 지점과 이어지는 경우 설치본이 이를 받아들입니다. 로컬 체인보다 앞서 있거나 체인과 어긋나는 인증서는 `chain-ahead` 또는 `chain-fork`로 거부됩니다. 쓰기를 멈출 필요는 없습니다.

## 포크 탐지

인증서 하나로 실행되는 서버 두 대는 서로 다른 두 체인을 만듭니다. 갱신된 인증서에는 이를 요청한 서버의 체인 위치가 적혀 있고, 자신의 체인이 그 위치와 맞지 않는 서버는 `chain-ahead` 또는 `chain-fork`로 거부합니다. 상위 서버는 보고된 위치가 구독에 대해 자신이 직접 발급한 라이선스와 모순될 때 `CHAIN_FORK_DETECTED`로 갱신을 거부합니다. 온프레미스 서버가 발급한 라이선스는 볼 수 없으므로 공유된 인증서를 모두 알아채지는 못합니다.

## 요청 시 감사

갱신 사이에 자동 감사는 없습니다. 체인이 의심스러우면 Rediacc 지원팀이 보내 주신 체인 위치를 자신의 기록과 비교할 수 있습니다. 답은 유효하다는 것이거나 둘이 달라지는 첫 시퀀스입니다.

## 이메일 전송

온프레미스 서버는 계정 이메일(매직 링크, 암호 재설정, 보안 알림)을 두 가지 전송 방식 중 하나로 보내며, 시작할 때 `EMAIL_TRANSPORT`로 고릅니다.

| 전송 방식 | 설정 |
|---|---|
| `ses`(기본) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Exchange, Postfix, SendGrid, Mailgun 등 어떤 SMTP 서버든 동작합니다. 템플릿은 전송 방식과 관계없이 동일합니다.

## 관련 문서

- [위임 인증서](/ko/docs/license-chain-delegation)
- [라이선스 체인과 위임](/ko/docs/license-chain)
- [온프레미스 설치](/ko/docs/on-premise)
