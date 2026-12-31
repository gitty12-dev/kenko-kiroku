// 追加機能の計算と保存を、追加のパッケージなしで確かめるテスト（画面の部品は簡単な代用品で置き換える）
// 使い方: node tests/logic.test.js
const assert=require('assert');
// Minimal fake DOM to exercise the app's logic in Node (no browser available here)
const fs=require('fs'),vm=require('vm');
function makeEl(id){
  const el={id,_h:{},textContent:'',innerHTML:'',value:'',hidden:false,className:'',dataset:{},style:{},children:[],checked:false,disabled:false,max:'',placeholder:'',open:false,
    clientWidth:320,clientHeight:200,
    setAttribute(k,v){this['_a_'+k]=v},getAttribute(k){return this['_a_'+k]},removeAttribute(k){delete this['_a_'+k]},
    addEventListener(t,f){(this._h[t]=this._h[t]||[]).push(f)},
    querySelector(){return null},querySelectorAll(){return []},closest(){return null},contains(){return false},
    showModal(){this.open=true},close(){this.open=false},focus(){},select(){},scrollIntoView(){},remove(){},click(){},
    getBoundingClientRect(){return {left:0,top:0,width:320,height:200}},
    classList:{add(){},remove(){},toggle(){}},
    fire(t,ev){for(const f of this._h[t]||[])f(Object.assign({preventDefault(){},target:this},ev||{}))}
  };return el;
}
function boot(stored,extra){
  const els={},store=new Map(Object.entries(stored||{}));
  const document={getElementById:id=>els[id]||(els[id]=makeEl(id)),querySelectorAll:()=>[],querySelector:()=>null,createElement:()=>makeEl('x'),body:makeEl('body'),activeElement:null,hidden:false,addEventListener(){}};
  const localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k),get length(){return store.size},key:i=>[...store.keys()][i]};
  const ctx={document,localStorage,navigator:{},location:{hash:'',origin:'x'},window:{},ResizeObserver:class{observe(){}},setInterval:()=>0,setTimeout:(f)=>0,clearTimeout(){},addEventListener(){},
    console,Date,Math,JSON,Object,Array,String,Number,Set,Map,Promise,isFinite,parseInt,parseFloat,Blob:class{},URL:{createObjectURL(){return ''},revokeObjectURL(){}}};
  ctx.window=ctx;vm.createContext(ctx);
  const html=fs.readFileSync(require('path').join(__dirname,'..','index.html'),'utf8');
  let src=html.slice(html.indexOf('<script>')+8,html.indexOf('</script>'));
  const i=src.lastIndexOf('}');src=src.slice(0,i)+'\nglobalThis.T={S,insights,shopNeeds,autoPlan,planFor,bcSeries,myWhy,saveWeight,fsState,mealText,foods,dishes,dishProt,dishOf,norm,trendSeries,trendAt,habit,weekStats,protein,menus,isReward,plans,setPlan,putSet,putDay,getDay,fillMissing,exMin,preps,prepState,savePreps,needReview,today,addD,weekKey,recDay,openMeal,openReview,openMenuEd,renderAll,mergeData,saveLocal,KEY,APP_VER,emptyDay};\n'+src.slice(i);
  vm.runInContext(src,ctx);
  return {T:ctx.T,els,store,ctx};
}

