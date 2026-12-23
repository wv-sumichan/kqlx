import { test } from "node:test";
import assert from "node:assert/strict";
import { filter, match, parse, stringify, toPrefilter, toKintoneQuery, defineFunction, Kqlx, KqlxError, type Context, type FieldTypes } from "./index.ts";

// 2026-10-21（水）10:00（実行環境のタイムゾーン）
const now = new Date(2026, 9, 21, 10, 0);

/** REST API の形のレコードを作る */
function rec(id: number, fields: Record<string, { type: string; value: unknown }>) {
	return { $id: { type: "__ID__", value: String(id) }, ...fields };
}
const ids = (records: Array<{ $id: { value: string } }>) => records.map(r => Number(r.$id.value));

// ---------------------------------------------------------------------------
// Kintone の判定に合わせる
// ---------------------------------------------------------------------------

test("数値フィールドは文字列で届いても数値として比べる", () => {
	const records = [
		rec(1, { PRICE: { type: "NUMBER", value: "100" } }),
		rec(2, { PRICE: { type: "NUMBER", value: "9" } }),
		rec(3, { PRICE: { type: "NUMBER", value: "" } }),
	];
	assert.deepEqual(ids(filter("PRICE > 20", records)), [1]);
	assert.deepEqual(ids(filter("$id >= 2", records)), [2, 3]);
});

test("空の値はどの値よりも小さいとみなす", () => {
	const records = [
		rec(1, { PRICE: { type: "NUMBER", value: "-5" } }),
		rec(2, { PRICE: { type: "NUMBER", value: "" } }),
		rec(3, { PRICE: { type: "NUMBER", value: "" } }),
		rec(4, { PRICE: { type: "NUMBER", value: "100" } }),
	];
	assert.deepEqual(ids(filter("PRICE < -100", records)), [2, 3]);
	assert.deepEqual(ids(filter("PRICE > -100", records)), [1, 4]);
	assert.deepEqual(ids(filter('PRICE = ""', records)), [2, 3]);
	// 並び替えでも先頭（降順なら末尾）。値が同じものは $id の降順
	assert.deepEqual(ids(filter("order by PRICE asc", records)), [3, 2, 1, 4]);
	assert.deepEqual(ids(filter("order by PRICE desc", records)), [4, 1, 3, 2]);
});

test("日付の関数は期間として比べる", () => {
	const ctx = { now };
	const day = (id: number, value: string) => rec(id, { D: { type: "DATE", value } });
	const records = [day(1, "2026-10-18"), day(2, "2026-10-21"), day(3, "2026-10-24"), day(4, "2026-10-25"), day(5, "2026-09-30")];

	assert.deepEqual(ids(filter("D = THIS_WEEK()", records, ctx)), [1, 2, 3]);       // 日曜〜土曜
	assert.deepEqual(ids(filter("D = THIS_WEEK(SATURDAY)", records, ctx)), [3]);
	assert.deepEqual(ids(filter("D = THIS_MONTH()", records, ctx)), [1, 2, 3, 4]);
	assert.deepEqual(ids(filter("D = LAST_MONTH(LAST)", records, ctx)), [5]);
	assert.deepEqual(ids(filter("D < TODAY()", records, ctx)), [1, 5]);
	assert.deepEqual(ids(filter("D <= TODAY()", records, ctx)), [1, 2, 5]);
	assert.deepEqual(ids(filter("D = FROM_TODAY(4, DAYS)", records, ctx)), [4]);
	assert.deepEqual(ids(filter("D = THIS_YEAR()", records, ctx)), [1, 2, 3, 4, 5]);
});

test("日時フィールドと TODAY() / NOW() を比べられる", () => {
	const at = (id: number, d: Date) => rec(id, { DT: { type: "DATETIME", value: d.toISOString() } });
	const records = [at(1, new Date(2026, 9, 21, 0, 30)), at(2, new Date(2026, 9, 20, 23, 59)), at(3, new Date(2026, 9, 21, 10, 0))];
	assert.deepEqual(ids(filter("DT = TODAY()", records, { now })), [1, 3]);
	assert.deepEqual(ids(filter("DT < NOW()", records, { now })), [1, 2]);
	assert.deepEqual(ids(filter("DT = NOW()", records, { now })), [3]);
});

