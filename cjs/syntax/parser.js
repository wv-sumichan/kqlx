"use strict";
// ===========================================================================
// KQLX — 構文解析
// ===========================================================================
// 再帰下降で AST を作る。メソッドは kql.bnf / kqlx.bnf の規則と同じ順に並べている。
//   query → condition（or → and → primary → predicate）→ operand → order by / limit / offset
// ===========================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.parse = parse;
exports.toQuery = toQuery;
const errors_ts_1 = require("../errors.js");
const lexer_ts_1 = require("./lexer.js");
const builtin_functions_ts_1 = require("./builtin-functions.js");
const numbers_ts_1 = require("./numbers.js");
/**
 * クエリ文字列を解析して、AST（構文木）にする。
 *
 * 見るのは文法だけ。`:名前` が渡されているか、フィールドの型に合うかは {@link diagnose} で確かめる。
 *
 * @param src クエリ文字列
 * @returns クエリ全体の AST
 * @throws {@link KqlxError} 文法に誤りがあるとき（`SYNTAX_ERROR`）、Kintone の関数の引数に誤りがあるとき（`INVALID_ARGUMENT`）
 *
 * @example
 * ```ts
 * const query = parse("在庫数 < 10 order by $id desc limit 5");
 *
 * query.limit;
 * // → 5
 * ```
 *
 * @category クエリの解析
 */
