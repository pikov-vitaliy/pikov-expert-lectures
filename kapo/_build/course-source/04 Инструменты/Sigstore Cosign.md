---
title: "Sigstore Cosign"
type: tool
tool: "Sigstore Cosign"
category: signing
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# Sigstore Cosign

## Подпись и ожидаемая идентичность

Cosign позволяет проверять подписи образов и отдельных файлов. В модели Sigstore с краткоживущим сертификатом Fulcio связывает временный ключ с идентичностью OpenID Connect. Журнал Rekor фиксирует сведения о подписании.

## Установка

На 26 декабря 2026 года последний выпуск – 3.1.7 от 17 декабря, лицензия Apache-2.0.

```bash
brew install cosign                                              # macOS и Linux
go install github.com/sigstore/cosign/v3/cmd/cosign@latest       # при установленном Go
cosign version
```

Подписание с краткоживущим сертификатом обращается к публичным службам Sigstore. Проверку без сети испытайте на своей версии.

## Учебная проверка

Вход – выпуск самого Cosign для Linux: к файлу приложен комплект с подписью. Идентичность подписанта и издателя OIDC задайте до проверки, их называет [документация Sigstore](https://docs.sigstore.dev/cosign/system_config/installation/).

```bash
mkdir -p ~/cosign-lab && cd ~/cosign-lab
B=https://github.com/sigstore/cosign/releases/download/v3.1.7
curl -fLO "$B/cosign-linux-amd64"
curl -fLO "$B/cosign-linux-amd64.sigstore.json"
cosign verify-blob cosign-linux-amd64 --bundle cosign-linux-amd64.sigstore.json \
  --certificate-identity keyless@projectsigstore.iam.gserviceaccount.com \
  --certificate-oidc-issuer https://accounts.google.com; echo "код $?"
```

Повторите проверку с другой ожидаемой идентичностью, `--certificate-identity other@example.com`. Затем верните правильную, допишите в копию файла один байт и проверьте копию. Порядок с объяснениями и подпись своего файла – в [[03 Практикум/П14. Подпись SBOM через Sigstore|П14]].

## Что должно получиться

С верной идентичностью и издателем `cosign` отвечает `Verified OK`, код 0. С чужой идентичностью – `no matching CertificateIdentity found`, код 1: подпись настоящая, но подписант не тот. Для изменённого файла – `invalid signature`, код 1. Если успешны все три проверки, ограничения заданы неверно или проверяется не тот файл.

## Границы вывода

Проверенная подпись относится к определённому объекту. Для прикреплённого SBOM проверьте ещё и связь с дайджестом поставки. До применения публичной инфраструктуры уточните, какие метаданные станут доступны в журнале. Автономный режим должен иметь собственный проверенный набор доверенных материалов.

## Связанные темы

- [[01 Курс/М08 Защита цепочки поставки и OSA/00 Карта модуля|М08. Защита цепочки поставки и OSA]]
- [[П14. Подпись SBOM через Sigstore]]
- [[П16. GitLab CI security gate]]
- [[04 Инструменты/in-toto]]
- [[04 Инструменты/Witness]]
- [[04 Инструменты/SLSA]]
- [[04 Инструменты/CycloneDX]]

## Источники

- <https://docs.sigstore.dev/cosign/verifying/verify/>
- <https://docs.sigstore.dev/cosign/signing/overview/>
- <https://docs.sigstore.dev/cosign/system_config/installation/>