test("存在しない日付は翌月に繰り越す（Kintone のドキュメントの例）", () => {
	// 11月に THIS_MONTH(31) → 12月1日
	const nov = new Date(2026, 10, 10);
	const records = [rec(1, { D: { type: "DATE", value: "2026-12-01" } })];
	assert.equal(filter("D = THIS_MONTH(31)", records, { now: nov }).length, 1);
});

test("ユーザー選択・チェックボックスは in でいずれかが一致すれば真", () => {
	const records = [
		rec(1, { U: { type: "USER_SELECT", value: [{ code: "sato", name: "佐藤" }, { code: "suzuki", name: "鈴木" }] } }),
		rec(2, { U: { type: "USER_SELECT", value: [] } }),
	];
	assert.deepEqual(ids(filter('U in ("suzuki")', records)), [1]);
	assert.deepEqual(ids(filter('U in ("")', records)), [2]); // 未選択
	assert.deepEqual(ids(filter("U in (LOGINUSER())", records, { loginUser: "sato" })), [1]);
});

test("LOGINUSER() はコンテキストが無ければ手元では判定できない", () => {
	assert.throws(() => filter("U in (LOGINUSER())", [rec(1, {})]), (e: unknown) => e instanceof KqlxError && e.code === "NOT_EVALUABLE");
});

test("優先する組織が無いときは PRIMARY_ORGANIZATION() の条件を無視する", () => {
	const records = [rec(1, { O: { type: "ORGANIZATION_SELECT", value: [{ code: "dev", name: "開発" }] } })];
	assert.equal(filter("O in (PRIMARY_ORGANIZATION())", records, { primaryOrganization: null }).length, 1);
	assert.equal(filter("O in (PRIMARY_ORGANIZATION())", records, { primaryOrganization: "sales" }).length, 0);
});

test("テーブル内のフィールドはフィールドコードだけで書き、条件全体を満たす行が1つでもあれば真", () => {
	const row = (item: string, qty: string) => ({
		id: "1",
		value: { ITEM: { type: "SINGLE_LINE_TEXT", value: item }, QTY: { type: "NUMBER", value: qty } },
	});
	const records = [
		rec(1, { TABLE: { type: "SUBTABLE", value: [row("りんご", "1"), row("みかん", "5")] }, N: { type: "NUMBER", value: "10" } }),
		rec(2, { TABLE: { type: "SUBTABLE", value: [row("ぶどう", "10")] }, N: { type: "NUMBER", value: "0" } }),
		rec(3, { TABLE: { type: "SUBTABLE", value: [] }, N: { type: "NUMBER", value: "10" } }),
	];
	assert.deepEqual(ids(filter('ITEM in ("みかん")', records)), [1]);
	assert.deepEqual(ids(filter('ITEM like "ぶど"', records)), [2]);
	// 否定は「一致しない行がある」。行が無いレコードは否定でも一致しない
	assert.deepEqual(ids(filter('ITEM not in ("みかん")', records)), [1, 2]);
	// 同じテーブルの条件は同じ行で満たす必要がある
	assert.deepEqual(ids(filter('ITEM in ("りんご") and QTY in (5)', records)), []);
	assert.deepEqual(ids(filter('ITEM in ("みかん") and QTY in (5)', records)), [1]);
	// テーブル以外の条件は行が無くても判定する
	assert.deepEqual(ids(filter('N > 5 or ITEM in ("ぶどう")', records)), [1, 2, 3]);
});

