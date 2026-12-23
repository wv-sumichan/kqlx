// ===========================================================================
// KQLX — トップレベルの関数（既定の方針の Kqlx を使う）
// ===========================================================================
// 方針を変えたいときは new Kqlx({ ... }) を作り、そのメソッドを使う。
// 使い方の説明はここに書き、Kqlx のメソッドには方針で変わる点だけを書く。
// ===========================================================================

import type { Context, Declaration } from "./context.ts";
import type { Diagnostic } from "./errors.ts";
import type { Analysis } from "./analysis/analyze.ts";
import type { KintoneRecord } from "./evaluation/values.ts";
import type { QueryInput } from "./syntax/parser.ts";
import { Kqlx, type FilterOptions } from "./kqlx.ts";

const DEFAULT = new Kqlx();

/**
 * クエリ文字列の問題点を一覧にする。クエリに誤りがあっても例外は投げない。
 * プラグインの設定画面などで、入力されたクエリを保存する前に確かめるのに使う。
 *
 * 確かめる内容は、渡した宣言で変わる。
 *
 * - 宣言なし … 文法だけ
 * - 宣言あり … `:変数`・`:関数` の名前と、関数の引数の数・型も確かめる
 * - 宣言に `fields` あり … 無いフィールドと、フィールドの型に合わない演算子・関数も確かめる
 *
 * 文法に誤りがあるときは、最初の 1 件だけを返す。
 *
 * @param src クエリ文字列
 * @param declaration 使ってよい `:変数`・`:関数` と、フィールドの型
 * @returns 問題点の一覧。問題が無ければ空の配列
 *
 * @example
 * ```ts
 * const fields = { 状態: { type: "DROP_DOWN" } };
 *
 * diagnose('状態 in ("販売中")', { fields });
 * // → []
 *
 * diagnose('状態 = "販売中"', { fields })[0].message;
 * // → "フィールド 状態（ドロップダウン）には = を使えません"
 * ```
 *
 * @category 設定時に使う
 */
export function diagnose(src: string, declaration?: Declaration): Diagnostic[] {
	return DEFAULT.diagnose(src, declaration);
}

/**
 * クエリを Kintone に渡せるかを、3 段階で判定する。
 *
 * | `level` | 意味 | 例 |
 * |---|---|---|
 * | `kintone` | そのまま渡せる | `在庫数 < 10` |
 * | `bindable` | `:` の値を埋め込めば渡せる | `在庫数 < :RECORD.基準数` |
 * | `local` | レコードごとに手元で判定する部分がある | `在庫数 < 発注点` |
 *
 * @param query クエリ文字列か AST
 * @param declaration 既定の方針では、判定の結果に影響しない（{@link Kqlx} の `typeMismatch: "allow"` で使う）
 * @returns 判定と、渡せない箇所・手元で判定できない箇所
 * @throws {@link KqlxError} クエリの文法に誤りがあるとき
 *
 * @example
 * ```ts
 * analyze("在庫数 < :RECORD.基準数").level;
 * // → "bindable"
 *
 * analyze("在庫数 < 発注点").localParts[0].reason;
 * // → "FIELD_TO_FIELD"
 * ```
 *
 * @category 設定時に使う
 */
export function analyze(query: QueryInput, declaration?: Declaration): Analysis {
	return DEFAULT.analyze(query, declaration);
}

/**
 * レコードの配列を、クエリ全体で絞り込む。`order by`・`offset`・`limit` もこの順で適用する。
 *
 * 渡す配列には、**条件に一致するレコードがすべて入っている**必要がある。余分なレコードが混ざっていてもよい。
 * Kintone から取得するときは、{@link toPrefilter} のクエリで全件を取得して渡す。
 *
 * `order by` が無くても `limit` か `offset` があれば、Kintone と同じく `$id` の降順に並べてから切り出す。
 * どれも無ければ、渡した配列の順のまま返す。
 *
 * @typeParam T レコードの型
 * @param query クエリ文字列か AST
 * @param records 絞り込むレコード。この配列は変更しない
 * @param context `:変数` の値や、フィールドの型など
 * @param options 絞り込み方のオプション
 * @returns 絞り込んだ新しい配列。要素は渡したレコードそのもの
 * @throws {@link KqlxError} 文法の誤り、渡されていない `:名前`、型に合わない演算子、手元で判定できない条件があるとき
 *
 * @example フィールド同士を比べる
 * ```ts
 * const records = [
 *   { $id: { type: "__ID__", value: "1" }, 在庫数: { type: "NUMBER", value: "3" },  発注点: { type: "NUMBER", value: "10" } },
 *   { $id: { type: "__ID__", value: "2" }, 在庫数: { type: "NUMBER", value: "50" }, 発注点: { type: "NUMBER", value: "10" } },
 * ];
 *
 * filter("在庫数 < 発注点", records).map(r => r.$id.value);
 * // → ["1"]
 * ```
 *
 * @example 外から渡した値と比べる
 * ```ts
 * const items = [{ 在庫数: { type: "NUMBER", value: "3" } }, { 在庫数: { type: "NUMBER", value: "50" } }];
 *
 * filter("在庫数 >= :基準", items, { variables: { 基準: 10 } }).length;
 * // → 1
 * ```
 *
 * @category 実行時に使う
 */
