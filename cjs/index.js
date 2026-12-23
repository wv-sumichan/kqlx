"use strict";
/**
 * 関数・クラス・型の一覧。
 *
 * @module API リファレンス
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.KqlxError = exports.defineFunction = exports.capabilitiesOf = exports.Kqlx = exports.toKintoneQuery = exports.toPrefilter = exports.match = exports.filter = exports.analyze = exports.diagnose = exports.references = exports.stringify = exports.parse = exports.GRAMMAR_VERSION = void 0;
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
exports.GRAMMAR_VERSION = 1;
var parser_ts_1 = require("./syntax/parser.js");
Object.defineProperty(exports, "parse", { enumerable: true, get: function () { return parser_ts_1.parse; } });
var stringify_ts_1 = require("./syntax/stringify.js");
Object.defineProperty(exports, "stringify", { enumerable: true, get: function () { return stringify_ts_1.stringify; } });
var analyze_ts_1 = require("./analysis/analyze.js");
Object.defineProperty(exports, "references", { enumerable: true, get: function () { return analyze_ts_1.references; } });
var api_ts_1 = require("./api.js");
Object.defineProperty(exports, "diagnose", { enumerable: true, get: function () { return api_ts_1.diagnose; } });
Object.defineProperty(exports, "analyze", { enumerable: true, get: function () { return api_ts_1.analyze; } });
Object.defineProperty(exports, "filter", { enumerable: true, get: function () { return api_ts_1.filter; } });
Object.defineProperty(exports, "match", { enumerable: true, get: function () { return api_ts_1.match; } });
Object.defineProperty(exports, "toPrefilter", { enumerable: true, get: function () { return api_ts_1.toPrefilter; } });
Object.defineProperty(exports, "toKintoneQuery", { enumerable: true, get: function () { return api_ts_1.toKintoneQuery; } });
var kqlx_ts_1 = require("./kqlx.js");
Object.defineProperty(exports, "Kqlx", { enumerable: true, get: function () { return kqlx_ts_1.Kqlx; } });
var catalog_ts_1 = require("./fields/catalog.js");
Object.defineProperty(exports, "capabilitiesOf", { enumerable: true, get: function () { return catalog_ts_1.capabilitiesOf; } });
var context_ts_1 = require("./context.js");
Object.defineProperty(exports, "defineFunction", { enumerable: true, get: function () { return context_ts_1.defineFunction; } });
var errors_ts_1 = require("./errors.js");
Object.defineProperty(exports, "KqlxError", { enumerable: true, get: function () { return errors_ts_1.KqlxError; } });
//# sourceMappingURL=index.js.map