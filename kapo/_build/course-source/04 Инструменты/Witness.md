---
title: "Witness"
type: tool
tool: "Witness"
category: signing
offline: verify
status: ready
updated: 2026-12-26
tags: [инструмент]
---

# Witness

## Свидетельства выполнения конвейера

Witness формирует аттестации на основе in-toto и позволяет проверять их по политике. Проект поддерживает правила OPA Rego. Конкретный набор наблюдений определяется выбранными средствами сбора сведений и средой запуска.

## Установка

На 26 декабря 2026 года последний выпуск – 0.12.0 от 10 июля, лицензия Apache-2.0. Программа состоит из одного файла, он лежит в разделе выпусков. В `INSTALL.md` показано, как проверить его подпись с помощью Cosign до установки. При установленном Go её можно собрать:

```bash
go install github.com/in-toto/witness@v0.12.0
export PATH="$PATH:$(go env GOPATH)/bin"
witness version
```

С собственным ключом подписывать можно локально, работу без сети проверьте на своей версии.

## Учебная проверка

Нужны Git и OpenSSL. Подготовьте репозиторий с одним файлом и пару ключей вне его. Без репозитория Git сборщик сведений `git` завершится ошибкой, и аттестация не появится.

```bash
mkdir -p ~/witness-lab/keys ~/witness-lab/src && cd ~/witness-lab
openssl genpkey -algorithm ed25519 -out keys/key.pem
openssl pkey -in keys/key.pem -pubout -out keys/pub.pem
cd src && git init
echo 'первая строка' > input.txt
git add input.txt
git -c user.name=demo -c user.email=demo@localhost commit -m demo
```

Выполните учебный шаг под наблюдением Witness. Вместо сборки здесь простое копирование:

```bash
witness run --step build --signer-file-key-path ../keys/key.pem \
  -o ../build.att.json -- cp input.txt result.txt
cd ..
```

Опишите политику: какой шаг ожидается, какие сведения обязательны и чьим ключом они подписаны.

```bash
id=$(sha256sum keys/pub.pem | cut -d' ' -f1)
key=$(base64 -w0 keys/pub.pem)
cat > policy.json <<JSON
{
  "expires": "2027-12-31T00:00:00Z",
  "steps": {
    "build": {
      "name": "build",
      "attestations": [
        {"type": "https://witness.dev/attestations/command-run/v0.1", "regopolicies": []},
        {"type": "https://witness.dev/attestations/product/v0.1", "regopolicies": []}
      ],
      "functionaries": [{"publickeyid": "$id"}]
    }
  },
  "publickeys": {"$id": {"keyid": "$id", "key": "$key"}}
}
JSON
witness sign -f policy.json --signer-file-key-path keys/key.pem --outfile policy.signed.json
```

Проверьте исходный результат и изменённую копию:

```bash
witness verify -f src/result.txt -a build.att.json -p policy.signed.json -k keys/pub.pem; echo "код $?"
cp src/result.txt changed.txt && echo x >> changed.txt
witness verify -f changed.txt -a build.att.json -p policy.signed.json -k keys/pub.pem; echo "код $?"
```

В учебном опыте один ключ подписывает и шаг, и политику. В работе политику подписывает другой человек.

## Что должно получиться

Для исходного файла `witness verify` сообщает `Verification succeeded`, код 0. Для изменённого – `policy verification failed`, код 1: аттестации с таким хешем нет. Если изменённый файл прошёл проверку, политика не связана с его хешем.

Откройте содержимое аттестации командой `jq -r .payload build.att.json | base64 -d | jq`: в `subject` есть `result.txt` и его хеш. Проверено на Witness 0.12.0 в Linux.

## Границы вывода

Перед сохранением свидетельств разберите их состав. Пути, параметры команд и сведения о среде могут содержать закрытые данные. Ограничьте набор собираемых полей. Для оценки покрытия перечислите этапы, которые прошли без наблюдения.

## Связанные темы

- [[01 Курс/М08 Защита цепочки поставки и OSA/00 Карта модуля|М08. Защита цепочки поставки и OSA]]
- [[П15. SLSA и in-toto provenance]]
- [[П16. GitLab CI security gate]]
- [[04 Инструменты/in-toto]]
- [[04 Инструменты/SLSA]]
- [[04 Инструменты/Sigstore Cosign|Cosign]]
- [[04 Инструменты/GUAC]]

## Источники

- <https://github.com/in-toto/witness>
- <https://github.com/in-toto/witness/blob/main/INSTALL.md>
- <https://github.com/in-toto/witness/blob/main/docs/tutorials/getting-started.md>