const KEY='kenko-kiroku-v1';
const pad=n=>String(n).padStart(2,'0');const fmt=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return fmt(d)};
// old-format data (previous release): ex only, legacy reward string, unknown field
const days={};
for(let i=20;i>=1;i--){const d=day(-i);days[d]={d,w:69-0.05*(20-i)+(i%3?0.3:-0.2),m:{b:{c:['ゆで卵2個＋納豆'],t:''},l:{c:i===3?['カレー・油そば・デリバリー（週1のご褒美）']:['ご飯＋焼き魚＋納豆'],t:''},d:{c:['冷奴・枝豆・きゅうり＋焼き魚か鶏肉'],t:''}},dr:[],drt:'',ex:i%2===0,exk:i%4===0?['RFA']:[],ext:i%2===0?'30分':'',u:i,futureField:'x'};}
const stored={[KEY]:JSON.stringify({dv:1,appv:'2026.12.31-4',days,set:{start:69,goal:60,sd:day(-20),gd:day(160),u:1}})};
let {T,els,store}=boot(stored);
// 1. old records load, unknown field kept, backup taken
assert.equal(Object.keys(T.S.days).length,20);
assert.ok([...store.keys()].some(k=>k.startsWith('kenko-kiroku-bk:')&&k.endsWith('|update')),'backup before update');
// 2. trend is smoother than raw and between min/max
const ws=Object.values(T.S.days).filter(x=>x.w!=null).map(x=>({d:x.d,w:x.w})).sort((a,b)=>a.d<b.d?-1:1);
const tr=T.trendSeries(ws);assert.equal(tr.length,20);
const rawVar=ws.slice(1).reduce((a,p,i)=>a+Math.abs(p.w-ws[i].w),0),trVar=tr.slice(1).reduce((a,p,i)=>a+Math.abs(p.w-tr[i].w),0);
assert.ok(trVar<rawVar/3,'trend smooth '+trVar+' vs '+rawVar);
// gaps are filled
const tr2=T.trendSeries([{d:'2026-01-01',w:70},{d:'2026-01-05',w:69}]);assert.equal(tr2.length,5);
// 3. protein from menus: 19+29+37=85
const x=T.getDay(day(-1));assert.equal(T.protein(x),85);
// 4. legacy reward detected
assert.ok(T.isReward(T.getDay(day(-3))));
// 5. exercise minutes parsed from memo
assert.equal(T.exMin(T.getDay(day(-2))),30);
// 6. habit: 20 straight days recorded until yesterday
const hb=T.habit();assert.ok(hb.strength>0&&hb.strength<=100,'strength '+hb.strength);assert.ok(hb.weeks.length>=3);
// 7. weekly plan stored and survives goal save
T.setPlan(T.weekKey(T.today()),{id:'alc',p:'test plan'});
assert.equal(T.plans()[T.weekKey(T.today())].p,'test plan');
els['set-start'].value='69';els['set-goal'].value='60';els['set-sd'].value=day(-20);els['set-gd'].value=day(170);
els['set-form'].fire('submit');
assert.equal(T.S.set.gd,day(170),'goal saved');
assert.equal(T.plans()[T.weekKey(T.today())].p,'test plan','plan kept after goal save');
// 8. menus editable: custom menu saved, protein follows, old records unaffected
T.putSet(Object.assign(JSON.parse(JSON.stringify(T.S.set)),{menus:{b:[{n:'自家製プロテインスムージー',p:25,rw:false,off:false},{n:'ゆで卵2個＋納豆',p:19}]}}));
assert.equal(T.menus('b')[0].n,'自家製プロテインスムージー');assert.equal(T.menus('l').length,4,'untouched meals keep defaults');
assert.equal(T.protein(T.getDay(day(-1))),85);
// 9. meal sheet: free text with reason, protein extras, minutes
const y=T.getDay(T.today());y.m.l.t='外食の定食';y.m.l.y='r';y.px=['プロテイン 1杯'];y.exm=40;y.ex=true;T.putDay(y);
const sv=JSON.parse(store.get(KEY)).days[T.today()];
assert.equal(sv.m.l.y,'r');assert.deepEqual(sv.px,['プロテイン 1杯']);assert.equal(sv.exm,40);
assert.ok(T.isReward(T.getDay(T.today())),'free-text treat counts as reward');
// 10. prep items
T.savePreps([{id:'p1',n:'ゆで卵（殻付き）',made:day(-2),k:3,q:6,un:'個'}]);
assert.equal(T.prepState(T.preps()[0]).t,'明日まで');
// 11. everything persisted in one stored object, with dv and new appv
const saved=JSON.parse(store.get(KEY));assert.equal(saved.dv,1);assert.equal(saved.appv,T.APP_VER);
assert.ok(saved.set.menus&&saved.set.prep&&saved.set.wk,'settings carry menus, prep, plans');
assert.equal(saved.days[day(-1)].futureField,'x','unknown fields kept');
// 12. reload from saved data: nothing lost
const r2=boot({[KEY]:store.get(KEY)});
assert.equal(Object.keys(r2.T.S.days).length,21);assert.equal(r2.T.preps().length,1);assert.equal(r2.T.menus('b')[0].p,25);assert.equal(r2.T.getDay(T.today()).exm,40);
// 13. restore from backup fills new fields only when empty
const cur=r2.T.getDay(T.today());const z=r2.T.emptyDay(T.today());z.w=68;
assert.equal(r2.T.fillMissing(cur,cur),null);
const filled=r2.T.fillMissing(z,cur);assert.equal(filled.w,68);assert.deepEqual(filled.px,['プロテイン 1杯']);
// 14. UI renders run without errors in each sheet
r2.T.openMeal('b',T.today());r2.T.openMeal('px',T.today());r2.T.openMeal('ex',T.today());r2.T.openReview();r2.T.openMenuEd('l');r2.T.renderAll();
assert.ok(r2.els['rv-body'].innerHTML.includes('rvp'));assert.ok(r2.els['me-list'].innerHTML.includes('mrow'));
assert.ok(r2.els['r-hab'].innerHTML.includes('習慣の強さ'));assert.ok(r2.els['r-prep'].innerHTML.includes('ゆで卵'));
assert.ok(r2.els['h-foot'].innerHTML.includes('今週'));assert.ok(r2.els['h-wsub'].textContent.includes('傾向'),r2.els['h-wsub'].textContent);

