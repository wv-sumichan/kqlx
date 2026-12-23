import { test } from "node:test";
import assert from "node:assert/strict";
import {
	analyze, capabilitiesOf, diagnose, filter, match, parse, toKintoneQuery, toPrefilter,
	Kqlx, KqlxError, type Context, type FieldTypes, type KqlxOptions,
} from "../index.ts";

// 2026-10-21（水）10:00（実行環境のタイムゾーン）
const now = new Date(2026, 9, 21, 10, 0);

function rec(id: number, fields: Record<string, { type: string; value: unknown }>) {
	return { $id: { type: "__ID__", value: String(id) }, ...fields };
}
const ids = (records: Array<{ $id: { value: string } }>) => records.map(r => Number(r.$id.value));
const fails = (code: string) => (e: unknown) => e instanceof KqlxError && e.code === code;

// ---------------------------------------------------------------------------
// 型の表
// ---------------------------------------------------------------------------

test("capabilitiesOf は型ごとの比べ方・演算子・関数を返す", () => {
	const drop = capabilitiesOf("DROP_DOWN")!;
	assert.equal(drop.label, "ドロップダウン");
	assert.equal(drop.kind, "text");
	assert.deepEqual(drop.operators, ["in", "not in"]);
	assert.deepEqual(drop.functions, []);

	const text = capabilitiesOf("SINGLE_LINE_TEXT")!;
	assert.deepEqual(text.operators, ["=", "!=", "in", "not in", "like", "not like"]); // is は使えない
	assert.deepEqual(text.extensionOperators, ["@contains", "not @contains"]);

	// 日付にも NOW() を使える
	assert.equal(capabilitiesOf("DATE")!.functions.includes("NOW"), true);
	assert.deepEqual(capabilitiesOf("TIME")!.functions, []);
});

test("テーブル内・関連レコードのフィールドは = / != の代わりに in / not in", () => {
	assert.deepEqual(capabilitiesOf({ type: "SINGLE_LINE_TEXT", subtable: true })!.operators, ["in", "not in", "like", "not like"]);
	assert.deepEqual(capabilitiesOf({ type: "DATETIME", subtable: true })!.operators, [">", "<", ">=", "<=", "in", "not in"]);
	assert.deepEqual(capabilitiesOf({ type: "NUMBER", related: true })!.operators, [">", "<", ">=", "<=", "in", "not in"]);
	assert.deepEqual(capabilitiesOf({ type: "DROP_DOWN", subtable: true })!.operators, ["in", "not in"]); // もともと = が無い
});

test("選択肢が設定されたユーザー選択は関数を使えない", () => {
	assert.deepEqual(capabilitiesOf({ type: "USER_SELECT" })!.functions, ["LOGINUSER"]); // PRIMARY_ORGANIZATION() は Kintone が拒否する
	assert.deepEqual(capabilitiesOf({ type: "USER_SELECT", presetEntities: true })!.functions, []);
});

test("計算フィールドは表示形式で比べ方が変わる", () => {
	assert.equal(capabilitiesOf({ type: "CALC", format: "NUMBER" })!.kind, "number");
	assert.deepEqual(capabilitiesOf({ type: "CALC", format: "NUMBER" })!.functions, []);
	assert.equal(capabilitiesOf({ type: "CALC", format: "DATE" })!.kind, "date");
});

test("表に無い型は undefined（将来増える型など）", () => {
	assert.equal(capabilitiesOf("DOCUMENT"), undefined);
});

// ---------------------------------------------------------------------------
// 型で比べる
// ---------------------------------------------------------------------------

test("文字列の型は、日付や数値の形をしていても文字列として比べる", () => {
	const records = [
		rec(1, { T: { type: "SINGLE_LINE_TEXT", value: "2026-02-30" } }),
		rec(2, { T: { type: "SINGLE_LINE_TEXT", value: "100.0" } }),
	];
	assert.deepEqual(ids(filter('T = "2026-03-02"', records)), []); // 日付として読むと 3/2 に繰り上がる
	assert.deepEqual(ids(filter("T = 100", records)), []);          // 数値として読むと 100 に一致する
	assert.deepEqual(ids(filter('T = "100.0"', records)), [2]);
	// 型の無い値を見た目で比べる方針なら、今までどおり数値として読む
	assert.equal(new Kqlx({ unknownType: "infer" }).filter("T = 100", [{ T: "100.0" }]).length, 1);
});

