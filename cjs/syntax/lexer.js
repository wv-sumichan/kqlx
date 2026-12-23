"use strict";
// ===========================================================================
// KQLX — 字句解析
// ===========================================================================
// クエリ文字列をトークンに分ける。キーワード（and / or など）は IDENT として返し、
// 構文解析側で値を見て区別する（フィールドコードと同じ文字で書けるため）。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.tokenize = tokenize;
const errors_ts_1 = require("../errors.js");
const PUNCTUATION = {
    "(": "LPAREN", ")": "RPAREN", ",": "COMMA", ".": "DOT", "@": "AT", ":": "COLON",
    "=": "EQ", ">": "GT", "<": "LT",
};
const TWO_CHAR_OPERATORS = {
    "!=": "NEQ", ">=": "GTE", "<=": "LTE",
};
/** 区切りとして読み飛ばす文字。全角スペースは日本語入力で紛れ込みやすいので含める */
const WHITESPACE = new Set([" ", "\t", "\n", "\r", "　"]);
function tokenize(src) {
    const tokens = [];
    let pos = 0;
    while (pos < src.length) {
        const ch = src[pos];
        if (WHITESPACE.has(ch)) {
            pos++;
            continue;
        }
        const start = pos;
        const two = src.slice(pos, pos + 2);
        if (Object.hasOwn(TWO_CHAR_OPERATORS, two)) {
            tokens.push({ kind: TWO_CHAR_OPERATORS[two], value: two, start, end: pos + 2 });
            pos += 2;
        }
        else if (Object.hasOwn(PUNCTUATION, ch)) {
            tokens.push({ kind: PUNCTUATION[ch], value: ch, start, end: pos + 1 });
            pos += 1;
        }
        else if (ch === '"') {
            pos = readString(src, pos, tokens);
        }
        else if (ch === "-" || isDigit(ch)) {
            pos = readNumber(src, pos, tokens);
        }
        else if (ch === "$" || isFieldCodeHead(ch)) {
            pos = readIdent(src, pos, tokens);
        }
        else {
            throw new errors_ts_1.KqlxError("SYNTAX_ERROR", `使えない文字 '${ch}' があります`, { start, end: start + 1 });
        }
    }
    tokens.push({ kind: "EOF", value: "", start: src.length, end: src.length });
    return tokens;
}
function readString(src, start, tokens) {
    let pos = start + 1;
    let value = "";
    while (pos < src.length) {
        const ch = src[pos];
        if (ch === "\\") {
            const [decoded, length] = readEscape(src, pos);
            value += decoded;
            pos += length;
            continue;
        }
        if (ch === '"') {
            tokens.push({ kind: "STRING", value, start, end: pos + 1 });
            return pos + 1;
        }
        value += ch;
        pos++;
    }
    throw new errors_ts_1.KqlxError("SYNTAX_ERROR", "文字列が閉じられていません", { start, end: src.length });
}
/** 文字列の中で使えるエスケープ。JSON と同じ */
const ESCAPES = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
/** \ から始まるエスケープを読み、[文字, 読んだ長さ] を返す */
function readEscape(src, pos) {
    const esc = src[pos + 1];
    if (esc !== undefined && Object.hasOwn(ESCAPES, esc))
        return [ESCAPES[esc], 2];
    const hex = /^u([0-9a-fA-F]{4})/.exec(src.slice(pos + 1));
    if (hex)
        return [String.fromCharCode(parseInt(hex[1], 16)), 6];
    throw new errors_ts_1.KqlxError("SYNTAX_ERROR", '文字列の中で使えるエスケープは \\" \\\\ \\/ \\b \\f \\n \\r \\t \\uXXXX だけです', { start: pos, end: pos + 2 });
}
function readNumber(src, start, tokens) {
    // 引用符なしの時刻は Kintone が受け付けない。`09` `:30` と分けるより、ここで知らせる
    const time = /^\d{2}:\d{2}(?!\d)/.exec(src.slice(start));
    if (time) {
        throw new errors_ts_1.KqlxError("SYNTAX_ERROR", `時刻は引用符で囲んで "${time[0]}" と書きます`, { start, end: start + 5 });
    }
    const num = /^-?\d+(\.\d+)?/.exec(src.slice(start));
    if (!num) {
        throw new errors_ts_1.KqlxError("SYNTAX_ERROR", "'-' の後に数字がありません", { start, end: start + 1 });
    }
    const end = start + num[0].length;
    tokens.push({ kind: "NUMBER", value: num[0], start, end });
    return end;
}
function readIdent(src, start, tokens) {
    let pos = start;
    if (src[pos] === "$")
        pos++;
    while (pos < src.length && isFieldCodeChar(src[pos]))
        pos++;
    const value = src.slice(start, pos);
    // $ で始まる名前は $id だけ（$revision は Kintone が受け付けない）
    if (value.startsWith("$") && value !== "$id") {
        throw new errors_ts_1.KqlxError("SYNTAX_ERROR", `$ で始まる名前は $id だけが使えます（'${value}' があります）`, { start, end: pos });
    }
    tokens.push({ kind: "IDENT", value, start, end: pos });
    return pos;
}
// ---------------------------------------------------------------------------
// フィールドコードに使える文字（kql.bnf の終端記号と対応）
// ---------------------------------------------------------------------------
function isDigit(ch) {
    return ch >= "0" && ch <= "9";
}
function inRange(ch, ...ranges) {
    const c = ch.codePointAt(0) ?? -1;
    return ranges.some(([lo, hi]) => c >= lo && c <= hi);
}
/** フィールドコードの先頭に使える文字 */
function isFieldCodeHead(ch) {
    return /[A-Za-z_]/.test(ch) ||
        inRange(ch, [0xFF21, 0xFF3A], [0xFF41, 0xFF5A], // 全角英字
        [0xFF3F, 0xFF3F], // 全角アンダースコア
        [0x3041, 0x3096], [0x309D, 0x309F], // ひらがな
        [0x30A1, 0x30FF], // 全角カタカナ（中点・長音符を含む）
        [0xFF65, 0xFF9F], // 半角カタカナ
        [0x4E00, 0x9FFF], [0x3400, 0x4DBF], [0xF900, 0xFAFF], // 漢字
        [0x3005, 0x3007]);
}
/** フィールドコードの2文字目以降に使える文字 */
function isFieldCodeChar(ch) {
    return isFieldCodeHead(ch) || isDigit(ch) ||
        inRange(ch, [0xFF10, 0xFF19], // 全角数字
        [0xFF04, 0xFF04], [0xFFE0, 0xFFE6]);
}
//# sourceMappingURL=lexer.js.map