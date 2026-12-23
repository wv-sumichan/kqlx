// ===========================================================================
// KQLX — Kintone の関数の文法（名前と引数）
// ===========================================================================
// 出典: Kintone ドキュメント「クエリの書き方」の関数一覧
// ===========================================================================

import type { BuiltinFunctionCall, BuiltinFunctionName } from "../ast.ts";

export const DAYS_OF_WEEK = [
	"SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY",
] as const;

const PERIOD_UNITS = ["DAYS", "WEEKS", "MONTHS", "YEARS"] as const;

/**
 * 引数の決まり
 * - none      … 引数なし
 * - weekday   … 省略可。曜日（SUNDAY など）
 * - monthDay  … 省略可。1〜31 の数値または LAST
 * - fromToday … 数値と単位（DAYS / WEEKS / MONTHS / YEARS）の2つ
 */
type ArgRule = "none" | "weekday" | "monthDay" | "fromToday";

const ARG_RULES: Record<BuiltinFunctionName, ArgRule> = {
	LOGINUSER: "none",
	PRIMARY_ORGANIZATION: "none",
	NOW: "none",
	TODAY: "none",
	YESTERDAY: "none",
	TOMORROW: "none",
	FROM_TODAY: "fromToday",
	THIS_WEEK: "weekday",
	LAST_WEEK: "weekday",
	NEXT_WEEK: "weekday",
	THIS_MONTH: "monthDay",
	LAST_MONTH: "monthDay",
	NEXT_MONTH: "monthDay",
	THIS_YEAR: "none",
	LAST_YEAR: "none",
	NEXT_YEAR: "none",
};

export function isBuiltinFunctionName(name: string): name is BuiltinFunctionName {
	return Object.hasOwn(ARG_RULES, name);
}

/** 引数が決まりどおりなら null、誤りがあればその説明を返す */
export function checkBuiltinArgs(call: BuiltinFunctionCall): string | null {
	const { name, args } = call;
	const [a, b] = args;
	const isKeyword = (arg: typeof a, list: readonly string[]) =>
		arg?.type === "KeywordArg" && list.includes(arg.value);

	switch (ARG_RULES[name]) {
		case "none":
			return args.length === 0 ? null : `${name}() は引数を取りません`;
		case "weekday":
			if (args.length === 0) return null;
			return args.length === 1 && isKeyword(a, DAYS_OF_WEEK)
				? null
				: `${name}() の引数は曜日（${DAYS_OF_WEEK.join(" / ")}）を1つだけ指定できます`;
		case "monthDay":
			if (args.length === 0) return null;
			if (args.length === 1 && isKeyword(a, ["LAST"])) return null;
			return args.length === 1 && a.type === "NumberLiteral" &&
				Number.isInteger(a.value) && a.value >= 1 && a.value <= 31
				? null
				: `${name}() の引数は 1〜31 の数値か LAST を1つだけ指定できます`;
		case "fromToday":
			return args.length === 2 && a.type === "NumberLiteral" && Number.isInteger(a.value) &&
				isKeyword(b, PERIOD_UNITS)
				? null
				: `FROM_TODAY() の引数は (整数, 単位) です。単位は ${PERIOD_UNITS.join(" / ")}`;
	}
}
