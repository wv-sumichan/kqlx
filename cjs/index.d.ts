/**
 * 関数・クラス・型の一覧。
 *
 * @module API リファレンス
 */
/**
 * 文法のバージョン。プラグイン設定などにクエリを保存するときは、一緒に保存しておくと、
 * 将来の互換性のない変更に気づける。
 *
 * @category クエリの解析
 */
export declare const GRAMMAR_VERSION = 1;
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
//# sourceMappingURL=index.d.ts.map