function parse(src) {
    return new Parser((0, lexer_ts_1.tokenize)(src)).parseQuery();
}
/** 文字列なら解析し、AST ならそのまま返す */
function toQuery(query) {
    return typeof query === "string" ? parse(query) : query;
}
const COMP_OPS = {
    EQ: "=", NEQ: "!=", GT: ">", LT: "<", GTE: ">=", LTE: "<=",
};
class Parser {
    tokens;
    pos = 0;
    constructor(tokens) {
        this.tokens = tokens;
    }
    // -----------------------------------------------------------------------
    // 1. クエリ全体
    // -----------------------------------------------------------------------
    parseQuery() {
        const condition = this.atEnd() || this.atQueryOption() ? null : this.parseOr();
        const orderBy = this.atOrderBy() ? this.parseOrderBy() : [];
        const limit = this.atKeywordWithNumber("limit") ? this.parseCount("limit") : null;
        const offset = this.atKeywordWithNumber("offset") ? this.parseCount("offset") : null;
        if (!this.atEnd()) {
            throw this.error(condition ? "条件の後ろには and / or / order by / limit / offset しか書けません" : "解釈できない語があります", this.peek());
        }
        return { type: "Query", condition, orderBy, limit, offset };
    }
    // -----------------------------------------------------------------------
    // 2. 条件（or / and / 括弧）
    // -----------------------------------------------------------------------
    parseOr() {
        const operands = [this.parseAnd()];
        while (this.atKeyword("or")) {
            this.next();
            operands.push(this.parseAnd());
        }
        if (operands.length === 1)
            return operands[0];
        // `A or (B or C)` は `A or B or C` と同じなので平らにする
        const flat = operands.flatMap(o => (o.type === "OrExpr" ? o.operands : [o]));
        return { type: "OrExpr", operands: flat, span: this.spanOf(flat) };
    }
    parseAnd() {
        const operands = [this.parsePrimary()];
        while (this.atKeyword("and")) {
            this.next();
            operands.push(this.parsePrimary());
        }
        if (operands.length === 1)
            return operands[0];
        const flat = operands.flatMap(o => (o.type === "AndExpr" ? o.operands : [o]));
        return { type: "AndExpr", operands: flat, span: this.spanOf(flat) };
    }
    parsePrimary() {
        if (this.peek().kind === "LPAREN") {
            this.next();
            const inner = this.parseOr();
            this.expect("RPAREN", "閉じ括弧 ')'");
            return inner;
        }
        return this.parsePredicate();
    }
    // -----------------------------------------------------------------------
    // 3〜6. 条件1つ分（比較 / in / like / is）
    // -----------------------------------------------------------------------
    parsePredicate() {
        const left = this.parseOperand();
        const t = this.peek();
        if (this.atKeyword("in") || (this.atKeyword("not") && this.atKeyword("in", 1))) {
            return this.parseIn(this.requireField(left, "in"));
        }
        if (this.atKeyword("like") || (this.atKeyword("not") && this.atKeyword("like", 1))) {
            return this.parseLike(this.requireField(left, "like"));
        }
        if (this.atKqlxOperator("contains") || (this.atKeyword("not") && this.atKqlxOperator("contains", 1))) {
            return this.parseContains(this.requireField(left, "@contains"));
        }
        if (this.atKeyword("is")) {
            return this.parseIs(this.requireField(left, "is"));
        }
        const op = COMP_OPS[t.kind];
        if (op) {
            this.next();
            const right = this.parseOperand();
            const node = { type: "Comparison", left, op, right, span: this.spanFrom(left.span) };
            return node;
        }
        throw this.error("比較演算子（= != > < >= <=）か in / like / is / @contains が必要です", t);
    }
    parseIn(field) {
        const op = this.atKeyword("not") ? "not in" : "in";
        if (op === "not in")
            this.next();
        this.next(); // in
        this.expect("LPAREN", "'('");
        const values = [this.parseValue("in の値")];
        while (this.peek().kind === "COMMA") {
            this.next();
            values.push(this.parseValue("in の値"));
        }
        this.expect("RPAREN", "閉じ括弧 ')'");
        return { type: "InExpr", field, op, values, span: this.spanFrom(field.span) };
    }
    parseLike(field) {
        const op = this.atKeyword("not") ? "not like" : "like";
        if (op === "not like")
            this.next();
        this.next(); // like
        const pattern = this.parsePattern("like");
        if (pattern.type === "StringLiteral" && pattern.value === "") {
            // Kintone は like "" を受け付けない
            throw new errors_ts_1.KqlxError("SYNTAX_ERROR", "like の右辺に空の文字列は書けません", pattern.span);
        }
        return { type: "LikeExpr", field, op, pattern, span: this.spanFrom(field.span) };
    }
    /** `A @contains "x"`（KQLX の演算子） */
    parseContains(field) {
        const op = this.atKeyword("not") ? "not @contains" : "@contains";
        if (op === "not @contains")
            this.next();
        this.next(); // @
        this.next(); // contains
        const pattern = this.parsePattern("@contains");
        return { type: "ContainsExpr", field, op, pattern, span: this.spanFrom(field.span) };
    }
    parsePattern(op) {
        const pattern = this.parseOperand();
        if (pattern.type !== "StringLiteral" && pattern.type !== "FieldRef" &&
            pattern.type !== "VariableRef" && pattern.type !== "ContextFunctionCall") {
            throw new errors_ts_1.KqlxError("SYNTAX_ERROR", `${op} の右辺には文字列・フィールド・:変数・:関数 を書けます`, pattern.span);
        }
        return pattern;
    }
    parseIs(field) {
        this.next(); // is
        const op = this.atKeyword("not") ? "is not" : "is";
        if (op === "is not")
            this.next();
        this.expectKeyword("empty");
        return { type: "IsExpr", field, op, span: this.spanFrom(field.span) };
    }
    requireField(left, op) {
        if (left.type !== "FieldRef") {
            throw new errors_ts_1.KqlxError("SYNTAX_ERROR", `${op} の左辺はフィールドにしてください`, left.span);
        }
        return left;
    }
    // -----------------------------------------------------------------------
    // 7〜9, 12. 比較の両辺（フィールド / 値 / Kintone の関数 / :変数 / :関数）
    // -----------------------------------------------------------------------
    parseOperand() {
        const t = this.peek();
        switch (t.kind) {
            case "COLON":
                return this.parseContextRef();
            case "AT":
                throw this.unknownKqlxName();
            case "STRING":
                this.next();
                return { type: "StringLiteral", value: t.value, span: this.spanOfToken(t) };
            case "NUMBER":
                this.next();
                return this.numberLiteral(t);
            case "IDENT":
                if ((0, builtin_functions_ts_1.isBuiltinFunctionName)(t.value) && this.peek(1).kind === "LPAREN")
                    return this.parseBuiltin();
                return this.parseFieldRef();
            default:
                throw this.error("フィールドか値が必要です", t);
        }
    }
    parseValue(what) {
        const operand = this.parseOperand();
        if (operand.type === "FieldRef") {
            throw new errors_ts_1.KqlxError("SYNTAX_ERROR", `${what}にフィールドは書けません`, operand.span);
        }
        return operand;
    }
    parseFieldRef() {
        const first = this.expect("IDENT", "フィールドコード");
        if (this.peek().kind === "DOT" && this.isAdjacent(first, this.peek())) {
            const dot = this.next();
            const second = this.expect("IDENT", "'.' の後のフィールドコード");
            this.requireAdjacent(dot, second);
            return { type: "FieldRef", code: second.value, relatedRecord: first.value, span: this.spanFrom(first) };
        }
        return { type: "FieldRef", code: first.value, relatedRecord: null, span: this.spanOfToken(first) };
    }
    parseBuiltin() {
        const nameTok = this.next();
        this.next(); // (
        const args = [];
        if (this.peek().kind !== "RPAREN") {
            args.push(this.parseBuiltinArg(nameTok.value));
            while (this.peek().kind === "COMMA") {
                this.next();
                args.push(this.parseBuiltinArg(nameTok.value));
            }
        }
        this.expect("RPAREN", "閉じ括弧 ')'");
        const call = {
            type: "BuiltinFunctionCall",
            name: nameTok.value,
            args,
            span: this.spanFrom(nameTok),
        };
        const problem = (0, builtin_functions_ts_1.checkBuiltinArgs)(call);
        if (problem)
            throw new errors_ts_1.KqlxError("INVALID_ARGUMENT", problem, call.span);
        return call;
    }
    parseBuiltinArg(name) {
        const t = this.next();
        if (t.kind === "NUMBER")
            return this.numberLiteral(t);
        if (t.kind === "IDENT")
            return { type: "KeywordArg", value: t.value, span: this.spanOfToken(t) };
        throw this.error(`${name}() の引数には数値かキーワード（DAYS / MONDAY / LAST など）を書きます`, t);
    }
    /** `:name(...)` はコンテキスト関数、`:name.field` と `:name` は変数 */
    parseContextRef() {
        const at = this.next();
        const nameTok = this.expect("IDENT", "':' の後の名前");
        this.requireAdjacent(at, nameTok);
        if (this.peek().kind === "LPAREN" && this.isAdjacent(nameTok, this.peek())) {
            this.next();
            const args = [];
            if (this.peek().kind !== "RPAREN") {
                args.push(this.parseOperand());
                while (this.peek().kind === "COMMA") {
                    this.next();
                    args.push(this.parseOperand());
                }
            }
            this.expect("RPAREN", "閉じ括弧 ')'");
            return { type: "ContextFunctionCall", name: nameTok.value, args, span: this.spanFrom(at) };
        }
        let field = null;
        if (this.peek().kind === "DOT" && this.isAdjacent(nameTok, this.peek())) {
            const dot = this.next();
            const fieldTok = this.expect("IDENT", "'.' の後のフィールドコード");
            this.requireAdjacent(dot, fieldTok);
            field = fieldTok.value;
        }
        return { type: "VariableRef", name: nameTok.value, field, span: this.spanFrom(at) };
    }
    // -----------------------------------------------------------------------
    // 10. order by / limit / offset
    // -----------------------------------------------------------------------
    parseOrderBy() {
        this.next(); // order
        this.next(); // by
        const items = [this.parseOrderItem()];
        while (this.peek().kind === "COMMA") {
            this.next();
            items.push(this.parseOrderItem());
        }
        return items;
    }
    parseOrderItem() {
        const field = this.parseFieldRef();
        const dir = this.peek();
        if (dir.kind !== "IDENT" || (dir.value !== "asc" && dir.value !== "desc")) {
            throw this.error("並び順（asc か desc）が必要です", dir);
        }
        this.next();
        return { field, direction: dir.value };
    }
    parseCount(keyword) {
        this.next(); // limit / offset
        const t = this.next();
        const value = Number(t.value);
        if (!Number.isInteger(value) || value < 0) {
            throw this.error(`${keyword} には 0 以上の整数を指定してください`, t);
        }
        return value;
    }
    // -----------------------------------------------------------------------
    // トークン操作
    // -----------------------------------------------------------------------
    peek(offset = 0) {
        return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
    }
    next() {
        const t = this.peek();
        if (t.kind !== "EOF")
            this.pos++;
        return t;
    }
    atEnd() {
        return this.peek().kind === "EOF";
    }
    atKeyword(word, offset = 0) {
        const t = this.peek(offset);
        return t.kind === "IDENT" && t.value === word;
    }
    /** `order by`。`order` という名前のフィールドと区別するため `by` まで見る */
    atOrderBy() {
        return this.atKeyword("order") && this.atKeyword("by", 1);
    }
    /** `limit 10`。`limit` という名前のフィールドと区別するため数値まで見る */
    atKeywordWithNumber(word) {
        return this.atKeyword(word) && this.peek(1).kind === "NUMBER";
    }
    atQueryOption() {
        return this.atOrderBy() || this.atKeywordWithNumber("limit") || this.atKeywordWithNumber("offset");
    }
    expect(kind, what) {
        const t = this.peek();
        if (t.kind !== kind)
            throw this.error(`${what}が必要です`, t);
        return this.next();
    }
    expectKeyword(word) {
        const t = this.peek();
        if (!this.atKeyword(word))
            throw this.error(`'${word}' が必要です`, t);
        return this.next();
    }
    /** `@KQLX の名前`。今の版では演算子 `@contains` だけで、値の位置に書ける `@` の名前は無い */
    atKqlxOperator(name, offset = 0) {
        const at = this.peek(offset);
        const word = this.peek(offset + 1);
        return at.kind === "AT" && word.kind === "IDENT" && word.value === name && this.isAdjacent(at, word);
    }
    unknownKqlxName() {
        const at = this.peek();
        const word = this.peek(1);
        const name = word.kind === "IDENT" && this.isAdjacent(at, word) ? word.value : "";
        return new errors_ts_1.KqlxError("SYNTAX_ERROR", `@${name} は KQLX に用意されていません。コンテキストの値・関数は :${name || "名前"} と書きます`, { start: at.start, end: name ? word.end : at.end });
    }
    /** `: RECORD` や `Company . Name` のように間に空白がある書き方は受け付けない */
    isAdjacent(a, b) {
        return a.end === b.start;
    }
    requireAdjacent(a, b) {
        if (!this.isAdjacent(a, b)) {
            throw new errors_ts_1.KqlxError("SYNTAX_ERROR", `'${a.value}' と '${b.value}' の間に空白は入れられません`, { start: a.start, end: b.end });
        }
    }
    error(message, t) {
        const found = t.kind === "EOF" ? "クエリの終わり" : `'${t.value}'`;
        return new errors_ts_1.KqlxError("SYNTAX_ERROR", `${message}（${found} があります）`, this.spanOfToken(t));
    }
    // -----------------------------------------------------------------------
    // 位置
    // -----------------------------------------------------------------------
    numberLiteral(t) {
        const literal = { type: "NumberLiteral", value: Number(t.value), span: this.spanOfToken(t) };
        return (0, numbers_ts_1.losesPrecision)(t.value) ? { ...literal, text: t.value } : literal;
    }
    spanOfToken(t) {
        return { start: t.start, end: t.end };
    }
    /** 開始位置から、直前に読んだトークンの終わりまで */
    spanFrom(start) {
        const prev = this.tokens[this.pos - 1];
        return { start: start?.start ?? prev.start, end: prev.end };
    }
    spanOf(nodes) {
        const first = nodes[0].span;
        const last = nodes[nodes.length - 1].span;
        return first && last ? { start: first.start, end: last.end } : undefined;
    }
}
//# sourceMappingURL=parser.js.map