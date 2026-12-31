// hc.js の取り込みの重ね方を確かめる（追加のパッケージ不要）
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
const src=fs.readFileSync(path.join(__dirname,'..','hc.js'),'utf8');
const clone=o=>JSON.parse(JSON.stringify(o));
const ctx={S:{days:{}},norm:(v,id)=>Object.assign({d:id,w:null},clone(v||{}),{d:id}),emptyDay:d=>({d,w:null}),
  today:()=>'2026-12-31',addD:(s,n)=>{const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)},
  saveLocal(){},renderAll(){},localStorage:{getItem:()=>null,setItem(){}},
  document:{readyState:'complete',querySelectorAll:()=>[],getElementById:()=>null,addEventListener(){}},window:{}};
vm.createContext(ctx);vm.runInContext(src,ctx);
const M=ctx.window.KenkoHC.mergeDays,S=ctx.S;
// 体重が空の日は埋める
assert.strictEqual(M([{d:'2026-12-30',w:68.4,st:8000}],1),1);
assert.strictEqual(S.days['2026-12-30'].w,68.4);assert.strictEqual(S.days['2026-12-30'].hc.st,8000);
// 手で入れた体重は上書きしない
S.days['2026-12-29']={d:'2026-12-29',w:68.9,m:{b:{c:['x']}}};
M([{d:'2026-12-29',w:68.1,sl:420}],2);
assert.strictEqual(S.days['2026-12-29'].w,68.9);assert.strictEqual(S.days['2026-12-29'].hc.w,68.1);
assert.deepStrictEqual(S.days['2026-12-29'].m,{b:{c:['x']}},'ほかの項目はそのまま');
// 取り込んだ体重のままなら、あとから量り直した値に入れ替える
M([{d:'2026-12-30',w:68.0}],3);assert.strictEqual(S.days['2026-12-30'].w,68.0);
// 手で直したあとは入れ替えない
S.days['2026-12-30'].w=67.8;M([{d:'2026-12-30',w:68.2}],4);assert.strictEqual(S.days['2026-12-30'].w,67.8);
// 同じ内容なら変わった日に数えない
assert.strictEqual(M([{d:'2026-12-30',w:68.2}],5),0);
// おかしな値と日付は捨てる
assert.strictEqual(M([{d:'bad',w:60},{d:'2026-12-28',w:5000},{d:'2026-12-27'}],6),0);
assert.ok(!S.days['2026-12-27']&&!S.days['2026-12-28']);
console.log('hc.test.js: ok');
