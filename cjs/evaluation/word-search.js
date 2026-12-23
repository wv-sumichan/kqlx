"use strict";
// ===========================================================================
// KQLX — Kintone の like（単語検索）を手元で再現する
// ===========================================================================
// 出典: Kintone ヘルプ「キーワード入力時の注意事項」
//   https://jp.kintone.help/k/ja/id/040689#search_search_details_60
// Kintone の全文検索は、Solr で廃止されたトークナイザを Elasticsearch に移植したもの
// （https://blog.cybozu.io/entry/2021/06/16/080000）。名前は書かれていないが、挙動は Lucene の CJKTokenizer
// （NFKC_Casefold で正規化し、英数字は単語、それ以外の文字は2文字ずつの語にしてフレーズで探す）と一致する。
// 下の規則はその結果を「語」の単位で言い直したもの。
//   - 英数字は単語単位で一致する（部分一致しない）。_ # + は単語の一部
//   - 日本語などは 2文字以上なら部分一致する。1文字のキーワードは 1文字の語にだけ一致する
//   - 大文字小文字・全角半角（カナを含む）は区別しない（NFKC_Casefold。①は1、ßはss、ゼロ幅スペースは消える）
//   - ASCII 以外の数字（アラビア文字の数字など）とサロゲートペアの文字（𠮷 など）は語にならない
//   - 記号・空白・改行は語の区切り
//   - 日本語などの文字と英数字の境目でも語が切れる（「日本語Cybozu」は "cybozu" に一致する）
//   - キーワードの + は区切りになる。値の中の + は単語の一部のまま
//     例: "c++" は「c」として探すので「C++」には一致しない。"a+b" は「a+b」に一致しない
//   - 語が複数あるキーワードは、同じ並びで続く語に一致する（フレーズ検索）。
//     先頭の語は語の末尾、最後の語は語の先頭、間の語は語全体に一致する必要がある
//     例: "会社 サイボウズ" は「株式会社 サイボウズ」に一致し、「サイボウズ 株式会社」には一致しない
//     like の値は、検索窓でキーワードを二重引用符で囲んだフレーズ検索と同じ扱いになるため
//     （検索窓の「スペース区切りで AND」は like には当てはまらない）
// 語の区切り方の細部はドキュメントに無いため近似。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchesWordSearch = matchesWordSearch;
exports.tokenize = tokenize;
/** 値が like のパターンに一致するか */
function matchesWordSearch(value, pattern) {
    const keywords = keywordsOf(pattern);
    // 記号だけ・空白だけなど、語が残らないキーワードはどれにも一致しない
    if (keywords.length === 0)
        return false;
    // 語は必ず値の中に部分文字列として現れるので、含まれなければ語に分けずに不一致と決められる（速くするため）
    const normalized = normalize(value);
    if (!keywords.every(k => normalized.includes(k.value)))
        return false;
    const tokens = tokenize(normalized);
    if (keywords.length === 1)
        return tokens.some(t => tokenMatches(t, keywords[0], "whole"));
    const last = keywords.length - 1;
    for (let start = 0; start + last < tokens.length; start++) {
        const ok = keywords.every((k, i) => tokenMatches(tokens[start + i], k, i === 0 ? "end" : i === last ? "start" : "exact"));
        if (ok)
            return true;
    }
    return false;
}
/**
 * 語1つの一致。英数字の単語は常に語全体で比べる。日本語などは、2文字以上なら where の位置で一致すればよい
 * （whole … 語の中のどこか、end … 語の末尾、start … 語の先頭、exact … 語全体）。
 */
function tokenMatches(token, keyword, where) {
    if (token.kind !== keyword.kind)
        return false;
    if (keyword.kind === "word" || keyword.value.length < 2 || where === "exact")
        return token.value === keyword.value;
    switch (where) {
        case "whole": return token.value.includes(keyword.value);
        case "end": return token.value.endsWith(keyword.value);
        case "start": return token.value.startsWith(keyword.value);
    }
}
/** NFKC と小文字化だけでは NFKC_Casefold にならない文字（ß → ss、ς → σ、見えない文字は消す） */
const CASEFOLD_EXTRA = /[ßς\p{Default_Ignorable_Code_Point}]/u;
const CASEFOLD_EXTRA_ALL = new RegExp(CASEFOLD_EXTRA.source, "gu");
/**
 * Unicode の NFKC_Casefold に近い正規化（Kintone と同じ）。
 * 全角英数字を半角に、半角カナを全角に、①を1に、大文字を小文字にそろえ、ソフトハイフンやゼロ幅スペースを取り除く。
 */
function normalize(s) {
    const n = s.normalize("NFKC").toLowerCase();
    if (!CASEFOLD_EXTRA.test(n))
        return n;
    return n.replace(CASEFOLD_EXTRA_ALL, c => (c === "ß" ? "ss" : c === "ς" ? "σ" : ""));
}
/** パターンを語に分けたもの。同じパターンでレコードの数だけ呼ばれるので覚えておく */
const keywordCache = new Map();
function keywordsOf(pattern) {
    let keywords = keywordCache.get(pattern);
    if (!keywords) {
        if (keywordCache.size >= 100)
            keywordCache.clear();
        keywords = tokenize(normalize(pattern).replaceAll("+", " ")); // キーワードの + は区切り（Kintone と同じ）
        keywordCache.set(pattern, keywords);
    }
    return keywords;
}
/**
 * 英数字の単語と、日本語などの文字の並びに分ける。記号・空白は区切りとして捨てる。
 * 正規化（小文字化）した文字列に使う。1文字ずつ見て分ける（正規表現より速いため）。
 *   - a-z 0-9 _ # + が続く部分は英数字の単語
 *   - ASCII 以外の文字（\p{L}）が続く部分は日本語などの並び。数字（アラビア文字の数字など）は含めない
 *   - サロゲートペアの文字（𠮷 など）は区切り
 * Lucene の CJKTokenizer（文字を UTF-16 の1単位ずつ見る）と同じ分け方。
 */
function tokenize(s) {
    const tokens = [];
    let pos = 0;
    while (pos < s.length) {
        const start = pos;
        const c = s.codePointAt(pos);
        if (isWordChar(c)) {
            while (pos < s.length && isWordChar(s.charCodeAt(pos)))
                pos++;
            tokens.push({ kind: "word", value: s.slice(start, pos) });
        }
        else if (isTextChar(c)) {
            for (let cp = c; pos < s.length && isTextChar(cp = s.codePointAt(pos)); pos += cp > 0xffff ? 2 : 1)
                ;
            tokens.push({ kind: "text", value: s.slice(start, pos) });
        }
        else {
            pos += c > 0xffff ? 2 : 1;
        }
    }
    return tokens;
}
/** a-z 0-9 _ # + */
function isWordChar(c) {
    return (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 35 || c === 43;
}
const LETTER = /\p{L}/u;
/** 文字かどうかを覚えておく表（0 … まだ調べていない、1 … 文字、2 … 文字でない）。Map より速いので配列にする */
const letterTable = new Uint8Array(0x10000);
/** ASCII 以外で、サロゲートペアでもない Unicode の文字（\p{L}） */
function isTextChar(c) {
    if (c < 128 || c > 0xffff)
        return false;
    let known = letterTable[c];
    if (known === 0) {
        known = LETTER.test(String.fromCharCode(c)) ? 1 : 2;
        letterTable[c] = known;
    }
    return known === 1;
}
//# sourceMappingURL=word-search.js.map