test("is empty は空白・改行・タブだけの文字列も空とみなす", () => {
	const records = [
		rec(1, { M: { type: "MULTI_LINE_TEXT", value: " \n\t" } }),
		rec(2, { M: { type: "MULTI_LINE_TEXT", value: "本文" } }),
		rec(3, { F: { type: "FILE", value: [] } }),
	];
	assert.deepEqual(ids(filter("M is empty", records)), [1, 3]);
	assert.deepEqual(ids(filter("M is not empty", records)), [2]);
});

test("関連レコードのフィールドは手元では判定できない", () => {
	assert.throws(() => filter('Company.Name in ("x")', [rec(1, {})]), (e: unknown) => e instanceof KqlxError && e.code === "NOT_EVALUABLE");
});

test("値だけの平らなレコードは、fields で型を渡せば判定できる", () => {
	const records = [{ A: 3, B: "x" }, { A: 10, B: "y" }];
	const fields: FieldTypes = { A: { type: "NUMBER" }, B: { type: "SINGLE_LINE_TEXT" } };
	assert.deepEqual(filter('A > 5 or B = "x"', records, { fields }), records);
});

test("型の分からない値は、既定では文字列（1行）とみなす（使えない演算子はエラー）", () => {
	const records = [{ A: 3, B: "x" }, { A: 10, B: "y" }];
	assert.throws(() => filter('A > 5 or B = "x"', records), (e: unknown) => e instanceof KqlxError && e.code === "INVALID_OPERATOR");
	// type の無い { value } の形も、型の無い値と同じ
	assert.throws(() => filter("A > 5", [{ A: { value: 100 } }]), (e: unknown) => e instanceof KqlxError && e.code === "INVALID_OPERATOR");
	assert.deepEqual(filter('A = 10 or B = "x"', records), records); // = は文字列（1行）にも使える
	// unknownType: "infer" なら見た目で比べ、演算子は確かめない
	assert.deepEqual(new Kqlx({ unknownType: "infer" }).filter('A > 5 or B = "x"', records), records);
});

// ---------------------------------------------------------------------------
// KQLX 拡張
// ---------------------------------------------------------------------------

test("フィールド同士を比べられる", () => {
	const records = [
		rec(1, { CURRENT: { type: "NUMBER", value: "120" }, LIMIT: { type: "NUMBER", value: "100" } }),
		rec(2, { CURRENT: { type: "NUMBER", value: "80" }, LIMIT: { type: "NUMBER", value: "100" } }),
	];
	assert.deepEqual(ids(filter("CURRENT > LIMIT", records)), [1]);
});

test(":変数 は外から渡した値で、判定中のレコードとは関係しない", () => {
	const opened = { A: { type: "NUMBER", value: "50" }, U: { type: "USER_SELECT", value: [{ code: "sato" }, { code: "kato" }] } };
	const records = [rec(1, { A: { type: "NUMBER", value: "10" } }), rec(2, { A: { type: "NUMBER", value: "90" } })];
	const ctx: Context = { variables: { RECORD: opened } };
	assert.deepEqual(ids(filter("A < :RECORD.A", records, ctx)), [1]);
	assert.deepEqual(ids(filter(":RECORD.A < A", records, ctx)), [2]); // 左右を入れ替えて判定する
	assert.equal(toKintoneQuery(":RECORD.A < A", ctx), "A > 50");
	assert.equal(toKintoneQuery("作成者 in (:RECORD.U)", ctx), '作成者 in ("sato", "kato")');
});

test("コンテキストに無い :変数 はエラー", () => {
	assert.throws(() => filter("A = :NOPE", []), (e: unknown) => e instanceof KqlxError && e.code === "UNKNOWN_VARIABLE");
	assert.throws(() => filter("A = :RECORD.B", [], { variables: { RECORD: {} } }), (e: unknown) => e instanceof KqlxError && e.code === "INVALID_VALUE");
});

const functions = {
	ADD_DAYS: defineFunction({
		params: [{ name: "date", type: "string" }, { name: "days", type: "number" }],
		impl: (date, days) => {
			const [y, m, d] = String(date).split("-").map(Number);
			const r = new Date(y, m - 1, d + Number(days));
			return `${r.getFullYear()}-${String(r.getMonth() + 1).padStart(2, "0")}-${String(r.getDate()).padStart(2, "0")}`;
		},
	}),
};