test("型の無い値は、fields の型で比べ方を決める", () => {
	const records = [{ $id: { value: "1" }, N: "100", D: "2026-10-21" }, { $id: { value: "2" }, N: "9", D: "2026-10-01" }];
	const ctx: Context = { now, fields: { N: { type: "NUMBER" }, D: { type: "DATE" } } };
	assert.deepEqual(ids(filter("N > 20", records, ctx)), [1]); // 文字列として比べると "100" < "20"
	assert.deepEqual(ids(filter("D = TODAY()", records, ctx)), [1]);
	assert.deepEqual(ids(filter("D = THIS_MONTH()", records, ctx)), [1, 2]);
});

test("型の無い値も、fields の型で並べる", () => {
	const records = [{ $id: 1, N: "100", T: "100" }, { $id: 2, N: "9", T: "9" }];
	const fields: FieldTypes = { N: { type: "NUMBER" }, T: { type: "SINGLE_LINE_TEXT" } };
	assert.deepEqual(filter("order by N asc", records, { fields }).map(r => r.$id), [2, 1]);
	assert.deepEqual(filter("order by T asc", records, { fields }).map(r => r.$id), [1, 2]); // 文字列として並べる
});

test("値に型が付いていれば、fields より値の型を優先する", () => {
	const records = [rec(1, { N: { type: "SINGLE_LINE_TEXT", value: "100" } })];
	assert.throws(() => filter("N > 20", records, { fields: { N: { type: "SINGLE_LINE_TEXT" } } }), fails("INVALID_OPERATOR"));
	// fields には NUMBER とあるが、値は文字列（1行）なので > は使えない（レコードを見るまで分からない）
	assert.throws(() => filter("N > 20", records, { fields: { N: { type: "NUMBER" } } }), fails("INVALID_OPERATOR"));
});

// ---------------------------------------------------------------------------
// 日付と日時
// ---------------------------------------------------------------------------

test("日付のフィールドを日時の文字列と比べるときは、文字列の先頭の日付だけで比べる", () => {
	const records = [rec(1, { D: { type: "DATE", value: "2026-01-15" } })];
	assert.equal(filter('D = "2026-01-15T16:00:00Z"', records).length, 1);      // 日本時間では 1/16
	assert.equal(filter('D = "2026-01-15T05:00:00+09:00"', records).length, 1); // UTC では 1/14
	assert.equal(filter('D > "2026-01-14T20:00:00Z"', records).length, 1);      // 日本時間では 1/15
	assert.equal(filter('D <= "2026-01-15T10:00:00Z"', records).length, 1);
});

test("日付と NOW() は、日付をその日の UTC の 0:00 の時点として比べる", () => {
	const at = new Date("2026-10-21T08:00:00Z");
	const day = (id: number, value: string) => rec(id, { D: { type: "DATE", value } });
	const records = [day(1, "2026-10-20"), day(2, "2026-10-21"), day(3, "2026-10-22")];
	assert.deepEqual(ids(filter("D < NOW()", records, { now: at })), [1, 2]); // 今日を含む
	assert.deepEqual(ids(filter("D = NOW()", records, { now: at })), []);
	assert.deepEqual(ids(filter("D >= NOW()", records, { now: at })), [3]);
});

test("日付と日時のフィールド同士は、左辺のフィールドの決まりで比べる（右辺を :変数 にして Kintone に渡したときと同じ）", () => {
	const record = rec(1, { D: { type: "DATE", value: "2026-10-01" }, DT: { type: "DATETIME", value: "2026-10-01T10:00:00Z" } });
	const ctx: Context = { variables: { R: record } };
	// 左辺が日付 … 日時の先頭の日付で比べるので、同じ日
	assert.equal(match("D = DT", record), true);
	assert.equal(match("D < DT", record), false);
	assert.equal(toKintoneQuery("D = :R.DT", ctx), 'D = "2026-10-01T10:00:00Z"');
	// 左辺が日時 … 日付を UTC の 0:00 の時点とするので、日時のほうが後
	assert.equal(match("DT = D", record), false);
	assert.equal(match("DT > D", record), true);
	assert.equal(toKintoneQuery("DT > :R.D", ctx), 'DT > "2026-10-01"');
});

// ---------------------------------------------------------------------------
// 型に合わない演算子・関数（typeMismatch: "error"、既定）
// ---------------------------------------------------------------------------

const typed = [
	rec(1, {
		DROP: { type: "DROP_DOWN", value: "A" },
		TEXT: { type: "SINGLE_LINE_TEXT", value: "abc" },
		NUM: { type: "NUMBER", value: "10" },
		DATE: { type: "DATE", value: "2026-10-21" },
		TABLE: { type: "SUBTABLE", value: [{ id: "1", value: { T_TEXT: { type: "SINGLE_LINE_TEXT", value: "x" } } }] },
	}),
];