export function filter<T extends KintoneRecord>(
	query: QueryInput,
	records: readonly T[],
	context: Context = {},
	options: FilterOptions = {},
): T[] {
	return DEFAULT.filter(query, records, context, options);
}

/**
 * レコード 1 件が、クエリの条件を満たすかを判定する。
 * `order by`・`limit`・`offset` は無視する。
 *
 * @param query クエリ文字列か AST
 * @param record 判定するレコード
 * @param context `:変数` の値や、フィールドの型など
 * @returns 条件を満たせば `true`。条件の無いクエリなら常に `true`
 * @throws {@link KqlxError} {@link filter} と同じ
 *
 * @example
 * ```ts
 * match("在庫数 < 10", { 在庫数: { type: "NUMBER", value: "3" } });
 * // → true
 * ```
 *
 * @category 実行時に使う
 */
export function match(query: QueryInput, record: KintoneRecord, context: Context = {}): boolean {
	return DEFAULT.match(query, record, context);
}

/**
 * Kintone から取得する件数を減らすためのクエリを作る。Kintone で絞れる条件だけを含む。
 *
 * このクエリで**全件**を取得し、元のクエリと一緒に {@link filter} に渡すと、残りの条件・並び順・件数が適用される。
 * 元の条件に一致するレコードを取りこぼすことはない。
 *
 * `order by`・`limit`・`offset` は含まないので、`$id` で区切りながら全件を取得できる。
 * `or` を含むことがあるので、条件を足すときは括弧で囲む。
 *
 * @param query クエリ文字列か AST
 * @param context `:変数` の値や、フィールドの型など
 * @returns
 * - `query` … Kintone に渡すクエリ。Kintone で絞れる条件が無ければ空文字列（全件取得）
 * - `fields` … 手元の判定に要るフィールドコード。`$id` は必ず入る。関連レコードのフィールドは入らない。
 *   REST API の `fields` に使うとき、テーブル内のフィールドは、テーブルのフィールドコードを足す必要がある
 * @throws {@link KqlxError} 文法の誤り、渡されていない `:名前`、型に合わない演算子があるとき
 *
 * @example
 * ```ts
 * toPrefilter('状態 in ("販売中") and 在庫数 < 発注点');
 * // → {"query":"状態 in (\"販売中\")","fields":["$id","状態","在庫数","発注点"]}
 * ```
 *
 * @category 実行時に使う
 */
export function toPrefilter(query: QueryInput, context: Context = {}): { query: string; fields: string[] } {
	return DEFAULT.toPrefilter(query, context);
}

/**
 * Kintone にそのまま渡せるクエリ文字列を作る。`order by`・`limit`・`offset` も含む。
 * 絞り込みをすべて Kintone に任せられるときに使う。
 *
 * @param query クエリ文字列か AST
 * @param context `:変数` の値や、フィールドの型など
 * @returns `:変数` などの値を埋め込んだクエリ文字列
 * @throws {@link KqlxError} 手元でしか判定できない条件か、500 を超える `limit` があるとき（`NOT_PUSHABLE`）。
 * 文法の誤り、渡されていない `:名前`、型に合わない演算子があるとき
 *
 * @example
 * ```ts
 * toKintoneQuery("在庫数 < :基準 order by $id desc limit 10", { variables: { 基準: 5 } });
 * // → "在庫数 < 5 order by $id desc limit 10"
 * ```
 *
 * @category 実行時に使う
 */
export function toKintoneQuery(query: QueryInput, context: Context = {}): string {
	return DEFAULT.toKintoneQuery(query, context);
}
