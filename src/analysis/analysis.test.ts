import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, references, diagnose, parse, defineFunction, KqlxError } from "../index.ts";

test("analyze は Kintone / bindable / local を判定する", () => {
	assert.equal(analyze(parse("A < 10")).level, "kintone");
	assert.equal(analyze(parse("A < :RECORD.A")).level, "bindable");
	assert.equal(analyze(parse(":RECORD.A < A")).level, "bindable"); // 左右を入れ替えれば渡せる
	assert.equal(analyze(parse('D > :F("x")')).level, "bindable");
	assert.equal(analyze(parse("A < B")).level, "local");
	assert.equal(analyze(parse("D > :F(X)")).level, "local");
	assert.equal(analyze(parse("NAME like TEMPLATE")).level, "local");
	assert.equal(analyze(parse(":X = :Y")).level, "local");
});

test("analyze は Kintone に渡せない箇所と理由・位置を返す", () => {
	const { localParts, remoteOnlyParts } = analyze(parse('S = 1 and A < B and Company.Name in ("x")'));
	assert.deepEqual(localParts.map(p => [p.reason, p.span]), [["FIELD_TO_FIELD", { start: 10, end: 15 }]]);
	assert.equal(remoteOnlyParts.length, 1);
	assert.deepEqual(remoteOnlyParts[0].span, { start: 20, end: 32 });
});

test("references は使っているフィールド・:変数・コンテキスト関数を重複なしで返す", () => {
	const refs = references(parse("A < :R.A and A < :F(B, :R.A) order by C asc"));
	assert.deepEqual(refs.fields.map(f => f.code), ["A", "B", "C"]);
	assert.deepEqual(refs.variables, [{ name: "R", field: "A" }]);
	assert.deepEqual(refs.functions, ["F"]);
});

const declaration = {
	variables: ["RECORD"],
	functions: {
		ADD: defineFunction({
			params: [{ name: "date", type: "string" }, { name: "days", type: "number", optional: true }],
			impl: d => d,
		}),
	},
};

test("diagnose は問題が無ければ空配列", () => {
	assert.deepEqual(diagnose('A < :RECORD.A and D > :ADD("2026-01-01", 3)', declaration), []);
});

test("diagnose は文法の誤りを位置つきで返す（例外は投げない）", () => {
	const [d] = diagnose('A = "abc');
	assert.equal(d.code, "SYNTAX_ERROR");
	assert.deepEqual(d.span, { start: 4, end: 8 });
});

test("diagnose は宣言に無い名前・引数の誤りを返す", () => {
	const codes = (src: string) => diagnose(src, declaration).map(d => d.code);
	assert.deepEqual(codes("A = :USER"), ["UNKNOWN_VARIABLE"]);
	assert.deepEqual(codes("A = :NOPE()"), ["UNKNOWN_FUNCTION"]);
	assert.deepEqual(codes("A = :ADD()"), ["INVALID_ARGUMENT"]);
	assert.deepEqual(codes('A = :ADD(1, "x")'), ["INVALID_ARGUMENT", "INVALID_ARGUMENT"]);
	assert.deepEqual(codes("A = :ADD(B)"), []); // フィールドの値の型は実行時まで分からない
});

test("宣言を渡さなければ文法だけを確かめる", () => {
	assert.deepEqual(diagnose("A = :ANYTHING"), []);
});

test("定義の誤りは defineFunction で例外になる", () => {
	assert.throws(() => defineFunction({ params: [{ name: "a", type: "any", optional: true }, { name: "b", type: "any" }], impl: () => null }));
});

test("@contains は Kintone に渡せない", () => {
	const { level, localParts } = analyze(parse('NAME @contains "abc"'));
	assert.equal(level, "local");
	assert.equal(localParts[0].reason, "KQLX_OPERATOR");
});

test("analyze / references は、クエリ文字列でも AST でも受け取る", () => {
	const src = "A < :RECORD.A and B < C order by D asc";
	assert.deepEqual(analyze(src), analyze(parse(src)));
	assert.deepEqual(references(src), references(parse(src)));
	assert.throws(() => analyze("A <"), (e: unknown) => e instanceof KqlxError && e.code === "SYNTAX_ERROR");
});

test("defineFunction の定義の誤りも KqlxError にする", () => {
	const params = [{ name: "a", type: "any", optional: true }, { name: "b", type: "any" }] as const;
	assert.throws(() => defineFunction({ params, impl: () => 1 }), (e: unknown) => e instanceof KqlxError && e.code === "INVALID_ARGUMENT");
});

test("メッセージには位置を含めない（位置は span で渡す）", () => {
	const [d] = diagnose("A = ");
	assert.doesNotMatch(d.message, /文字目/);
	assert.deepEqual(d.span, { start: 4, end: 4 });
	assert.throws(() => parse("A = "), (e: unknown) => e instanceof KqlxError && e.message === d.message && e.span?.start === 4);
});