test("型に合わない演算子・関数はエラーにする（Kintone と同じ）", () => {
	assert.throws(() => filter('DROP = "A"', typed), fails("INVALID_OPERATOR"));
	assert.throws(() => filter('TEXT < "abc"', typed), fails("INVALID_OPERATOR"));
	assert.throws(() => filter('DATE like "2026"', typed), fails("INVALID_OPERATOR"));
	assert.throws(() => filter("TEXT is empty", typed), fails("INVALID_OPERATOR"));
	assert.throws(() => filter('T_TEXT = "x"', typed), fails("INVALID_OPERATOR")); // テーブル内は in を使う
	assert.throws(() => filter("NUM = THIS_MONTH()", typed, { now }), fails("INVALID_FUNCTION"));
	assert.throws(() => filter("NUM < TEXT", typed), fails("TYPE_MISMATCH"));
	assert.throws(() => match('DROP = "A"', typed[0]), fails("INVALID_OPERATOR"));
	// 使える組み合わせは判定する
	assert.equal(filter('DROP in ("A")', typed).length, 1);
	assert.equal(filter('T_TEXT in ("x")', typed).length, 1);
	assert.equal(filter('TEXT @contains "b"', typed).length, 1);
});

test("左辺が値で右辺がフィールドの比較も、入れ替えて確かめる", () => {
	assert.throws(() => filter('"A" = DROP', typed), fails("INVALID_OPERATOR"));
	assert.equal(filter("5 < NUM", typed).length, 1);
});

test("fields があれば、レコードを見る前に確かめる（0件でもエラー）", () => {
	const fields: FieldTypes = { DROP: { type: "DROP_DOWN" } };
	assert.throws(() => filter('DROP = "A"', [], { fields }), fails("INVALID_OPERATOR"));
	assert.throws(() => toPrefilter('DROP = "A"', { fields }), fails("INVALID_OPERATOR"));
	assert.throws(() => toKintoneQuery('DROP = "A"', { fields }), fails("INVALID_OPERATOR"));
	// fields が無ければ Kintone に渡すクエリは確かめようがない（Kintone がエラーにする）
	assert.equal(toKintoneQuery('DROP = "A"'), 'DROP = "A"');
});

test("レコードに無いフィールドは値が空なので、型を確かめない", () => {
	assert.equal(filter("NOPE < 5", typed).length, 1); // 空の値はどの値よりも小さい
});

// ---------------------------------------------------------------------------
// 型の分からない値・表に無い型
// ---------------------------------------------------------------------------

test("表に無い型の値は、既定では文字列（1行）とみなす", () => {
	const records = [rec(1, { DOC: { type: "DOCUMENT", value: "2026-01-15" } })];
	assert.equal(filter('DOC = "2026-01-15"', records).length, 1);
	assert.equal(filter('DOC like "2026"', records).length, 1);
	assert.throws(() => filter('DOC > "2026-01-01"', records), fails("INVALID_OPERATOR"));
	// 見た目で比べる方針なら、日付の形として比べ、演算子は確かめない
	assert.equal(new Kqlx({ unknownType: "infer" }).filter('DOC > "2026-01-01"', records).length, 1);
});

test("表に無い型で値がオブジェクトなら、値として扱えないエラーにする", () => {
	const records = [rec(1, { DOC: { type: "DOCUMENT", value: { blocks: [] } } })];
	assert.throws(() => filter('DOC = "x"', records), fails("INVALID_VALUE"));
});

// ---------------------------------------------------------------------------
// typeMismatch: "allow"
// ---------------------------------------------------------------------------

test("allow なら型に合わない演算子も型の比べ方で判定する", () => {
	const kqlx = new Kqlx({ typeMismatch: "allow" });
	assert.equal(kqlx.filter('DROP = "A"', typed).length, 1);
	assert.equal(kqlx.filter('T_TEXT = "x"', typed).length, 1);
	assert.equal(kqlx.filter("NUM = THIS_MONTH()", typed, { now }).length, 0); // 数値と日付の期間は一致しない
});

test("allow でも、型に合わない条件は Kintone に渡さない", () => {
	const kqlx = new Kqlx({ typeMismatch: "allow" });
	const fields: FieldTypes = { DROP: { type: "DROP_DOWN" }, NUM: { type: "NUMBER" } };
	assert.equal(kqlx.toPrefilter('NUM > 5 and DROP = "A"', { fields }).query, "NUM > 5");
	assert.throws(() => kqlx.toKintoneQuery('DROP = "A"', { fields }), fails("NOT_PUSHABLE"));
	// prefiltered でも、Kintone に渡さなかった条件は手元で判定し直す
	const records = [{ $id: 1, DROP: "B", NUM: 10 }];
	assert.equal(kqlx.filter('NUM > 5 and DROP = "A"', records, { fields }, { prefiltered: true }).length, 0);

	const { level, localParts } = kqlx.analyze(parse('NUM > 5 and DROP = "A"'), { fields });
	assert.equal(level, "local");
	assert.deepEqual(localParts.map(p => p.reason), ["TYPE_MISMATCH"]);
});

