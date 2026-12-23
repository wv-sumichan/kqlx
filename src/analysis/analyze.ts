// ===========================================================================
// KQLX — クエリの分析（Kintone に渡せるか・何を参照しているか）
// ===========================================================================

import type { Predicate, Query, Span } from "../ast.ts";
import { toQuery, type QueryInput } from "../syntax/parser.ts";
import { localReason, predicatesOf, operandsOf, LOCAL_REASON_MESSAGES, type LocalReason } from "./locality.ts";

/**
 * {@link analyze} の結果。
 *
 * @category 設定時に使う
 */
export interface Analysis {
	/**
	 * Kintone に渡せるか。
	 *
	 * - `kintone`  … そのまま Kintone に渡せる
	 * - `bindable` … `:` の値を埋め込めば Kintone に渡せる
	 * - `local`    … 手元でレコードごとに判定する部分がある
	 */
	level: "kintone" | "bindable" | "local";
	/** Kintone に渡せない箇所と、その理由。`level` が `local` のときだけ入る */
	localParts: Array<{ reason: LocalReason; message: string; span: Span | undefined }>;
	/**
	 * 手元では判定できない箇所（関連レコードのフィールド）。
	 * あるときは、{@link filter} に `prefiltered: true` を渡すか、{@link toKintoneQuery} で Kintone に任せる。
	 */
	remoteOnlyParts: Array<{ message: string; span: Span | undefined }>;
}

/**
 * クエリが Kintone に渡せるかを判定する。
 * extraReason は、AST の形だけでは決まらない理由（フィールドの型に合わない演算子など）を足すときに渡す。
 */
export function analyzeQuery(query: Query, extraReason: (p: Predicate) => LocalReason | null = () => null): Analysis {
	const predicates = predicatesOf(query.condition);
	const operands = predicates.flatMap(operandsOf);

	const localParts = predicates.flatMap(p => {
		const reason = localReason(p) ?? extraReason(p);
		return reason ? [{ reason, message: LOCAL_REASON_MESSAGES[reason], span: p.span }] : [];
	});
	const remoteOnlyParts = operands.flatMap(o =>
		o.type === "FieldRef" && o.relatedRecord !== null
			? [{ message: `関連レコードのフィールド ${o.relatedRecord}.${o.code} は手元では判定できません`, span: o.span }]
			: [],
	);
	const usesExtension = operands.some(o => o.type === "VariableRef" || o.type === "ContextFunctionCall");

	const level = localParts.length > 0 ? "local" : usesExtension ? "bindable" : "kintone";
	return { level, localParts, remoteOnlyParts };
}

/**
 * {@link references} の結果。どれも重複を除いてある。
 *
 * @category 設定時に使う
 */
export interface References {
	/** 使っているフィールド（並び順に使うものを含む）。`relatedRecord` は、関連レコードのフィールドでなければ null */
	fields: Array<{ code: string; relatedRecord: string | null }>;
	/** 使っている `:変数`。`field` は `.` の後ろのフィールドコードで、無ければ null */
	variables: Array<{ name: string; field: string | null }>;
	/** 呼んでいる `:関数` の名前 */
	functions: string[];
}

/**
 * クエリが使っているフィールド・`:変数`・`:関数` を一覧にする。
 *
 * @param query クエリ文字列か AST
 * @returns 使っているものの一覧（重複は除く）
 * @throws {@link KqlxError} クエリの文法に誤りがあるとき
 *
 * @example
 * ```ts
 * references("在庫数 < :RECORD.基準数 order by 商品名 asc").fields.map(f => f.code);
 * // → ["在庫数","商品名"]
 * ```
 *
 * @category 設定時に使う
 */
export function references(query: QueryInput): References {
	const { condition, orderBy } = toQuery(query);
	const operands = predicatesOf(condition).flatMap(operandsOf);
	const fields = new Map<string, References["fields"][number]>();
	const variables = new Map<string, References["variables"][number]>();
	const functions = new Set<string>();

	for (const o of [...operands, ...orderBy.map(i => i.field)]) {
		if (o.type === "FieldRef") {
			fields.set(`${o.relatedRecord ?? ""}.${o.code}`, { code: o.code, relatedRecord: o.relatedRecord });
		} else if (o.type === "VariableRef") {
			variables.set(`${o.name}.${o.field ?? ""}`, { name: o.name, field: o.field });
		} else if (o.type === "ContextFunctionCall") {
			functions.add(o.name);
		}
	}
	return { fields: [...fields.values()], variables: [...variables.values()], functions: [...functions] };
}
