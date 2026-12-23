// ===========================================================================
// KQLX — 条件を Kintone に渡せるかの判定
// ===========================================================================
// 値を埋め込む前の AST にも、埋め込んだ後の AST にも使える。
// 埋め込んだ後に残るコンテキスト関数は「引数にフィールドを含むもの」だけなので、同じ規則で判定できる。
// ===========================================================================

import type { Condition, Operand, Predicate } from "../ast.ts";

/**
 * Kintone に渡せない理由（{@link Analysis} の `localParts`）。
 *
 * - FIELD_TO_FIELD … 比較の両辺がフィールド
 * - NO_FIELD … 比較の両辺がどちらもフィールドでない
 * - FIELD_PATTERN … like の右辺がフィールド
 * - FIELD_IN_FUNCTION_ARGS … 引数にフィールドを含むコンテキスト関数
 * - KQLX_OPERATOR … Kintone に無い KQLX の演算子（`@contains` など）
 * - TYPE_MISMATCH … フィールドの型に合わない演算子・関数（`typeMismatch: "allow"` のときだけ。Kintone はエラーにする）
 *
 * @category 設定時に使う
 */
export type LocalReason = "FIELD_TO_FIELD" | "NO_FIELD" | "FIELD_PATTERN" | "FIELD_IN_FUNCTION_ARGS" | "KQLX_OPERATOR" | "TYPE_MISMATCH";

export const LOCAL_REASON_MESSAGES: Record<LocalReason, string> = {
	FIELD_TO_FIELD: "フィールド同士の比較は Kintone のクエリにできません",
	NO_FIELD: "両辺ともフィールドでない比較は Kintone のクエリにできません",
	FIELD_PATTERN: "like の右辺がフィールドの条件は Kintone のクエリにできません",
	FIELD_IN_FUNCTION_ARGS: "フィールドを引数に取る :関数 はレコードごとに計算するため、Kintone のクエリにできません",
	KQLX_OPERATOR: "@contains などの KQLX の演算子は Kintone のクエリにできません",
	TYPE_MISMATCH: "フィールドの型に合わない演算子・関数は Kintone がエラーにするため、Kintone のクエリにできません",
};

/** 条件1つが Kintone に渡せなければ理由を返す。渡せれば null */
export function localReason(p: Predicate): LocalReason | null {
	switch (p.type) {
		case "Comparison": {
			const leftField = p.left.type === "FieldRef";
			const rightField = p.right.type === "FieldRef";
			if (leftField && rightField) return "FIELD_TO_FIELD";
			if (usesFieldArgs(p.left) || usesFieldArgs(p.right)) return "FIELD_IN_FUNCTION_ARGS";
			if (!leftField && !rightField) return "NO_FIELD";
			return null; // 左辺が値で右辺がフィールドなら、埋め込むときに左右を入れ替える
		}
		case "InExpr":
			return p.values.some(usesFieldArgs) ? "FIELD_IN_FUNCTION_ARGS" : null;
		case "LikeExpr":
			if (p.pattern.type === "FieldRef") return "FIELD_PATTERN";
			return usesFieldArgs(p.pattern) ? "FIELD_IN_FUNCTION_ARGS" : null;
		case "ContainsExpr":
			return "KQLX_OPERATOR";
		case "IsExpr":
			return null;
	}
}

/** 条件1つが Kintone に渡せるか。型の都合など、AST の形だけでは決まらない理由を足すときは差し替える */
export type PushableTest = (p: Predicate) => boolean;

export const pushableByShape: PushableTest = p => localReason(p) === null;

/** 条件全体が Kintone に渡せるか */
export function isPushable(cond: Condition, test: PushableTest = pushableByShape): boolean {
	if (cond.type === "AndExpr" || cond.type === "OrExpr") return cond.operands.every(o => isPushable(o, test));
	return test(cond);
}

/** 引数にフィールドを含むコンテキスト関数か（入れ子も見る） */
export function usesFieldArgs(operand: Operand): boolean {
	return operand.type === "ContextFunctionCall" &&
		operand.args.some(a => a.type === "FieldRef" || usesFieldArgs(a));
}

/** 条件1つずつに分解する */
export function predicatesOf(cond: Condition | null): Predicate[] {
	if (cond === null) return [];
	if (cond.type === "AndExpr" || cond.type === "OrExpr") return cond.operands.flatMap(predicatesOf);
	return [cond];
}

/** 条件・引数の中にある値を、入れ子も含めてすべて並べる */
export function operandsOf(p: Predicate): Operand[] {
	const top: Operand[] =
		p.type === "Comparison" ? [p.left, p.right] :
		p.type === "InExpr"     ? [p.field, ...p.values] :
		p.type === "LikeExpr" || p.type === "ContainsExpr" ? [p.field, p.pattern] :
		[p.field];
	const all: Operand[] = [];
	const walk = (o: Operand) => {
		all.push(o);
		if (o.type === "ContextFunctionCall") o.args.forEach(walk);
	};
	top.forEach(walk);
	return all;
}
