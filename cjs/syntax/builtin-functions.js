"use strict";
// ===========================================================================
// KQLX — Kintone の関数の文法（名前と引数）
// ===========================================================================
// 出典: Kintone ドキュメント「クエリの書き方」の関数一覧
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.DAYS_OF_WEEK = void 0;
exports.isBuiltinFunctionName = isBuiltinFunctionName;
exports.checkBuiltinArgs = checkBuiltinArgs;
exports.DAYS_OF_WEEK = [
    "SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY",
];
const PERIOD_UNITS = ["DAYS", "WEEKS", "MONTHS", "YEARS"];
const ARG_RULES = {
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
function isBuiltinFunctionName(name) {
    return Object.hasOwn(ARG_RULES, name);
}
/** 引数が決まりどおりなら null、誤りがあればその説明を返す */
function checkBuiltinArgs(call) {
    const { name, args } = call;
    const [a, b] = args;
    const isKeyword = (arg, list) => arg?.type === "KeywordArg" && list.includes(arg.value);
    switch (ARG_RULES[name]) {
        case "none":
            return args.length === 0 ? null : `${name}() は引数を取りません`;
        case "weekday":
            if (args.length === 0)
                return null;
            return args.length === 1 && isKeyword(a, exports.DAYS_OF_WEEK)
                ? null
                : `${name}() の引数は曜日（${exports.DAYS_OF_WEEK.join(" / ")}）を1つだけ指定できます`;
        case "monthDay":
            if (args.length === 0)
                return null;
            if (args.length === 1 && isKeyword(a, ["LAST"]))
                return null;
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
//# sourceMappingURL=builtin-functions.js.map