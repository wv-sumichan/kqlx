// ===========================================================================
// KQLX — エラーと診断結果
// ===========================================================================

import type { Span } from "./ast.ts";

/**
 * エラーの種類。画面に出す文言を自前で用意するときは、これで分岐する。
 *
 * - `SYNTAX_ERROR` … 文法の誤り
 * - `UNKNOWN_VARIABLE` / `UNKNOWN_FUNCTION` … コンテキストに無い `:名前`
 * - `INVALID_ARGUMENT` … 関数の引数の数・型の誤り。`defineFunction` の定義の誤り
 * - `UNKNOWN_FIELD` … 宣言の fields に無いフィールド
 * - `INVALID_OPERATOR` … フィールドの型に使えない演算子（`ドロップダウン = "A"` など）
 * - `INVALID_FUNCTION` … フィールドの型に使えない関数（`数値 = TODAY()` など）
 * - `TYPE_MISMATCH` … 比べられない型のフィールド同士の比較
 * - `INVALID_VALUE` … 値として扱えない、またはクエリに埋め込めない（`:変数`・`:関数`・レコードの値）
 * - `NOT_PUSHABLE` … Kintone に渡せない条件が含まれている
 * - `NOT_EVALUABLE` … 手元では判定できない条件が含まれている
 * - `INVALID_OPTION` … `new Kqlx(options)` のオプションの名前か値の誤り（クエリではなくコードの誤り）
 *
 * @category エラー
 */
export type ErrorCode =
	| "SYNTAX_ERROR"
	| "UNKNOWN_VARIABLE"
	| "UNKNOWN_FUNCTION"
	| "INVALID_ARGUMENT"
	| "UNKNOWN_FIELD"
	| "INVALID_OPERATOR"
	| "INVALID_FUNCTION"
	| "TYPE_MISMATCH"
	| "INVALID_VALUE"
	| "NOT_PUSHABLE"
	| "NOT_EVALUABLE"
	| "INVALID_OPTION";

/**
 * {@link diagnose} が返す問題点 1 件。
 *
 * @category エラー
 */
export interface Diagnostic {
	/** 問題の種類 */
	code: ErrorCode;
	/**
	 * 重さ。
	 *
	 * - `error`   … このままでは使えない
	 * - `warning` … 使えるが Kintone と動きが違う（`typeMismatch: "allow"` のときの型に合わない演算子など）
	 */
	severity: "error" | "warning";
	/** 日本語の説明。位置は含まない（`span` を使う） */
	message: string;
	/** 該当箇所の位置。分からないときは undefined */
	span: Span | undefined;
}

/**
 * このライブラリが投げるエラー。種類は `code` で、クエリの中の位置は `span` で分かる。
 * `message` は日本語の説明で、位置は含まない。
 *
 * @example
 * ```ts
 * let error;
 * try { parse("在庫数 <"); } catch (e) { error = e; }
 *
 * [error instanceof KqlxError, error.code, error.span];
 * // → [true,"SYNTAX_ERROR",{"start":5,"end":5}]
 * ```
 *
 * @category エラー
 */
export class KqlxError extends Error {
	/** エラーの種類 */
	readonly code: ErrorCode;
	/** クエリの中の位置。分からないときは undefined */
	readonly span: Span | undefined;

	/** @internal */
	constructor(code: ErrorCode, message: string, span?: Span) {
		super(message);
		this.name = "KqlxError";
		this.code = code;
		this.span = span;
	}
}
