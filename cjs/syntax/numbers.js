"use strict";
// ===========================================================================
// KQLX — 数値と文字列の変換
// ===========================================================================
// クエリの数値には指数の書き方（1e-7）が無い。また JavaScript の数値は 16桁を超えると端数が丸められる。
// Kintone に渡すクエリで値が変わらないよう、ここでそろえる。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.numberToText = numberToText;
exports.losesPrecision = losesPrecision;
/** 数値を、指数を使わない書き方にする（1e-7 → 0.0000001） */
function numberToText(value) {
    const text = String(value);
    const match = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
    if (!match)
        return text;
    const [, sign, head, fraction = "", exponent] = match;
    const digits = head + fraction;
    const point = 1 + Number(exponent); // 小数点の位置（digits の先頭から数える）
    if (point <= 0)
        return `${sign}0.${"0".repeat(-point)}${digits}`;
    return sign + digits.padEnd(point, "0");
}
/** 数字の文字列を数値にすると値が変わる（桁が落ちる）か */
function losesPrecision(text) {
    return canonical(numberToText(Number(text))) !== canonical(text);
}
/** 前後の余分な 0 を除いた形。"007.50" と "7.5" を同じとみなすため */
function canonical(text) {
    const trimmed = text.trim().replace(/^(-?)0+(?=\d)/, "$1");
    const short = trimmed.includes(".") ? trimmed.replace(/\.?0+$/, "") : trimmed;
    return short === "-0" ? "0" : short;
}
//# sourceMappingURL=numbers.js.map