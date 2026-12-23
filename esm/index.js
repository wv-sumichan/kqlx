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
export { parse } from "./syntax/parser.js";
export { stringify } from "./syntax/stringify.js";
export { references } from "./analysis/analyze.js";
export { diagnose, analyze, filter, match, toPrefilter, toKintoneQuery } from "./api.js";
export { Kqlx } from "./kqlx.js";
export { capabilitiesOf } from "./fields/catalog.js";
export { defineFunction } from "./context.js";
export { KqlxError } from "./errors.js";
//# sourceMappingURL=index.js.map