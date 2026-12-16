# kotoshi

**GitHub（と Zenn）の「今年」を、Wrapped 風のストーリースライドにする Claude Code Skill。**

「yukurash の今年のハイライト作って」と頼むと、Claude が一年分のアクティビティを集めて数字を読み、一言ずつコメントを添えたスライドを HTML で作ります。

![kotoshi のスライド一覧](docs/images/overview.png)

> サンプル（架空ユーザー）: リポジトリの `docs/index.html` をブラウザで開くと動きを試せます。URL に `?all` を付けると全スライドを一覧できます。

## できること

| スライド | 内容 |
|---|---|
| コントリビューション | 年間合計、前年比、1日あたり |
| 草の生え方 | 12か月のカレンダー、一番熱かった日 |
| いちばん燃えた月 | 月別の棒グラフ |
| あなたのタイプ | 曜日×時間帯から「木曜の夜型エンジニア」などを判定 |
| 最長連続記録 | 連続日数と期間 |
| 一番通ったリポジトリ | コミット数トップ 5 |
| 相棒言語 | コミット数で重み付けした言語比率 |
| コードの外の仕事 | PR・マージ・レビュー・Issue |
| 今年生まれたリポジトリ | 新しく作ったリポジトリ |
| AI と書いたコミット | `Co-Authored-By` から見た AI 共作率（Claude / Copilot など） |
| Zenn（任意） | 記事数・いいね・文字数・いいねが一番多い記事 |
| コードと言葉の一年 | 月別コミットと Zenn 記事を一枚に |
| まとめ | スクショ用のカード、X でシェア |

## インストール

Claude Code で:

```text
/plugin marketplace add yukurash/kotoshi
/plugin install kotoshi@kotoshi
```

必要なもの: Node.js 20 以上、ログイン済みの [GitHub CLI](https://cli.github.com/)（`gh auth login`）。

## 使い方

```text
自分の今年のハイライト作って
octocat の 2026 年を振り返って。Zenn は octo_zenn
```

Claude が GitHub（と Zenn）のユーザー名を確認し、データ収集 → キャプション作成 → HTML 生成 → ブラウザで表示、まで進めます。

- タップ / → / Space で次へ、← で戻る
- URL に `?all` を付けると全スライドを並べて表示

### Claude Code なしで使う

スクリプトだけでも動きます（キャプションは既定文になります）。

```bash
node skills/kotoshi/scripts/collect.mjs --github <login> --zenn <zenn-username> --out data.json
node skills/kotoshi/scripts/render.mjs data.json --out kotoshi.html
```

| オプション | 説明 |
|---|---|
| `--year 2025` | 対象年（既定: 今年） |
| `--tz Asia/Tokyo` | 時間帯の集計に使うタイムゾーン（既定: OS の設定） |
| `--sample-repos 10` | 時間帯と AI 共作率を調べるリポジトリ数 |
| `--show-private` | プライベートリポジトリ名をそのまま表示する |

## データとプライバシー

- 通信先は `api.github.com` と `zenn.dev` だけです。外部サービスにトークンを渡しません。
- 自分のトークンで自分を集計すると、プライベートでの活動も件数に入ります。**プライベートリポジトリ名は既定で「Private repository」に置き換えます。**
- コミットメッセージは AI 共作の判定にだけ使い、保存しません。
- 時間帯と AI 共作率は、コミット数上位のリポジトリ（既定 10 個）のデフォルトブランチから集計した推定値です。
- Zenn は非公式 API を使っています。取得に失敗しても GitHub 部分は作られます。

## 開発

```bash
npm test          # node --test
npm run demo      # docs/index.html を架空データで再生成
```

## License

MIT
