# 読み上げ音声の再生成

公開する読み上げ音声は、本文・辞典の原稿から事前生成した AAC-LC の M4A です。ブラウザは通常のメディアとして再生します。生成時に外部の音声 API、API キー、有料サービスは使いません。

## 必要な環境

- Node.js 22 以上。
- Python 3.12 と `scripts/audio-requirements.txt` に固定したパッケージ。
- AAC エンコーダーを備えた FFmpeg / ffprobe。初回生成で使用したローカル版は FFmpeg 7.1.5 です。

Python の依存パッケージと作業用 PCM は Git リポジトリの外に置きます。

```sh
python3 -m venv ../youyaku-audio-venv
../youyaku-audio-venv/bin/python -m pip install -r scripts/audio-requirements.txt
node scripts/audio-plan.mjs
../youyaku-audio-venv/bin/python scripts/generate-audio.py --workers 4
npm run prepare:pages
```

`audio-plan.mjs` は `scripts/load-content.mjs` で原稿を読み込みます。音声の再生成前にサイトをビルドする必要はありません。`--data dist/data` を指定すると、比較用にビルド済み JSON を入力できます。

作業場所を明示する場合は、両方のコマンドに同じ plan を指定します。

```sh
node scripts/audio-plan.mjs --output /tmp/youyaku-audio/plan.json
../youyaku-audio-venv/bin/python scripts/generate-audio.py \
  --plan /tmp/youyaku-audio/plan.json \
  --work-dir /tmp/youyaku-audio \
  --workers 4
```

## 生成物と整合性

- `assets/audio/<SHA-256>.m4a`: 完成した音声バイト列のハッシュをファイル名にした音声。
- `content/audio/manifest.json`: 各単元・用語・法別文脈・試聴音声と、読み上げ区間の開始秒・終了秒・本文内の対象要素を結びつけるデータ。
- 作業フォルダーの `report.json`: 音声本数、合計容量、再生時間、音量統計、エンコーダーの版。

単元は全文を 1 本にまとめます。用語も、見出し・定義・例を含む 1 件の説明ごとに独立した音声です。同一の説明は default と法別文脈で共有します。無関係な用語を 1 本につなぐ形式は使用していません。

キューの分割はアプリと同じ `lessonReadingParts` / `readingParts`、読みの補正は同じ `pronounce` を使います。マニフェストの `text` は読み補正後の文字列です。句読点だけが独立した区間になった場合は、その対象要素と区間を 200 ms の無音として保持します。

生成設定は `pyopenjtalk-plus 0.4.1.post10` の Mei、話速 1.0、追加の音高変更なしです。各区間の冒頭は 80 ms、末尾は 120 ms の無音を確保し、24 kHz・モノラル・AAC-LC・32 kbps に変換します。ピークは 0.87 以下に抑え、符号化と再サンプリングの余裕を残します。

M4A は先頭から読み込めるよう `faststart` で出力し、作成日時を埋め込みません。FFmpeg の版が変わると符号化結果とハッシュが変わる場合があります。音声とマニフェストは必ず同じ生成実行の結果をセットでコミットします。

## 中断と再実行

各フレーズの PCM と、エンコーダー設定ごとの変換結果を作業フォルダーに保存します。同じコマンドを再実行すると、検証できる既存の結果を再利用します。キャッシュキーは本文と合成設定を含み、変換結果のキーは FFmpeg の版も含みます。全件が完成するまで本番マニフェストは上書きしません。

標準の並列数は 4 です。生成スクリプトは、各ファイルの AAC コーデック、サンプリング周波数、モノラル、再生時間、非無音、10 MB 未満の容量を確認します。音声全体の上限は 800 MB とし、サイト全体を 1 GB 未満に収める余裕を残しています。

音声を更新した後は、マニフェストが参照していない古い音声を確認して整理できます。生成スクリプト自体は、既存の公開音声を自動削除しません。

Mei と生成音声の帰属・ライセンス表記は、サイトの出典ページと同梱のライセンス表記に従います。

## GitHubで生成する場合

`audio/` から始まる作業ブランチで原稿・合成スクリプトを更新すると、`Generate narration assets` が音声とマニフェストを生成し、そのブランチへコミットします。書き込み権限はこの生成ジョブだけに限定しています。GitHub上のFFmpegとローカルの版が違う場合は、完了したブランチの音声とマニフェストを両方取得してから `npm run prepare:pages` を実行してください。本文・音声・生成ページが整合し、通常の検証CIを通ったPRを `main` へマージすると公開されます。

同じブランチで Actions の手動実行もできます。`main` で音声生成ジョブが書き込むことはありません。
