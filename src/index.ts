/**
 * 関数・クラス・型の一覧。
 *
 * @module API リファレンス
 */

// ===========================================================================
// KQLX — 公開 API
// ===========================================================================
// 設定時（プラグイン設定画面など）
//   diagnose   … 入力されたクエリの問題点を一覧にする
//   analyze    … Kintone に渡せるかを判定する
//   references … 使っているフィールド・:変数・コンテキスト関数を一覧にする
// 実行時
//   filter / match              … 手元のレコードを判定する
//   toPrefilter / toKintoneQuery … Kintone に渡すクエリを作る
// 両方
//   parse / stringify … 文字列と AST を相互に変換する
//   capabilitiesOf    … フィールドの型ごとの決まり（比べ方・使える演算子・関数）
//
// 型の扱いの方針を変えたいときは new Kqlx({ ... }) を作り、そのメソッドを使う。
// トップレベルの diagnose / analyze / filter などは既定の方針のインスタンスを使う。
// ===========================================================================

/**
 * 文法のバージョン。プラグイン設定などにクエリを保存するときは、一緒に保存しておくと、
 * 将来の互換性のない変更に気づける。
 *
 * @category クエリの解析
 */
export const GRAMMAR_VERSION = 1;

export { parse } from "./syntax/parser.ts";
export type { QueryInput } from "./syntax/parser.ts";
export { stringify } from "./syntax/stringify.ts";
export { references } from "./analysis/analyze.ts";
export type { Analysis, References } from "./analysis/analyze.ts";
export type { LocalReason } from "./analysis/locality.ts";
export { diagnose, analyze, filter, match, toPrefilter, toKintoneQuery } from "./api.ts";
export { Kqlx } from "./kqlx.ts";
export type { FilterOptions } from "./kqlx.ts";

export { capabilitiesOf } from "./fields/catalog.ts";
export type { FieldTypeInfo, FieldTypes, FieldCapabilities, Operator, ValueKind } from "./fields/catalog.ts";
export type { KqlxOptions } from "./fields/check.ts";

export { defineFunction } from "./context.ts";
export type { Context, Declaration, ContextFunction, ParamSpec, QueryValue, Scalar } from "./context.ts";
export type { KintoneRecord } from "./evaluation/values.ts";

export { KqlxError } from "./errors.ts";
export type { ErrorCode, Diagnostic } from "./errors.ts";

export type * from "./ast.ts";