test("値だけの :関数 はその場で計算して Kintone に渡せる", () => {
	assert.equal(toKintoneQuery('D > :ADD_DAYS("2026-10-01", 3)', { functions }), 'D > "2026-10-04"');
	assert.equal(toKintoneQuery("D > :ADD_DAYS(TODAY(), 1)", { functions, now }), 'D > "2026-10-22"');
});

test("フィールドを引数に取る :関数 はレコードごとに計算する", () => {
	const records = [
		rec(1, { START: { type: "DATE", value: "2026-10-01" }, END: { type: "DATE", value: "2026-10-03" } }),
		rec(2, { START: { type: "DATE", value: "2026-10-01" }, END: { type: "DATE", value: "2026-10-10" } }),
	];
	assert.deepEqual(ids(filter("END > :ADD_DAYS(START, 5)", records, { functions })), [2]);
	assert.throws(() => toKintoneQuery("END > :ADD_DAYS(START, 5)", { functions }), (e: unknown) => e instanceof KqlxError && e.code === "NOT_PUSHABLE");
});

test("コンテキスト関数の引数の数・型を確かめる", () => {
	assert.throws(() => toKintoneQuery('D > :ADD_DAYS("2026-10-01")', { functions }), /引数は2個/);
	assert.throws(() => toKintoneQuery('D > :ADD_DAYS("2026-10-01", "x")', { functions }), /数値/);
});

// ---------------------------------------------------------------------------
// 取得してから絞る流れ
// ---------------------------------------------------------------------------

test("toPrefilter は Kintone で絞れる条件だけを、必ず広くなる形で返す", () => {
	assert.deepEqual(toPrefilter('Status in ("完了") and A < B order by A asc limit 10'), { query: 'Status in ("完了")', fields: ["$id", "Status", "A", "B"] });
	assert.equal(toPrefilter("(X = 1 and A < B) or Y = 2").query, "X = 1 or Y = 2");
	assert.equal(toPrefilter("A < B or Y = 2").query, ""); // or の片方が外れたら全体を外す
	assert.equal(toPrefilter("A < :R.A and B = 1", { variables: { R: { A: 5 } } }).query, 'A < 5 and B = 1');
});

test("toPrefilter の fields には $id が必ず1つ入る", () => {
	assert.deepEqual(toPrefilter("").fields, ["$id"]);
	assert.deepEqual(toPrefilter("A = 1").fields, ["$id", "A"]);
	assert.deepEqual(toPrefilter("A = 1 and $id > 5 order by $id asc").fields, ["$id", "A"]);
});

test("toPrefilter のクエリで取得したものと手元の配列で、filter の結果は同じ", () => {
	const records = [
		{ $id: 1, Status: "完了", A: 1, B: 2 },
		{ $id: 2, Status: "完了", A: 3, B: 2 },
		{ $id: 3, Status: "未対応", A: 1, B: 2 },
	];
	const src = 'Status in ("完了") and A < B';
	const fields: FieldTypes = { Status: { type: "STATUS" }, A: { type: "NUMBER" }, B: { type: "NUMBER" } };
	const prefiltered = filter(toPrefilter(src).query, records, { fields }); // Kintone での絞り込みの代わり
	assert.deepEqual(filter(src, prefiltered, { fields }), filter(src, records, { fields }));
});

test("limit / offset は手元の絞り込みの後に適用する", () => {
	const records = Array.from({ length: 10 }, (_, i) => ({ $id: i + 1, A: i, B: 5 }));
	const fields: FieldTypes = { A: { type: "NUMBER" }, B: { type: "NUMBER" } };
	assert.deepEqual(filter("A < B order by $id desc limit 2 offset 1", records, { fields }).map(r => r.$id), [4, 3]);
});

