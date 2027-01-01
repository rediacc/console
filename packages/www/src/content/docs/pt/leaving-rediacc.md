---
title: "Sair da Rediacc"
description: "Leve cada aplicação com os seus dados, chaves e configuração, e execute-a com o Docker normal."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: pt
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Sair da Rediacc

Estes passos levam uma aplicação para um servidor Linux sem Rediacc. Entretanto, as aplicações continuam a funcionar nas suas máquinas. Faça os passos 1 e 2 antes de o plano pago terminar. Aplicam-se a repositórios Docker no armazenamento local predefinido, não a repositórios Kubernetes nem a Ceph. Os snapshots num bucket seu só podem ser lidos com uma conta Rediacc aberta, por isso transfira-os antes.

- O novo servidor precisa de Docker com Compose e de `cryptsetup`. Leve a imagem até lá numa unidade externa, ou copie-a com `rsync --sparse`.
- A unidade precisa de espaço para a imagem, que pode atingir o tamanho total do repositório. O novo servidor precisa também de espaço para os ficheiros extraídos.
- Os comandos usam a etiqueta `latest` e a configuração `rediacc`. Outra etiqueta substitui `latest` nos ponteiros e nos nomes de ficheiros. Para outra configuração, acrescente `--config <name>`; o seu ficheiro é `<name>.json`.

## 1. Guardar a configuração e as chaves

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` obtém a configuração mais recente e guarda-a neste dispositivo. Ignore-o se a configuração nunca esteve no [armazenamento de configuração](/pt/docs/config-storage).
2. Copie `~/.config/rediacc/rediacc.json` para um local seguro. Contém em texto simples as chaves SSH, a chave de disco de cada repositório e os segredos guardados.
3. Os outros dois comandos mostram a chave de disco de um repositório, que é o campo `credential`, e os seus segredos. Guarde ambos num gestor de palavras-passe. Precisam de um terminal interativo.
4. Com uma palavra-passe mestra, os segredos no ficheiro continuam encriptados e os comandos acima pedem-na. `rdc config master-password remove` converte o ficheiro em texto simples.

## 2. Copiar a aplicação e os seus dados

A aplicação só está parada enquanto a sua imagem é copiada.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Volte a iniciar a aplicação com `rdc repo up my-app`, o último comando acima. A cópia é `server-1/my-app.latest.<time>.img` na unidade, e as alterações posteriores não estão nela. Para a mudança definitiva, execute de novo os dois primeiros comandos e deixe a aplicação parada. Cada execução escreve o seu próprio ficheiro. Com `--update`, envia só as diferenças, e a cópia nova substitui a anterior.

Para estados anteriores, transfira também os backups alojados. `rdc backup manifests -o json` mostra os identificadores, cada um com o seu repositório e a sua máquina:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Cada snapshot recebe o seu próprio ficheiro, `my-app.latest.<snapshot>.img`, por isso uma só pasta serve para todos. O token e as opções estão em [Transferência de Backups](/pt/docs/backup-download).

## 3. Abrir a cópia sem Rediacc

A imagem é um disco Linux cifrado normal. Em qualquer servidor Linux com `cryptsetup`, abra o ficheiro mais recente e introduza a chave de disco do passo 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` mantém os proprietários dos ficheiros, de que as bases de dados precisam. Uma imagem obtida com `--store` fica diretamente na pasta indicada em `--to`, sem a pasta da máquina.

## 4. Iniciá-la com o Docker normal

Adapte primeiro o ficheiro compose:

1. Adicione `ports:` a cada serviço que tenha de ser acessível. Antes, o proxy da Rediacc tratava disso.
2. Substitua as variáveis definidas pela Rediacc, como `SERVICE_IP`, `DB_IP` e outros nomes `<SERVICE>_IP`, e `REDIACC_*`. Use o nome do serviço para ligar e `0.0.0.0` para escutar.
3. Substitua cada variável `REDIACC_SECRET_<KEY>` e, em `secrets:`, cada caminho de ficheiro fornecido pelo Rediacc por um `.env` ou um ficheiro de segredo da própria aplicação.
4. Mova os volumes com nome. Os seus dados estão em `.rediacc/docker/data/volumes/<volume>/_data`.
5. Execute à mão o que `up()` faz no Rediaccfile antes de iniciar os contentores.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Leia a saída de `docker compose config` antes de iniciar. Avisa sobre cada variável não definida. O Compose arranca na mesma e usa um valor vazio, também para um segredo esquecido.

Os nomes dos serviços continuam a funcionar entre os contentores. Depois aponte o domínio para o novo servidor, com um proxy inverso à sua escolha para HTTPS.

## O que acontece depois de o plano terminar

| O quê | Depois do fim |
|---|---|
| Aplicações em execução | Continuam a funcionar e podem ser reiniciadas. Consulte [O Que Cada Operação Precisa](/pt/docs/subscription-licensing-operations) |
| Renovações de licenças | Continuam, seja qual for o número de máquinas |
| Backups alojados | Não há novos. O restauro e a transferência funcionam durante 30 dias, depois os backups são eliminados. Os lembretes chegam por e-mail |
| Backups num bucket seu | Os ficheiros ficam no bucket, mas só uma conta Rediacc aberta os consegue ler. Transfira-os como no passo 2, com `--from <store-id>` |
| Conta fechada | O proprietário pode restaurá-la durante 30 dias. Depois, a conta e os seus dados são eliminados, incluindo o armazenamento de configuração |
