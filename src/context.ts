// ===========================================================================
// KQLX — コンテキスト（:変数の値・コンテキスト関数）と宣言
// ===========================================================================
// 宣言（Declaration）… 名前と関数の定義。設定画面でも実行時でも使う
// コンテキスト（Context）… 実行時の値。宣言の中身に、変数の値や現在時刻などを足したもの
// ===========================================================================

import { KqlxError } from "./errors.ts";
import type { Span } from "./ast.ts";
import type { FieldTypes } from "./fields/catalog.ts";

/**
 * クエリの中で扱う値 1 つ。null は空の値。
 *
 * @category コンテキスト
 */
export type Scalar = string | number | null;

/**
 * `:関数` が受け取る・返す値。複数の値を持つフィールド（チェックボックスなど）は配列になる。
 * 配列を返す関数は、`in` の中でだけ使える。
 *
 * @category コンテキスト
 */
export type QueryValue = Scalar | readonly Scalar[];

/**
 * `:関数` の引数 1 つ分の定義。
 *
 * @category コンテキスト
 */
export interface ParamSpec {
	/** エラーメッセージや補完に使う名前 */
	name: string;
	/**
	 * 受け取る値の型。
	 *
	 * - `string` / `number` … その型の値を受け取る（数値の引数に数字の文字列が来たら数値にして渡す）
	 * - `any` … 型を問わない
	 */
	type: "string" | "number" | "any";
	/** 省略できる引数か。既定は `false`。省略できる引数は後ろにまとめる */
	optional?: boolean;
}

/**
 * コンテキスト関数（`:名前(...)`）の定義。{@link defineFunction} で作る。
 *
 * @category コンテキスト
 */
export interface ContextFunction {
	/** 引数の定義（書く順） */
	params: readonly ParamSpec[];
	/**
	 * 値を計算する処理。通信などの非同期処理はできない。
	 * 引数にフィールドがあればレコードごとに、無ければクエリ 1 回につき 1 回だけ呼ばれる。
	 */
	impl: (...args: QueryValue[]) => QueryValue;
}

/**
 * クエリの中で `:名前(...)` と書いて使う関数を定義する。
 *
 * 引数の数と型は、設定時（{@link diagnose}）と実行時の両方で確かめられる。
 *
 * @param fn 引数の定義と処理
 * @returns 渡した定義そのもの
 * @throws {@link KqlxError} 省略できる引数の後ろに、省略できない引数があるとき（`INVALID_ARGUMENT`）
 *
 * @example
 * ```ts
 * const HALF = defineFunction({
 *   params: [{ name: "value", type: "number" }],
 *   impl: value => Number(value) / 2,
 * });
 *
 * // 引数にフィールドを書けるので、レコードごとの値で計算できる
 * match("在庫数 < :HALF(発注点)", { 在庫数: { type: "NUMBER", value: "3" }, 発注点: { type: "NUMBER", value: "10" } }, { functions: { HALF } });
 * // → true
 * ```
 *
 * @category コンテキスト
 */
export function defineFunction(fn: ContextFunction): ContextFunction {
	const firstOptional = fn.params.findIndex(p => p.optional);
	if (firstOptional >= 0 && fn.params.slice(firstOptional).some(p => !p.optional)) {
		throw new KqlxError("INVALID_ARGUMENT", "省略できる引数の後ろに、省略できない引数は置けません");
	}
	return fn;
}

/**
 * 宣言。設定画面などで、値がまだ無い段階のクエリを確かめるとき（{@link diagnose}）に使う。
 *
 * 宣言を渡すと、書いていない `:変数`・`:関数` はすべてエラーになる。
 * `fields` を省くと、フィールドの有無と型は確かめない。
 *
 * @category コンテキスト
 */
export interface Declaration {
	/** 使ってよい `:変数` の名前。`:RECORD.A` なら `RECORD` を書く（`A` があるかは実行時まで分からない） */
	variables?: readonly string[];
	/** 使ってよい `:関数`。実行時のコンテキストと同じものを渡す */
	functions?: Readonly<Record<string, ContextFunction>>;
	/**
	 * フィールドの型（クエリに書く名前 → 型）。渡すと、無いフィールドと、型に合わない演算子・関数を確かめる。
	 * 関連レコードのフィールド（`Company.Name`）は、渡されていなければ確かめない。
	 */
	fields?: FieldTypes;
}