test("order by が無くても limit / offset があれば、$id の降順に並べてから切り出す（Kintone の既定の並び）", () => {
	// $id で刻む全件取得では、昇順で集まる。"9" と "10" は数値として並べる
	const records = [8, 9, 10, 11].map(id => rec(id, { A: { type: "NUMBER", value: String(id) } }));
	assert.deepEqual(ids(filter("limit 2", records)), [11, 10]);
	assert.deepEqual(ids(filter("A < 11 limit 2", records)), [10, 9]);
	assert.deepEqual(ids(filter("limit 2 offset 1", records)), [10, 9]);
	assert.deepEqual(ids(filter("offset 3", records)), [8]);
	assert.deepEqual(filter("limit 2", [{ $id: "9" }, { $id: "10" }, { $id: "8" }]).map(r => r.$id), ["10", "9"]);
	assert.deepEqual(ids(records), [8, 9, 10, 11]); // 元の配列は変えない
});

test("order by も limit / offset も無ければ、渡した配列の順のまま返す", () => {
	const records = [2, 3, 1].map(id => rec(id, {}));
	assert.deepEqual(ids(filter("$id > 0", records)), [2, 3, 1]);
	assert.deepEqual(filter("limit 2", [{ A: 1 }, { A: 2 }, { A: 3 }]), [{ A: 1 }, { A: 2 }]); // $id が無ければ limit だけでも元の順
});

test("prefiltered: true なら Kintone で判定済みの条件を判定し直さない", () => {
	const records = [{ A: 1, B: 2 }]; // 関連レコードの値は取得したレコードに入っていない
	const ctx: Context = { fields: { A: { type: "NUMBER" }, B: { type: "NUMBER" } } };
	const src = 'Company.Name in ("x") and A < B';
	assert.throws(() => filter(src, records, ctx));
	assert.equal(filter(src, records, ctx, { prefiltered: true }).length, 1);
	// or の中にある条件は、取得したレコードが満たしているとは限らないので判定し直す
	assert.throws(() => filter('Company.Name in ("x") or A < B', records, ctx, { prefiltered: true }));
});

test("toKintoneQuery は order by / limit / offset を含めてそのまま返す", () => {
	assert.equal(toKintoneQuery("A = 1 order by A desc limit 5"), "A = 1 order by A desc limit 5");
});

test("match は1件だけ判定する", () => {
	const fields: FieldTypes = { A: { type: "NUMBER" } };
	assert.equal(match("A > 1", { A: 2 }, { fields }), true);
	assert.equal(match("", { A: 2 }), true);
});

// ---------------------------------------------------------------------------
// like（Kintone の単語検索）と @contains（部分一致）
// ---------------------------------------------------------------------------

test("like は英数字を単語単位で判定する（Kintone ヘルプの例）", () => {
	const records = [{ T: "cybozu kintone2" }, { T: "cybozu_kintone" }];
	const hits = (src: string) => filter(src, records).map(r => r.T);
	assert.deepEqual(hits('T like "cybozu"'), ["cybozu kintone2"]);
	assert.deepEqual(hits('T like "kintone2"'), ["cybozu kintone2"]);
	assert.deepEqual(hits('T like "cy"'), []);
	assert.deepEqual(hits('T like "kintone"'), []);
	assert.deepEqual(hits('T like "cybozu_kintone"'), ["cybozu_kintone"]);
	assert.deepEqual(hits('T like "CYBOZU"'), ["cybozu kintone2"]); // 大文字小文字を区別しない
	assert.deepEqual(hits('T like "ｃｙｂｏｚｕ"'), ["cybozu kintone2"]); // 全角半角を区別しない
});

test("like は日本語を 2文字以上なら部分一致で判定する（Kintone ヘルプの例）", () => {
	const records = [{ T: "日本語" }, { T: "本" }];
	const hits = (src: string) => filter(src, records).map(r => r.T);
	assert.deepEqual(hits('T like "日本"'), ["日本語"]);
	assert.deepEqual(hits('T like "本語"'), ["日本語"]);
	assert.deepEqual(hits('T like "本"'), ["本"]); // 1文字のキーワードは 1文字の語にだけ一致する
	assert.deepEqual(hits('T like "ﾆﾎﾝ"'), []);
	assert.deepEqual(filter('T like "ﾃｽﾄ"', [{ T: "テスト" }]).length, 1); // カナの全角半角を区別しない
});

