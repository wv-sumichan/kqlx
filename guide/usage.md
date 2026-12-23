---
title: 使い方
---

# 使い方

クエリの書き方は [クエリの文法](grammar.md) を参照してください。

## 手元のレコードを絞り込む

```ts
import { filter } from "kqlx";

const result = filter('状態 in ("販売中") and 在庫数 < 発注点 order by $id desc', records);
```

レコードは、Kintone の REST API や JavaScript API の形（`{ 在庫数: { type, value } }`）のままでも、値だけの形（`{ 在庫数: 3 }`）でも渡せます。
値だけの形のときは、フィールドの型も渡します（「フィールドの型を渡す」を参照）。

1 件だけを判定するときは `match` を使います。

## 外の値と比べる

`:` で始まる名前は、外から渡す値です。判定しているレコードとは関係しません。

```ts
const context = { variables: { RECORD: kintone.app.record.get().record } };

filter("在庫数 < :RECORD.基準数", records, context); // 開いているレコードの基準数と比べる
filter("在庫数 < 基準数", records);                  // 判定しているレコードの基準数と比べる
```

計算した値を使いたいときは、関数を定義します。引数にはフィールドも書けます。

```ts
import { defineFunction, filter } from "kqlx";

const functions = {
  HALF: defineFunction({
    params: [{ name: "value", type: "number" }],
    impl: value => Number(value) / 2,
  }),
};

filter("在庫数 < :HALF(発注点)", records, { functions });
```

開いているレコードの値が未選択（空）のときは、「未選択のもの」に一致する条件になります。

## Kintone から取得してから絞り込む

`toPrefilter` は、クエリのうち Kintone で絞れる条件だけを取り出します。
そのクエリで全件を取得し、元のクエリと一緒に `filter` に渡すと、残りの条件・並び順・件数が適用されます。

```ts
import { toPrefilter, filter } from "kqlx";

const { query, fields } = toPrefilter(src, context);
const fetched = await getAllRecords(query, fields); // 全件の取得は利用する側で行う
const result = filter(src, fetched, context);
```

`toPrefilter` のクエリには `order by`・`limit`・`offset` が入りません。`$id` で区切りながら全件を取得できます。
`or` を含むことがあるので、条件を足すときは括弧で囲みます。

```ts
const condition = query ? `(${query}) and ` : "";
// lastId を前回の最後の $id に変えながら、500 件に満たなくなるまで繰り返す
const page = `${condition}$id > ${lastId} order by $id asc limit 500`;
```

関連レコードのフィールド（`会社.名前`）は、取得したレコードに値が入っていないので、手元では判定できません。
`toPrefilter` のクエリで取得したレコードなら、`prefiltered: true` を渡すと、Kintone で判定済みの条件を判定し直しません。

```ts
filter(src, fetched, context, { prefiltered: true });
```

## すべて Kintone に任せる

```ts
import { toKintoneQuery } from "kqlx";

toKintoneQuery("在庫数 < :RECORD.基準数 order by $id desc limit 10", context);
// → "在庫数 < 5 order by $id desc limit 10"
```

手元でしか判定できない条件（`在庫数 < 発注点` など）があると、エラーになります。

## 入力されたクエリを確かめる

プラグインの設定画面などで、保存する前にクエリを確かめられます。誤りがあっても例外は投げません。

```ts
import { diagnose, analyze } from "kqlx";

const problems = diagnose(input, { variables: ["RECORD"], functions, fields });
for (const p of problems) {
  console.log(p.message, p.span); // 説明と、クエリの中の位置
}

analyze(input).level; // Kintone に渡せるか（"kintone" / "bindable" / "local"）
```

フィールドコードの書き間違いは、`fields` を渡した `diagnose` で見つかります。`filter` などではエラーにならず、空のフィールドとして扱われるので、先に確かめておくと安心です。

クエリは**文字列のまま**保存し、実行するときに `filter` などへ渡します。
文法の互換性のない変更に備えて、`GRAMMAR_VERSION` も一緒に保存しておくと安心です。

## フィールドの型を渡す

比べ方と、使える演算子・関数は、フィールドの型で決まります。
レコードの値に型が付いていれば（`{ type, value }`）、それを使います。値だけの形のときは、`fields` で渡します。

```ts
const fields = {
  状態: { type: "DROP_DOWN" },
  在庫数: { type: "NUMBER" },
  品名: { type: "SINGLE_LINE_TEXT", subtable: true }, // テーブル内のフィールド
};

filter('状態 in ("販売中") and 在庫数 > 10', flatRecords, { fields });
```

キーは、クエリに書く名前のままです（関連レコードなら `会社.名前`）。
計算フィールドは、表示形式も `format` で渡します（`{ type: "CALC", format: "DATE" }`）。渡さなければ数値として扱います。
フォームの定義（`kintone.app.getFormFields()` の結果など）からこの形にするのは、利用する側で行います。

型ごとに使える演算子と関数は、`capabilitiesOf` で調べられます。設定画面で、選んだフィールドに合う演算子だけを出すのに使えます。

```ts
capabilitiesOf("DROP_DOWN")?.operators;
// → ["in","not in"]
```

## 型の扱いを変える

既定では、型に合わない演算子（`ドロップダウン = "A"` など）は Kintone と同じくエラーになります。
変えたいときは、`Kqlx` のインスタンスを作って使います。

```ts
import { Kqlx } from "kqlx";

const kqlx = new Kqlx({ typeMismatch: "allow", unknownType: "infer" });
kqlx.filter(src, records, context);
```

| オプション | 既定 | 内容 |
|---|---|---|
| `typeMismatch` | `"error"` | 型に合わない演算子・関数の扱い。`"allow"` なら、そのまま手元で判定する。`fields` で型を渡していれば、その条件は Kintone に渡さない |
| `unknownType` | `"text"` | 型が分からない値の扱い。`"text"` は文字列（1行）とみなす。`"infer"` は見た目から比べ方を決める |

## エラー

エラーはすべて `KqlxError` です。`code` で種類を、`span` でクエリの中の位置を判別できます。

## ブラウザで直接使う

`dist/kqlx.min.js` を読み込むと、`window.KQLX` に関数が入ります。

```js
KQLX.filter('状態 in ("販売中")', records);
```
