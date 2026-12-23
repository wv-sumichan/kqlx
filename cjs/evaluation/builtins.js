"use strict";
// ===========================================================================
// KQLX — Kintone の関数を手元で計算する
// ===========================================================================
// 日付の関数は「期間」を返す。`作成日時 = THIS_WEEK()` は「今週のどこか」の意味になるため。
// 日付の境界は実行環境のタイムゾーンで決める（Kintone はユーザーのタイムゾーン設定）。
// 週は日曜日始まりとする。
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.IGNORED = void 0;
exports.evalBuiltin = evalBuiltin;
exports.builtinAsArg = builtinAsArg;
exports.dayPeriod = dayPeriod;
const errors_ts_1 = require("../errors.js");
const builtin_functions_ts_1 = require("../syntax/builtin-functions.js");
/** `PRIMARY_ORGANIZATION()` で優先する組織が無いとき。Kintone ではその条件を無視する */
exports.IGNORED = Symbol("kqlx.ignoredCondition");
function evalBuiltin(call, ctx) {
    const now = ctx.now ?? new Date();
    const today = startOfDay(now);
    const [arg] = call.args;
    switch (call.name) {
        case "LOGINUSER":
            if (ctx.loginUser === undefined)
                throw needsContext(call, "loginUser");
            return ctx.loginUser;
        case "PRIMARY_ORGANIZATION":
            if (ctx.primaryOrganization === undefined)
                throw needsContext(call, "primaryOrganization");
            return ctx.primaryOrganization ?? exports.IGNORED;
        case "NOW": {
            const minute = Math.floor(now.getTime() / 60_000) * 60_000;
            return { kind: "period", start: minute, end: minute + 60_000, point: true };
        }
        case "TODAY": return dayPeriod(today);
        case "YESTERDAY": return dayPeriod(addDays(today, -1));
        case "TOMORROW": return dayPeriod(addDays(today, 1));
        case "FROM_TODAY": {
            const [n, unit] = call.args;
            const amount = n.type === "NumberLiteral" ? n.value : 0;
            switch (unit.value) {
                case "WEEKS": return dayPeriod(addDays(today, amount * 7));
                case "MONTHS": return dayPeriod(clampedDate(today.getFullYear(), today.getMonth() + amount, today.getDate()));
                case "YEARS": return dayPeriod(clampedDate(today.getFullYear() + amount, today.getMonth(), today.getDate()));
                default: return dayPeriod(addDays(today, amount));
            }
        }
        case "THIS_WEEK": return weekPeriod(today, 0, arg);
        case "LAST_WEEK": return weekPeriod(today, -1, arg);
        case "NEXT_WEEK": return weekPeriod(today, 1, arg);
        case "THIS_MONTH": return monthPeriod(today, 0, arg);
        case "LAST_MONTH": return monthPeriod(today, -1, arg);
        case "NEXT_MONTH": return monthPeriod(today, 1, arg);
        case "THIS_YEAR": return yearPeriod(today, 0);
        case "LAST_YEAR": return yearPeriod(today, -1);
        case "NEXT_YEAR": return yearPeriod(today, 1);
    }
}
/**
 * コンテキスト関数の引数に Kintone の関数が書かれたときに渡す値。
 * 日付の期間は開始日（YYYY-MM-DD）、NOW() は日時（ISO 形式）にする。
 */
function builtinAsArg(call, ctx) {
    const value = evalBuiltin(call, ctx);
    if (value === exports.IGNORED)
        return null;
    if (typeof value === "string")
        return value;
    if (call.name === "NOW")
        return new Date(value.start).toISOString();
    return formatDate(new Date(value.start));
}
// ---------------------------------------------------------------------------
// 期間の計算
// ---------------------------------------------------------------------------
function weekPeriod(today, offsetWeeks, weekday) {
    const sunday = addDays(today, offsetWeeks * 7 - today.getDay());
    if (weekday?.type === "KeywordArg") {
        return dayPeriod(addDays(sunday, builtin_functions_ts_1.DAYS_OF_WEEK.indexOf(weekday.value)));
    }
    return { kind: "period", start: sunday.getTime(), end: addDays(sunday, 7).getTime() };
}
/** 存在しない日付（11月31日、2月30日など）は翌月1日にする（Kintone のドキュメントのとおり） */
function monthPeriod(today, offsetMonths, day) {
    const y = today.getFullYear();
    const m = today.getMonth() + offsetMonths;
    if (day?.type === "KeywordArg")
        return dayPeriod(new Date(y, m + 1, 0)); // LAST
    if (day?.type === "NumberLiteral") {
        return dayPeriod(day.value > daysInMonth(y, m) ? new Date(y, m + 1, 1) : new Date(y, m, day.value));
    }
    return { kind: "period", start: new Date(y, m, 1).getTime(), end: new Date(y, m + 1, 1).getTime() };
}
function yearPeriod(today, offsetYears) {
    const y = today.getFullYear() + offsetYears;
    return { kind: "period", start: new Date(y, 0, 1).getTime(), end: new Date(y + 1, 0, 1).getTime() };
}
function dayPeriod(day) {
    return { kind: "period", start: startOfDay(day).getTime(), end: addDays(startOfDay(day), 1).getTime() };
}
function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
/** 夏時間の切り替わりでずれないよう、ミリ秒ではなく日付で足す */
function addDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}
function formatDate(d) {
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
}
function needsContext(call, key) {
    return new errors_ts_1.KqlxError("NOT_EVALUABLE", `${call.name}() を手元で判定するには、コンテキストの ${key} を指定してください`, call.span);
}
function daysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
}
/** 月をずらした日付。その月に無い日（2月30日など）は月末にする（FROM_TODAY の MONTHS / YEARS） */
function clampedDate(year, month, day) {
    return new Date(year, month, Math.min(day, daysInMonth(year, month)));
}
//# sourceMappingURL=builtins.js.map