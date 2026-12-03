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
sourceHash: "a7904568d5665bf8"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 에어갭 갱신과 감사

외부 HTTPS 접근이 없는 온프레미스 설치는 손으로 옮기는 서명된 파일을 통해 위임 인증서를 갱신합니다. 같은 체인 검사 덕분에 Rediacc는 인증서가 공유되었는지 알아챌 수 있습니다.

## 오프라인으로 인증서 갱신

1. 온프레미스 관리자 페이지에서 **Download renewal request**를 선택합니다. 파일에는 로컬 체인 위치가 들어 있으며 설치본이 서명합니다.
2. 파일을 USB나 암호화된 이메일로 포털에 접근할 수 있는 머신에 옮깁니다.
3. 포털의 **/account/delegation-certs**에서 **Upload renewal request**를 선택하고 파일을 고릅니다.
4. 새 인증서를 내려받아 온프레미스 서버로 다시 옮깁니다.
5. 온프레미스 관리자 페이지에서 업로드합니다.

상위 서버는 7일보다 오래된 요청, 활성 인증서와 다른 키로 서명된 요청, 갱신할 활성 인증서가 없는 요청을 거부합니다. 체인 불일치로 거부된 요청은 탐지된 포크입니다(아래 참고). 거부된 요청은 현재 인증서를 그대로 둡니다.

파일이 이동하는 동안에도 설치본은 계속 라이선스를 발급합니다. 새 인증서가 업로드되면, 로컬 원장의 알려진 지점과 이어지는 경우 설치본이 이를 받아들입니다. 로컬 체인보다 앞서 있거나 체인과 어긋나는 인증서는 `chain-ahead` 또는 `chain-fork`로 거부됩니다. 쓰기를 멈출 필요는 없습니다.

## 포크 탐지

인증서를 공유하거나 하나로 서버 두 대를 실행하면 두 체인이 갈라집니다. 갱신할 때 상위 서버는 보고된 체인 위치를 자신의 기록과 비교합니다. 불일치는 `CHAIN_FORK_DETECTED`와 체인이 갈라진 시퀀스와 함께 거부됩니다. 갱신된 인증서는 정당한 체인에서 이어지므로, 갈라진 복사본의 머신은 새 라이선스를 거부합니다.

## 정기 감사

온프레미스 서버는 갱신하지 않고도 체인 무결성을 확인할 수 있습니다. 상위 서버는 유효하다고 답하거나, 체인이 달라지는 첫 시퀀스를 알려 줍니다. 기본값은 주간 감사이며, 온프레미스 환경에서 상위 감사 주소로 구성합니다.

## 이메일 전송

온프레미스 서버는 계정 이메일(매직 링크, 암호 재설정, 보안 알림)을 두 가지 전송 방식 중 하나로 보내며, 시작할 때 `EMAIL_TRANSPORT`로 고릅니다.

| 전송 방식 | 설정 |
|---|---|
| `ses`(기본) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Exchange, Postfix, SendGrid, Mailgun 등 어떤 SMTP 서버든 동작합니다. 템플릿은 전송 방식과 관계없이 동일합니다.

## 관련 문서

- [위임 인증서](/en/docs/license-chain-delegation)
- [라이선스 체인과 위임](/en/docs/license-chain)
- [온프레미스 설치](/en/docs/on-premise)