test("like は記号・空白を語の区切りにし、語が複数あれば同じ並びの語に一致する", () => {
	const records = [{ T: "株式会社 サイボウズ\n東京都" }, { T: "株式会社" }];
	const hits = (src: string) => filter(src, records).map(r => r.T);
	assert.equal(hits('T like "(株式会社)"').length, 2);
	assert.equal(hits('T like "株式会社 サイボウズ"').length, 1);
	assert.equal(hits('T like "サイボウズ 東京都"').length, 1); // 改行をまたいでもよい
	assert.equal(hits('T like "会社 サイボ"').length, 1);       // 先頭の語は末尾、最後の語は先頭で一致すればよい
	assert.deepEqual(hits('T like "サイボウズ 株式会社"'), []);  // 並びが違う
	assert.deepEqual(hits('T like "式会 サイボウズ"'), []);
	assert.deepEqual(hits('T like "株式会社サイボウズ"'), []);   // 空白の無いキーワードは1語
	assert.deepEqual(filter('T like "cybozu kint"', [{ T: "cybozu kintone" }]), []); // 英数字は語全体
});

test("like はリッチエディターの HTML タグを見ない", () => {
	const records = [rec(1, { RICH: { type: "RICH_TEXT", value: "<div>見積<b>依頼</b></div>" } })];
	assert.equal(filter('RICH like "div"', records).length, 0);
	assert.equal(filter('RICH like "依頼"', records).length, 1);
});

test("@contains は単純な部分一致（大文字小文字は区別しない）", () => {
	const records = [{ T: "cybozu kintone2" }, { T: "日本語" }];
	const hits = (src: string) => filter(src, records).map(r => r.T);
	assert.deepEqual(hits('T @contains "kin"'), ["cybozu kintone2"]);
	assert.deepEqual(hits('T @contains "KIN"'), ["cybozu kintone2"]);
	assert.deepEqual(hits('T @contains "本"'), ["日本語"]);
	assert.deepEqual(hits('T not @contains "本"'), ["cybozu kintone2"]);
	assert.throws(() => toKintoneQuery('T @contains "kin"'), (e: unknown) => e instanceof KqlxError && e.code === "NOT_PUSHABLE");
	assert.equal(toPrefilter('S = 1 and T @contains "kin"').query, "S = 1");
});

test("THIS_MONTH(日) などで月に無い日を指定すると翌月1日になる（Kintone のドキュメントのとおり）", () => {
	const feb = new Date(2026, 1, 10);
	const records = [rec(1, { D: { type: "DATE", value: "2026-03-01" } }), rec(2, { D: { type: "DATE", value: "2026-03-02" } })];
	assert.deepEqual(ids(filter("D = THIS_MONTH(30)", records, { now: feb })), [1]);
});

test("FROM_TODAY の MONTHS / YEARS で月に無い日になるときは月末にする", () => {
	const at = new Date(2026, 9, 30); // 10月30日
	const day = (id: number, value: string) => rec(id, { D: { type: "DATE", value } });
	const records = [day(1, "2026-02-28"), day(2, "2026-03-01"), day(3, "2026-03-02")];
	assert.deepEqual(ids(filter("D = FROM_TODAY(-8, MONTHS)", records, { now: at })), [1]);
	const leap = new Date(2028, 1, 29);
	assert.deepEqual(ids(filter("D = FROM_TODAY(-2, YEARS)", [day(1, "2026-02-28"), day(2, "2026-03-01")], { now: leap })), [1]);
});

