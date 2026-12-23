import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "./parser.ts";
import { stringify } from "./stringify.ts";
import { KqlxError } from "../errors.ts";

const roundTrip = (src: string) => stringify(parse(src));

function assertSyntaxError(src: string, start?: number) {
	assert.throws(() => parse(src), (e: unknown) => {
		assert.ok(e instanceof KqlxError);
		if (start !== undefined) assert.equal(e.span?.start, start);
		return true;
	});
}

test("Kintone 標準のクエリをそのまま文字列に戻せる", () => {
	const cases = [
		'文字列_0 = "テスト"',
		"数値_0 >= 10 and 数値_0 <= 20",
		'ドロップダウン_0 not in ("A", "B")',
		'Customer like "株式会社"',
		"Detail is not empty",
		'Company.Name in ("サイボウズ")',
		"作成日時 < FROM_TODAY(-5, DAYS)",
		"作成日時 = THIS_WEEK(MONDAY)",
		"作成日時 = LAST_MONTH(LAST)",
		'時刻 > "09:30"',
		'Checkbox in ("sample\\"1\\"")',
		"LimitDay < TODAY() order by LimitDay asc, $id desc limit 20 offset 30",
	];
	for (const src of cases) assert.equal(roundTrip(src), src);
});

test("引用符なしの時刻は Kintone が受け付けないので構文エラーにする", () => {
	assertSyntaxError("時刻 > 09:30", 5);
	assert.throws(() => parse("時刻 > 09:30"), /"09:30"/);
});

test("括弧は and の中に or があるときだけ付ける", () => {
	assert.equal(roundTrip('(QType in ("その他")) or (A >= 1 and A <= 2)'), 'QType in ("その他") or A >= 1 and A <= 2');
	assert.equal(roundTrip("(A = 1 or B = 2) and C = 3"), "(A = 1 or B = 2) and C = 3");
	assert.equal(roundTrip("A = 1 or (B = 2 or C = 3)"), "A = 1 or B = 2 or C = 3");
});

test("条件1つなら and / or のノードを作らない", () => {
	assert.equal(parse("A = 1").condition?.type, "Comparison");
});

test("拡張の書き方を解析できる", () => {
	assert.equal(roundTrip("A < B"), "A < B");
	assert.equal(roundTrip("A < :RECORD.A and B = :NAME"), "A < :RECORD.A and B = :NAME");
	assert.equal(roundTrip('D > :DATEADD(X, 3, "DAYS")'), 'D > :DATEADD(X, 3, "DAYS")');
	assert.equal(roundTrip("NAME like TEMPLATE"), "NAME like TEMPLATE");
});

test("改行・タブ・全角スペースを区切りとして扱う", () => {
	assert.equal(roundTrip("A = 1\n\tand　B = 2"), "A = 1 and B = 2");
});

test("limit / offset / order という名前のフィールドを条件に使える", () => {
	assert.equal(roundTrip("limit > 5 and order = 1 limit 10"), "limit > 5 and order = 1 limit 10");
});

test("文法の誤りは位置つきの KqlxError になる", () => {
	assertSyntaxError('A = "abc', 4);         // 閉じていない文字列
	assertSyntaxError("A = 1 B = 2", 6);      // and / or が無い
	assertSyntaxError('"x" in ("a")', 0);     // in の左辺が値
	assertSyntaxError("A in (B)", 6);         // in の値にフィールド
	assertSyntaxError("A = 1 and", 9);        // 途中で終わっている
	assertSyntaxError("A # 1", 2);            // 使えない文字
});

test("Kintone の関数の引数を確かめる", () => {
	assert.throws(() => parse("D = TODAY(1)"), /引数を取りません/);
	assert.throws(() => parse("D = FROM_TODAY(5)"), /FROM_TODAY/);
	assert.throws(() => parse('D = FROM_TODAY(5, "days")'), /FROM_TODAY/);
	assert.throws(() => parse("D = THIS_WEEK(5)"), /曜日/);
	assert.throws(() => parse("D = THIS_MONTH(32)"), /1〜31/);
});

test(": と名前・ドットの間に空白は入れられない", () => {
	assertSyntaxError("A = : RECORD");
	assertSyntaxError("A = :RECORD .B");
});

test("AST に元の文字列での位置が入る", () => {
	const q = parse("A = 1 and B like :X.Y");
	assert.equal(q.condition?.type, "AndExpr");
	if (q.condition?.type !== "AndExpr") return;
	assert.deepEqual(q.condition.operands[1].span, { start: 10, end: 21 });
});

test("@ は KQLX の演算子、: はコンテキストとして読む", () => {
	assert.equal(roundTrip('NAME @contains "abc" and NAME not @contains :X'), 'NAME @contains "abc" and NAME not @contains :X');
	assert.equal(parse('NAME @contains "abc"').condition?.type, "ContainsExpr");
});

test("値の位置の @ は KQLX に無い名前としてエラーにする（: の書き間違いを案内する）", () => {
	assert.throws(() => parse("A = @RECORD.A"), /:RECORD と書きます/);
	assert.throws(() => parse('NAME @like "x"'), KqlxError);
});

test("文字列のエスケープは JSON と同じものが使える", () => {
	const value = (src: string) => {
		const c = parse(src).condition;
		assert.ok(c?.type === "Comparison" && c.right.type === "StringLiteral");
		return c.right.value;
	};
	assert.equal(value(String.raw`A = "\"x\" \\ \/"`), '"x" \\ /');
	assert.equal(value(String.raw`A = "a\nb\tc"`), "a\nb\tc");
	assert.equal(value('A = "' + "\\" + 'u0043YBOZU"'), "CYBOZU"); // 文字コード 0043 は C
	assertSyntaxError(String.raw`A = "\C"`, 5);
	assertSyntaxError(String.raw`A = "\u43"`, 5);
});

test("文字列に戻すときは制御文字もエスケープする", () => {
	const q = parse('A = "x"');
	assert.ok(q.condition?.type === "Comparison" && q.condition.right.type === "StringLiteral");
	q.condition.right.value = 'a\nb"c\\';
	assert.equal(stringify(q), String.raw`A = "a\nb\"c\\"`);
	assert.equal(roundTrip(stringify(q)), stringify(q));
});

test("$ で始まる名前は $id だけ", () => {
	assert.equal(roundTrip("$id > 0"), "$id > 0");
	assert.equal(roundTrip('REL.$id in (1)'), "REL.$id in (1)");
	assertSyntaxError("$revision > 0", 0);
});

test("キーワードは小文字だけ（Kintone も大文字を受け付けない）", () => {
	assertSyntaxError("A > 5 AND A < 9");
	assertSyntaxError('A LIKE "x"');
	assertSyntaxError("order by A ASC");
	assertSyntaxError("A = today()");
	assertSyntaxError("A = 'x'");
});

test("区切りの空白は省けるし、改行・タブ・全角スペースでもよい", () => {
	assert.equal(roundTrip("(A>5)and(B<200)"), "A > 5 and B < 200");
	assert.equal(roundTrip('A in("x","y")'), 'A in ("x", "y")');
	assert.equal(roundTrip("A > 5\nand\tB < 9\u3000or C = 1"), "A > 5 and B < 9 or C = 1");
});
