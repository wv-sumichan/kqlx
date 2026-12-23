import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesWordSearch, tokenize } from "./word-search.ts";

/**
 * 正規表現での分け方（英数字の単語 / ASCII 以外の文字の並び。サロゲートペアの文字は区切り）。
 * tokenize() はこれと同じ結果になる必要がある
 */
function tokenizeByRegex(s: string) {
	const bmpOnly = [...s].map(ch => (ch.length > 1 ? " " : ch)).join("");
	return [...bmpOnly.matchAll(/[a-z0-9_#+]+|[\p{L}--\p{ASCII}]+/gv)].map(m => ({
		kind: /^[a-z0-9_#+]/.test(m[0]) ? "word" : "text",
		value: m[0],
	}));
}

test("語の分け方は正規表現での分け方と同じ", () => {
	// 英数字・記号・ひらがな・カタカナ・漢字・全角・結合文字・サロゲートペア（𠮷）・絵文字・改行など
	const chars = [..."abcxyz0189_#+-./ 　\n\t、。「」あいうアイウｱｲｳ日本語東京ＡＢＣ１２３éǘ𠮷😀ⅣⅫ①"];
	let seed = 7;
	const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
	for (let i = 0; i < 2000; i++) {
		const s = Array.from({ length: 1 + Math.floor(rand() * 20) }, () => chars[Math.floor(rand() * chars.length)]).join("");
		assert.deepEqual(tokenize(s), tokenizeByRegex(s), JSON.stringify(s));
	}
});

test("日本語などの文字と英数字の境目で語が切れる", () => {
	assert.equal(matchesWordSearch("日本語Cybozu!API連携", "cybozu"), true);
	assert.equal(matchesWordSearch("人々node.js", "node"), true);
	assert.equal(matchesWordSearch("ガルーン１２３", "123"), true);
	assert.equal(matchesWordSearch("連携kintone", "kintone"), true);
	assert.equal(matchesWordSearch("連携kintone", "連携kintone"), true);
	assert.equal(matchesWordSearch("連携 kintone", "連携kintone"), true);
});

test("キーワードの + は区切り、値の + は単語の一部", () => {
	assert.equal(matchesWordSearch("C++", "c++"), false);
	assert.equal(matchesWordSearch("c lang", "c++"), true);
	assert.equal(matchesWordSearch("a+b x", "a"), false);
	assert.equal(matchesWordSearch("a+b x", "a+b"), false);
	assert.equal(matchesWordSearch("a/b", "a+b"), true);
	assert.equal(matchesWordSearch("C#", "c#"), true);
});

test("正規化は NFKC_Casefold と同じ", () => {
	const ch = (n: number) => String.fromCharCode(n);
	assert.equal(matchesWordSearch("①番", "1番"), true);
	assert.equal(matchesWordSearch("Ⅳ世", "iv"), true);
	assert.equal(matchesWordSearch("Ärger", "ärger"), true);
	assert.equal(matchesWordSearch("Straße", "strasse"), true);
	assert.equal(matchesWordSearch("Straße", "stra"), false);
	assert.equal(matchesWordSearch("ΣΟΦΟΣ", "σοφοσ"), true);
	assert.equal(matchesWordSearch("kin" + ch(0xad) + "tone", "kintone"), true); // ソフトハイフン
	assert.equal(matchesWordSearch("abc" + ch(0x200b) + "def", "abcdef"), true); // ゼロ幅スペース
});

test("ASCII 以外の数字とサロゲートペアの文字は語にならない", () => {
	assert.equal(matchesWordSearch("𠮷野家", "野家"), true);
	assert.equal(matchesWordSearch("𠮷野家", "𠮷野家"), true);
	assert.equal(matchesWordSearch("𠮷野家", "𠮷野"), false);
	assert.equal(matchesWordSearch("𠮷野家", "𠮷"), false);
	assert.equal(matchesWordSearch("٣٤ arabic", "٣٤"), false);
});

test("語が残らないキーワード（記号だけ・空白だけ）はどれにも一致しない", () => {
	assert.equal(matchesWordSearch("abc", " "), false);
	assert.equal(matchesWordSearch("abc !!", "!!"), false);
	assert.equal(matchesWordSearch("C++", "+"), false);
});

test("キーワードが部分文字列として含まれなくても、正規化した後で含まれれば一致する", () => {
	assert.equal(matchesWordSearch("ＣＹＢＯＺＵ kintone", "cybozu"), true);
	assert.equal(matchesWordSearch("ﾃｽﾄです", "テスト"), true);
	assert.equal(matchesWordSearch("kintone", "cybozu"), false);
});
