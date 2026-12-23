// ===========================================================================
// KQLX — AST の型
// ===========================================================================
// parse() の結果で、stringify() の入力。手で組み立ててもよい。
// span（元の文字列での位置）は parse() が付ける。手で組み立てるときは省略してよい。
//
// 記号の意味
//   @ … KQLX が用意したもの（演算子など）。利用者は定義できない
//   : … 開発者がコンテキストで渡すもの（値・関数）
// ===========================================================================

/**
 * 元の文字列での位置。`start` 文字目から `end` 文字目の手前まで（0 から数える）。`src.slice(start, end)` で取り出せる。
 *
 * @category エラー
 */
export interface Span {
	/** 始まりの位置 */
	start: number;
	/** 終わりの次の位置 */
	end: number;
}

// ---------------------------------------------------------------------------
// ルート
// ---------------------------------------------------------------------------

/**
 * クエリ全体。{@link parse} の結果で、{@link stringify} の入力。
 *
 * どの部品も `type` で種類を見分けられる。`parse` で作ったものには、元の文字列での位置（`span`）が付く。
 * 手で組み立てるときは `span` を省略してよい。
 *
 * AST の形は、今後の版で変わることがある。保存するときは AST ではなく、クエリ文字列を保存する。
 *
 * @category AST
 */
export interface Query {
	type: "Query";
	/** 絞り込み条件。条件が無いクエリ（`order by ...` だけなど）は null */
	condition: Condition | null;
	/** 並び順。指定が無ければ空配列 */
	orderBy: OrderItem[];
	/** 取り出す件数。指定が無ければ null */
	limit: number | null;
	/** 読み飛ばす件数。指定が無ければ null */
	offset: number | null;
}

/**
 * 並び順 1 つ分（`在庫数 desc`）
 *
 * @category AST
 */
export interface OrderItem {
	/** 並び替えに使うフィールド */
	field: FieldRef;
	/** `asc`（昇順）か `desc`（降順） */
	direction: "asc" | "desc";
}

// ---------------------------------------------------------------------------
// 条件
// ---------------------------------------------------------------------------

/**
 * 条件。`and` / `or` は 2 つ以上つながったときだけ {@link AndExpr} / {@link OrExpr} になる
 *
 * @category AST
 */
export type Condition = AndExpr | OrExpr | Predicate;

/**
 * `and` でつながった条件（2 つ以上）
 *
 * @category AST
 */
export interface AndExpr {
	type: "AndExpr";
	/** つながっている条件（2 つ以上） */
	operands: Condition[];
	span?: Span;
}

/**
 * `or` でつながった条件（2 つ以上）
 *
 * @category AST
 */
export interface OrExpr {
	type: "OrExpr";
	/** つながっている条件（2 つ以上） */
	operands: Condition[];
	span?: Span;
}

/**
 * 条件 1 つ分
 *
 * @category AST
 */
export type Predicate = Comparison | InExpr | LikeExpr | ContainsExpr | IsExpr;

/**
 * 比較演算子
 *
 * @category AST
 */
export type CompOp = "=" | "!=" | ">" | "<" | ">=" | "<=";

/**
 * 比較（`A = 1`）。フィールド同士（`A < B`）と `:変数` との比較（`A < :RECORD.A`）は KQLX の拡張
 *
 * @category AST
 */
export interface Comparison {
	type: "Comparison";
	/** 左辺 */
	left: Operand;
	/** 演算子 */
	op: CompOp;
	/** 右辺 */
	right: Operand;
	span?: Span;
}

/**
 * `A in ("x", "y")`
 *
 * @category AST
 */
export interface InExpr {
	type: "InExpr";
	/** 左辺のフィールド */
	field: FieldRef;
	/** 演算子 */
	op: "in" | "not in";
	/** 括弧の中の値 */
	values: Value[];
	span?: Span;
}

/**
 * `A like "x"`。Kintone と同じ単語検索。右辺にフィールドや `:` を書けるのは KQLX の拡張
 *
 * @category AST
 */
export interface LikeExpr {
	type: "LikeExpr";
	/** 左辺のフィールド */
	field: FieldRef;
	/** 演算子 */
	op: "like" | "not like";
	/** 右辺 */
	pattern: LikePattern;
	span?: Span;
}

/**
 * `like` と`@contains` の右辺に書けるもの
 *
 * @category AST
 */