/**
 * 実行時のコンテキスト。クエリの外から渡す値をまとめたもの。使うものだけを書けばよい。
 *
 * @category コンテキスト
 */
export interface Context {
	/**
	 * `:変数` の値。`:RECORD.A` は `variables.RECORD.A` を読む。
	 * Kintone のレコード（`{ A: { type, value } }`）をそのまま渡してよい。
	 */
	variables?: Readonly<Record<string, unknown>>;
	/** `:関数` の定義。宣言と同じものを渡す */
	functions?: Readonly<Record<string, ContextFunction>>;
	/**
	 * フィールドの型（クエリに書く名前 → 型）。宣言と同じものを渡す。
	 * レコードの値に型が付いていない（`{ A: 100 }`）ときは、これで比べ方を決める。
	 * 値に型が付いている（`{ A: { type, value } }`）ときは、値の型を優先する。
	 * 渡すと、レコードを判定する前に、型に合わない演算子・関数を確かめる（toPrefilter / toKintoneQuery も同じ）。
	 */
	fields?: FieldTypes;
	/** 現在時刻。省略すると実行時の時刻。日付の関数（TODAY() など）の基準になる */
	now?: Date;
	/** `LOGINUSER()` の値（ユーザーのログイン名） */
	loginUser?: string;
	/** `PRIMARY_ORGANIZATION()` の値（組織コード）。優先する組織が無いときは null */
	primaryOrganization?: string | null;
}

// ---------------------------------------------------------------------------
// 引数の確認（diagnose と実行時で共通）
// ---------------------------------------------------------------------------

/** 引数の数が合わなければ説明を返す */
export function checkArgCount(name: string, fn: ContextFunction, count: number): string | null {
	const max = fn.params.length;
	const min = fn.params.filter(p => !p.optional).length;
	if (count >= min && count <= max) return null;
	const expected = min === max ? `${min}個` : `${min}〜${max}個`;
	return `:${name}() の引数は${expected}です（${count}個あります）`;
}

/** 値の型が引数の定義に合わなければ説明を返す */
export function checkArgType(name: string, param: ParamSpec, value: QueryValue): string | null {
	if (param.type === "any" || value === null || Array.isArray(value)) return null;
	if (param.type === "number" && typeof value === "string" && !isNumeric(value)) {
		return `:${name}() の引数 ${param.name} には数値を指定してください`;
	}
	if (param.type === "string" && typeof value === "number") {
		return `:${name}() の引数 ${param.name} には文字列を指定してください`;
	}
	return null;
}

/** コンテキストからコンテキスト関数を探す */
export function lookupFunction(name: string, ctx: Context, span: Span | undefined): ContextFunction {
	const fns = ctx.functions ?? {};
	if (!Object.hasOwn(fns, name)) {
		throw new KqlxError("UNKNOWN_FUNCTION", `:${name}() がコンテキストの functions にありません`, span);
	}
	return fns[name];
}

/** コンテキスト関数を呼ぶ。引数の数・型を確かめ、数値の引数は数値にして渡す */
export function callContextFunction(name: string, fn: ContextFunction, args: QueryValue[], span: Span | undefined): QueryValue {
	const countProblem = checkArgCount(name, fn, args.length);
	if (countProblem) throw new KqlxError("INVALID_ARGUMENT", countProblem, span);
	const coerced = args.map((value, i) => {
		const param = fn.params[i];
		const problem = checkArgType(name, param, value);
		if (problem) throw new KqlxError("INVALID_ARGUMENT", problem, span);
		return param.type === "number" && typeof value === "string" ? Number(value) : value;
	});
	return fn.impl(...coerced);
}

export function isNumeric(s: string): boolean {
	return /^-?\d+(\.\d+)?$/.test(s.trim());
}
