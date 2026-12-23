# KQLX

Kintone のクエリを拡張した記法「KQLX」と、それを動かすための非公式の TypeScript ライブラリです。
Kintone のクエリ文法で絞り込み条件を書き、手元のレコードを絞り込んだり、Kintone に渡すクエリを作ったりできます。

```ts
import { filter, toPrefilter } from "kqlx";

const src = '状態 in ("販売中") and 在庫数 < 発注点 order by 在庫数 asc';

// Kintone で絞れる条件だけのクエリを作る
const { query, fields } = toPrefilter(src);      // query: 状態 in ("販売中")
const records = await getAllRecords(query, fields); // 取得は利用する側で行う

// 残りの条件・並び順・件数を手元で適用する
const result = filter(src, records);
```

- **手元のレコードを、Kintone のクエリで絞り込める**：独自の条件形式を考えなくて済みます
- **Kintone のクエリに無い比較も書ける**：フィールド同士の比較（`在庫数 < 発注点`）、外から渡す値（`:RECORD.基準数`）、部分一致（`@contains`）
- **Kintone で絞れる部分を自動で取り出せる**：取得する件数を減らせます
- **入力されたクエリを確かめられる**：誤りの場所と理由が分かるので、プラグインの設定画面に使えます

このライブラリは通信しません。レコードの取得は、利用する側で行います。

## ドキュメント

- [使い方](guide/usage.md)
- [クエリの文法](guide/grammar.md)
- [Kintone との違い](guide/differences.md)
- [API リファレンス](https://wv-sumichan.github.io/kqlx/)
- [設計の考え方](DESIGN.md)

## 注意

- 1.0.0 に向けたベータ版です。1.0.0 までは、互換性のない変更を入れることがあります。
- サイボウズ株式会社の公式ライブラリではありません。「Kintone」は、サイボウズ株式会社の登録商標です。
- 設計の検討・実装・文書の作成には、Claude Code（生成 AI）を使っています。

## ライセンス

[MIT License](LICENSE)

`dist/kqlx.min.js` に含まれるほかのソフトウェアのライセンスは、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) を参照してください。