test("インスタンスの方針は、ほかのインスタンスやトップレベルの関数に影響しない", () => {
	const allowing = new Kqlx({ typeMismatch: "allow" });
	assert.equal(allowing.filter('DROP = "A"', typed).length, 1);
	assert.throws(() => filter('DROP = "A"', typed), fails("INVALID_OPERATOR"));
	assert.throws(() => new Kqlx().filter('DROP = "A"', typed), fails("INVALID_OPERATOR"));
	assert.deepEqual(allowing.options, { unknownType: "text", typeMismatch: "allow" });
});

test("オプションの名前や値の間違いは、インスタンスを作る時点でエラーにする", () => {
	// 素の JS から使う場合（型検査が働かない）を想定する
	const create = (options: unknown) => () => new Kqlx(options as KqlxOptions);
	assert.throws(create({ typeMismatch: "lenient" }), (e: unknown) =>
		fails("INVALID_OPTION")(e) && (e as KqlxError).message === 'オプション typeMismatch に "lenient" は使えません。使えるのは "error" か "allow" です');
	assert.throws(create({ typemismatch: "allow" }), (e: unknown) =>
		fails("INVALID_OPTION")(e) && (e as KqlxError).message === "オプション typemismatch はありません。使えるのは unknownType と typeMismatch です");
	assert.throws(create({ unknownType: "Text" }), fails("INVALID_OPTION"));
	assert.throws(create({ unknownType: null }), fails("INVALID_OPTION"));
	assert.throws(create({ toString: "allow" }), fails("INVALID_OPTION")); // Object の既存の名前も受け付けない

	// 省略と undefined は既定値
	const defaults = { unknownType: "text", typeMismatch: "error" };
	assert.deepEqual(new Kqlx().options, defaults);
	assert.deepEqual(new Kqlx({}).options, defaults);
	assert.deepEqual(create({ typeMismatch: undefined, unknownType: undefined })().options, defaults);
	assert.deepEqual(new Kqlx({ unknownType: "infer" }).options, { ...defaults, unknownType: "infer" });
});

// ---------------------------------------------------------------------------
// diagnose（設定時）
// ---------------------------------------------------------------------------

const fields: FieldTypes = {
	DROP: { type: "DROP_DOWN" },
	NUM: { type: "NUMBER" },
	DATE: { type: "DATE" },
	T_TEXT: { type: "SINGLE_LINE_TEXT", subtable: true },
	DOC: { type: "DOCUMENT" },
};

test("diagnose に fields を渡すと、無いフィールドと型に合わない演算子・関数を返す", () => {
	const result = diagnose('DROP = "A" and NUM = TODAY() and NOPE in ("x") order by NOPE2 asc', { fields });
	assert.deepEqual(result.map(d => [d.code, d.severity]), [
		["UNKNOWN_FIELD", "error"],
		["UNKNOWN_FIELD", "error"],
		["INVALID_OPERATOR", "error"],
		["INVALID_FUNCTION", "error"],
	]);
	assert.deepEqual(result[2].span, { start: 0, end: 10 });
	assert.match(result[2].message, /DROP（ドロップダウン）には = を使えません/);
	assert.deepEqual(result[3].span, { start: 21, end: 28 }); // 関数の位置
});

test("diagnose は使える組み合わせなら空配列", () => {
	const src = 'DROP in ("A") and NUM > :RECORD.NUM and DATE < TODAY() and T_TEXT in ("x") and $id > 5 and DOC = "x"';
	assert.deepEqual(diagnose(src, { variables: ["RECORD"], fields }), []);
	assert.deepEqual(diagnose('T_TEXT = "x"', { fields }).map(d => d.code), ["INVALID_OPERATOR"]);
});

test("関連レコードのフィールドは、fields に無ければ確かめない", () => {
	assert.deepEqual(diagnose('Company.Name in ("x")', { fields }), []);
	assert.deepEqual(diagnose('Company.Name = "x"', { fields: { ...fields, "Company.Name": { type: "SINGLE_LINE_TEXT", related: true } } }).map(d => d.code), ["INVALID_OPERATOR"]);
});

test("allow なら型に合わない演算子は warning", () => {
	const kqlx = new Kqlx({ typeMismatch: "allow" });
	assert.deepEqual(kqlx.diagnose('DROP = "A"', { fields }).map(d => [d.code, d.severity]), [["INVALID_OPERATOR", "warning"]]);
	// 既定のトップレベルの analyze は、型を理由に local にしない
	assert.equal(analyze(parse('DROP = "A"'), { fields }).level, "kintone");
});