test("日時と日付だけの文字列を比べるときは、日付を UTC の 0:00 の時点とする", () => {
	const at = (id: number, value: string) => rec(id, { DT: { type: "DATETIME", value } });
	const records = [at(1, "2026-01-15T03:00:00Z"), at(2, "2026-01-14T15:30:00Z")];
	assert.deepEqual(ids(filter('DT = "2026-01-15"', records)), []);
	assert.deepEqual(ids(filter('DT > "2026-01-15"', records)), [1]);
	assert.deepEqual(ids(filter('DT < "2026-01-16"', records)), [1, 2]);
});

test("toKintoneQuery は Kintone の上限を超える limit を NOT_PUSHABLE にする（手元の filter では上限を見ない）", () => {
	assert.equal(toKintoneQuery("A > 1 limit 500"), "A > 1 limit 500");
	assert.throws(() => toKintoneQuery("A > 1 limit 501"), (e: unknown) => e instanceof KqlxError && e.code === "NOT_PUSHABLE");
	assert.equal(filter("limit 501", [{ A: 1 }]).length, 1);
});

// ---------------------------------------------------------------------------
// 値の埋め込みと、Kintone に渡すクエリ
// ---------------------------------------------------------------------------

test("prefiltered でも、同じテーブルを使う条件は同じ行で判定し直す", () => {
	const row = (name: string, memo: string, count: string) => ({
		id: "1", value: { 品名: { type: "SINGLE_LINE_TEXT", value: name }, メモ: { type: "SINGLE_LINE_TEXT", value: memo }, 数量: { type: "NUMBER", value: count }, 下限: { type: "NUMBER", value: "5" } },
	});
	const table = (id: number, ...rows: unknown[]) => rec(id, { T: { type: "SUBTABLE", value: rows }, A: { type: "NUMBER", value: "1" } });
	const records = [
		table(1, row("りんご", "青", "1"), row("みかん", "赤い", "9")), // 別々の行で満たす
		table(2, row("りんご", "赤い", "9")),                           // 同じ行で満たす
	];
	for (const src of ['品名 in ("りんご") and メモ @contains "赤"', '品名 in ("りんご") and 数量 > 下限']) {
		assert.deepEqual(ids(filter(src, records, {}, { prefiltered: true })), [2]);
	}
	// テーブルを共有しない条件は、これまでどおり判定し直さない（A = 2 は Kintone で判定済みとみなす）
	assert.deepEqual(ids(filter('A = 2 and メモ @contains "赤"', records, {}, { prefiltered: true })), [1, 2]);
});

test("未選択（空の配列）の値は、in の中で未選択として扱う", () => {
	const none = { type: "USER_SELECT", value: [] };
	const ctx = { variables: { R: { U: none } } };
	assert.equal(toKintoneQuery("U in (:R.U)", ctx), 'U in ("")');
	assert.equal(filter("U in (:R.U)", [{ U: none }, { U: { type: "USER_SELECT", value: [{ code: "sato", name: "佐藤" }] } }], ctx).length, 1);
});

test("数値を文字列に戻すとき、桁を落とさず、指数の書き方にしない", () => {
	for (const src of ["A = 12345678901234567890", "A = 0.0000001", "A = -0.00000012", "A = 1000000000000000000000", "A = 9007199254740993", "A = -1.5", "A = 0"]) {
		assert.equal(stringify(parse(src)), src);
		assert.equal(toKintoneQuery(src), src);
	}
	const big = { type: "NUMBER", value: "12345678901234567890" };
	assert.equal(toKintoneQuery("A = :R.A", { variables: { R: { A: big } } }), 'A = "12345678901234567890"');
	assert.equal(toKintoneQuery("A = :X", { variables: { X: 1e-7 } }), "A = 0.0000001");
	for (const value of [NaN, Infinity]) {
		assert.throws(() => toKintoneQuery("A < :X", { variables: { X: value } }), (e: unknown) => e instanceof KqlxError && e.code === "INVALID_VALUE");
	}
});

test("フィールドコードに 々 〆 〇 を使える", () => {
	for (const src of ['佐々木 = "x"', '締〆日 = "x"', '〇印 = "x"']) assert.equal(stringify(parse(src)), src);
});