// 15. meals are recorded per food with counts; old set records convert when opened
{const W=boot({[KEY]:store.get(KEY)}),U=W.T,td=U.today();
  U.openMeal('b',td);U.S.fs.f={'ゆで卵':2,'納豆':1};W.els['m-free'].value='';W.els['m-form'].fire('submit');
  const sb=JSON.parse(W.store.get(KEY)).days[td].m.b;assert.deepEqual(sb.f,{'ゆで卵':2,'納豆':1});assert.deepEqual(sb.c,[]);
  assert.ok(U.mealText(U.getDay(td),'b').includes('ゆで卵×2'));
  const old=U.getDay(day(-1));const st=U.fsState('b',old);assert.deepEqual(st.ds,{'ゆで卵2個＋納豆':1},'old set becomes a dish');assert.equal(st.legacy.length,0);
  const stl=U.fsState('d',old);assert.deepEqual(stl.ds,{'冷奴・枝豆・きゅうり＋焼き魚':1},'renamed set maps to dish');
  old.m.l.c=['昔の自作セット'];const st2=U.fsState('l',old);assert.deepEqual(st2.legacy,['昔の自作セット'],'unknown set names are kept');
  assert.equal(U.protein(U.getDay(day(-1))),85,'old set records keep their protein');
  U.openMeal('l',td);U.S.fs.f={'カレー・油そば・デリバリー':1};W.els['m-form'].fire('submit');assert.ok(U.isReward(U.getDay(td)),'reward food counts');
  U.openMeal('d',td);U.S.fs.skip=true;W.els['m-form'].fire('submit');assert.deepEqual(JSON.parse(W.store.get(KEY)).days[td].m.d.c,['抜き']);
  U.openMeal('px',td);U.S.fs.f={'プロテイン':2};W.els['m-form'].fire('submit');assert.deepEqual(JSON.parse(W.store.get(KEY)).days[td].pxf,{'プロテイン':2});
  assert.ok(W.els['m-opts'].innerHTML.includes('fadd'));
  U.openMenuEd('b');assert.ok(W.els['me-ex'].innerHTML.includes('xrow'));}

// 16. dishes: recorded per plate, protein from ingredients; delivery renamed
{const W=boot({[KEY]:store.get(KEY)}),U=W.T,td=U.today();
  const nabe=U.dishOf('d','鶏むねと豆腐の鍋');assert.equal(U.dishProt('d',nabe),34);
  U.openMeal('d',td);U.S.fs.ds={'鶏むねと豆腐の鍋':1};U.S.fs.f={'納豆':1};W.els['m-form'].fire('submit');
  const sd=JSON.parse(W.store.get(KEY)).days[td].m.d;assert.deepEqual(sd.ds,{'鶏むねと豆腐の鍋':1});
  assert.ok(U.mealText(U.getDay(td),'d').includes('鶏むねと豆腐の鍋'));
  const l=U.foods('l');assert.ok(l.some(o=>o.n==='デリバリー'&&o.p===15&&o.rw));
  U.putSet(Object.assign(JSON.parse(JSON.stringify(U.S.set)),{foods:{l:[{n:'カレー・油そば・デリバリー',u:'食',p:20,rw:true}]}}));
  assert.equal(U.foods('l')[0].n,'デリバリー','old saved default shows as デリバリー');
  assert.ok(W.els['m-opts'].innerHTML.includes('data-fa="d|'),'dish tiles shown');}

// 17. insights, reason card, weekly menu, body composition
{const W=boot({[KEY]:store.get(KEY)}),U=W.T,td=U.today();
  const ins=U.insights();assert.ok(ins.n>=10,'pairs '+ins.n);assert.ok(ins.list.some(i=>i.lab==='RFAをした'),'RFA relation found');
  W.els['why-in']={value:'夏に好きな服を着たい'};W.els['g-why'].fire('click',{target:{closest:s=>s==='#why-save'?{}:null}});
  assert.equal(U.myWhy(),'夏に好きな服を着たい');
  U.openReview();assert.ok(W.els['rv-body'].innerHTML.includes('夏に好きな服'));
  const wk=U.weekKey(td);U.autoPlan(wk);assert.ok(U.planFor(td,'d'),'dinner planned');
  const need=U.shopNeeds(wk);assert.ok(need.length>3,'shopping items');assert.ok(need.every(n=>n.amt),'amounts');
  U.openMeal('d',td);assert.ok(W.els['m-opts'].innerHTML.includes('献立 ・ '),'planned dish marked');
  W.els['q-bf']={value:'24.5'};W.els['q-mm']={value:'48.2'};
  assert.ok(U.saveWeight(td,'67.9',W.ctx.document.getElementById('q-err')));const sv=JSON.parse(W.store.get(KEY)).days[td];assert.equal(sv.bf,24.5);assert.equal(sv.mm,48.2);assert.equal(sv.w,67.9);
  W.els['q-bf']={value:'99'};assert.equal(U.saveWeight(td,'67.9',W.ctx.document.getElementById('q-err')),false,'out of range rejected');
  assert.equal(U.bcSeries().length,1);U.renderAll();assert.ok(W.els['w-bc'].innerHTML.includes('体脂肪率'));
  assert.ok(W.els['adv-body'].innerHTML.includes('あなたの記録から'));
  const S2=JSON.parse(W.store.get(KEY)).set;assert.ok(S2.mp&&S2.why&&S2.menus&&S2.prep&&S2.wk,'all settings kept');}
console.log('ok: 傾向・続けた記録・ふりかえり・セット・作り置きの計算と保存');
