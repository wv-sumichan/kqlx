//@ts-check
// KQLX の使い方のサンプル（ビルド後に `node example.js` で実行する）
import { analyze, filter, toPrefilter, toKintoneQuery } from './esm/index.js';

// Kintone の REST API の形のレコード
const records = [
	{ $id: { type: '__ID__', value: '1' }, CURRENT: { type: 'NUMBER', value: '120' }, LIMIT: { type: 'NUMBER', value: '100' }, STATUS: { type: 'STATUS', value: '対応中' } },
	{ $id: { type: '__ID__', value: '2' }, CURRENT: { type: 'NUMBER', value: '80' },  LIMIT: { type: 'NUMBER', value: '100' }, STATUS: { type: 'STATUS', value: '対応中' } },
	{ $id: { type: '__ID__', value: '3' }, CURRENT: { type: 'NUMBER', value: '300' }, LIMIT: { type: 'NUMBER', value: '100' }, STATUS: { type: 'STATUS', value: '完了' } },
];

// 詳細画面で開いているレコード（kintone.app.record.get().record の代わり）
const opened = { LIMIT: { type: 'NUMBER', value: '50' } };

/** @type {import('./esm/index.js').Context} */
const context = { variables: { RECORD: opened } };

const src = 'STATUS in ("対応中") and CURRENT > LIMIT and CURRENT > :RECORD.LIMIT';

console.log('クエリ        :', src);
console.log('判定          :', analyze(src).level);
console.log('Kintone に渡す:', toPrefilter(src, context).query);
console.log('手元で絞った結果:', filter(src, records, context).map(r => r.$id.value));
console.log('完全に Kintone に任せる例:', toKintoneQuery('STATUS in ("対応中") and CURRENT > :RECORD.LIMIT', context));