export type LikePattern = StringLiteral | FieldRef | VariableRef | ContextFunctionCall;

/**
 * KQLX の演算子`@contains`。単純な部分一致で、手元でしか判定できない
 *
 * @category AST
 */
export interface ContainsExpr {
	type: "ContainsExpr";
	/** 左辺のフィールド */
	field: FieldRef;
	/** 演算子 */
	op: "@contains" | "not @contains";
	/** 右辺 */
	pattern: LikePattern;
	span?: Span;
}

/**
 * `A is empty`
 *
 * @category AST
 */
export interface IsExpr {
	type: "IsExpr";
	/** 左辺のフィールド */
	field: FieldRef;
	/** 演算子 */
	op: "is" | "is not";
	span?: Span;
}

// ---------------------------------------------------------------------------
// 比較の両辺に書けるもの
// ---------------------------------------------------------------------------

/**
 * 比較の左辺・右辺に書けるもの
 *
 * @category AST
 */
export type Operand = FieldRef | Value;

/**
 * フィールド参照。
 * `Company.Name` のようにドットでつないだものは関連レコードのフィールド。
 * テーブル内のフィールドはフィールドコードだけで書く（Kintone と同じ）。
 *
 * @category AST
 */
export interface FieldRef {
	type: "FieldRef";
	/** フィールドコード（`$id` などのシステム識別子を含む） */
	code: string;
	/** 関連レコードのフィールドコード。関連レコードでなければ null */
	relatedRecord: string | null;
	span?: Span;
}

/**
 * フィールド以外の値
 *
 * @category AST
 */
export type Value =
	| StringLiteral
	| NumberLiteral
	| BuiltinFunctionCall
	| VariableRef
	| ContextFunctionCall;

/**
 * 文字列（`"abc"`）
 *
 * @category AST
 */
export interface StringLiteral {
	type: "StringLiteral";
	/** エスケープを外した中身 */
	value: string;
	span?: Span;
}

/**
 * 数値（`100`）
 *
 * @category AST
 */
export interface NumberLiteral {
	type: "NumberLiteral";
	/** 数値 */
	value: number;
	/** 元の書き方。`value` にすると桁が落ちる（16桁を超えるなど）ときだけ入り、文字列に戻すときに使う */
	text?: string;
	span?: Span;
}

/**
 * Kintone の関数（`TODAY()`、`FROM_TODAY(5, DAYS)` など）
 *
 * @category AST
 */
export interface BuiltinFunctionCall {
	type: "BuiltinFunctionCall";
	/** 関数の名前 */
	name: BuiltinFunctionName;
	/** 引数 */
	args: BuiltinFunctionArg[];
	span?: Span;
}

/**
 * Kintone の関数の名前
 *
 * @category AST
 */
export type BuiltinFunctionName =
	| "LOGINUSER" | "PRIMARY_ORGANIZATION"
	| "NOW" | "TODAY" | "YESTERDAY" | "TOMORROW"
	| "FROM_TODAY"
	| "THIS_WEEK" | "LAST_WEEK" | "NEXT_WEEK"
	| "THIS_MONTH" | "LAST_MONTH" | "NEXT_MONTH"
	| "THIS_YEAR" | "LAST_YEAR" | "NEXT_YEAR";

/**
 * Kintone の関数の引数に書けるもの
 *
 * @category AST
 */
export type BuiltinFunctionArg = NumberLiteral | KeywordArg;

/**
 * Kintone の関数の引数に書くキーワード（`LAST`、`MONDAY`、`DAYS` など）
 *
 * @category AST
 */
export interface KeywordArg {
	type: "KeywordArg";
	/** キーワード */
	value: string;
	span?: Span;
}

// ---------------------------------------------------------------------------
// コンテキストから取るもの（`:`）
// ---------------------------------------------------------------------------

/**
 * `:RECORD.A` または `:NAME`。値はコンテキストから取る
 *
 * @category AST
 */
export interface VariableRef {
	type: "VariableRef";
	/** `:` の後ろの名前 */
	name: string;
	/** `.` の後ろのフィールドコード。無ければ null */
	field: string | null;
	span?: Span;
}

/**
 * `:DATEADD(X, 3)`。関数はコンテキストで定義する
 *
 * @category AST
 */
export interface ContextFunctionCall {
	type: "ContextFunctionCall";
	/** `:` の後ろの名前 */
	name: string;
	/** 引数 */
	args: Operand[];
	span?: Span;
}
