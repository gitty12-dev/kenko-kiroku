/* Health Connect の取り込み（Android用の健康記録アプリの中で開いたときだけ動く）
 *
 * - Android用アプリ（android-app ブランチ）が KenkoHealth という橋渡しを用意している。Chrome などで開いたときは説明だけを出す
 * - 1日の記録に hc:{w,wt,st,exm,exn,sl,at} を足して保存する。保存の形は変えないので DATA_VER は1のまま（norm() が知らない項目も残す）
 * - 体重は、その日の体重が空のときだけ Health Connect の値で埋める。埋めた値は hcw に覚え、手で直した体重は上書きしない
 * - index.html の S・norm・getDay・saveLocal・renderAll・exportText・today・addD を使うので、index.html の後に読み込む
 */
(function(){
  'use strict';
  const LS_LAST='kenko-kiroku-hc:last';
  const MIN_GAP=10*60*1000; // 自動の取り込みは10分に1回まで
  let busy=false,lastInfo=null,granted=[];

  const plugin=()=>{const C=window.Capacitor;return C&&C.isNativePlatform&&C.isNativePlatform()&&C.Plugins&&C.Plugins.KenkoHealth||null};
  const el=id=>document.getElementById(id);
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const todayS=()=>typeof today==='function'?today():ymd(new Date());
  const shift=(s,n)=>{if(typeof addD==='function')return addD(s,n);const d=new Date(s+'T00:00:00');d.setDate(d.getDate()+n);return ymd(d)};
  const num=v=>typeof v==='number'&&isFinite(v)?v:null;
  const hm=m=>m==null?'—':(m>=60?Math.floor(m/60)+'時間'+(m%60?m%60+'分':''):m+'分');

  // Health Connect の1日分を、その日の記録に重ねる。変わった日数を返す（テストでも使う）
  function mergeDays(list,now){
    let n=0;
    for(const r of list||[]){
      if(!r||typeof r.d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.d))continue;
      const hc={w:num(r.w),wt:num(r.wt),st:num(r.st),exm:num(r.exm),exn:num(r.exn),sl:num(r.sl)};
      if(hc.w!=null&&(hc.w<20||hc.w>300))hc.w=null;
      if(Object.values(hc).every(v=>v==null))continue;
      const x=S.days[r.d]?norm(S.days[r.d],r.d):(typeof emptyDay==='function'?emptyDay(r.d):norm({},r.d));
      const old=JSON.stringify([x.w,x.hc&&Object.assign({},x.hc,{at:0})]);
      x.hc=Object.assign(hc,{at:now});
      if(hc.w!=null){
        if(x.w==null){x.w=hc.w;x.hcw=hc.w}
        else if(x.hcw!=null&&x.w===x.hcw&&x.w!==hc.w){x.w=hc.w;x.hcw=hc.w} // 前に取り込んだ値のままなら、新しい値に入れ替える
      }
      if(JSON.stringify([x.w,Object.assign({},x.hc,{at:0})])!==old){x.u=now;n++}
      S.days[r.d]=x;
    }
    return n;
  }

  function lsGetJ(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}}
  function lsSetJ(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}

  async function refreshStatus(){
    const P=plugin();if(!P)return null;
    try{const s=await P.status();granted=s.granted||[];return s}catch(e){return {available:false,error:String(e&&e.message||e)}}
  }

  async function importNow(manual){
    const P=plugin();if(!P||busy)return;
    const last=lsGetJ(LS_LAST);
    if(!manual&&last&&Date.now()-last.t<MIN_GAP)return;
    busy=true;render();
    try{
      const s=await refreshStatus();
      if(!s||!s.available||!granted.length){busy=false;render();return}
      const to=todayS();
      // 初回は30日分（以前のデータの許可があれば180日分）、2回目からは直近7日分を読み直す
      const back=last?7:(granted.includes('history')?180:30);
      const res=await P.readDays({from:shift(to,-(back-1)),to});
      const n=mergeDays(res.days,Date.now());
      saveLocal();renderAll();
      lastInfo={t:Date.now(),days:(res.days||[]).length,changed:n,errors:res.errors||[]};
      lsSetJ(LS_LAST,{t:lastInfo.t});
      if(manual&&typeof snack==='function')snack(n?'Health Connect から'+n+'日分を取り込みました':'Health Connect に新しい記録はありませんでした');
    }catch(e){
      lastInfo={t:Date.now(),error:String(e&&e.message||e)};
      if(manual&&typeof snack==='function')snack('Health Connect を読めませんでした');
    }
    busy=false;render();
  }

  async function connectHc(){
    const P=plugin();if(!P)return;
    try{const r=await P.requestPermissions();granted=r.granted||[]}catch(e){lastInfo={t:Date.now(),error:String(e&&e.message||e)}}
    render();if(granted.length)importNow(true);
  }

  // 「設定とデータ」の Health Connect 連携の欄
  function box(){
    let b=el('hc-box');if(b)return b;
    const hs=[...document.querySelectorAll('h4.fh')].find(h=>/Health Connect/.test(h.textContent));
    if(!hs)return null;
    const p=hs.nextElementSibling;if(p&&p.tagName==='P'&&!p.id)p.hidden=true; // 「今後対応予定」の文を隠す
    b=document.createElement('div');b.id='hc-box';hs.after(b);return b;
  }

  function recent(){
    const t=todayS(),rows=[];
    for(let i=0;i<7;i++){const d=shift(t,-i),x=S.days[d],h=x&&x.hc;if(h)rows.push({d,h,w:x.w})}
    return rows;
  }

  function render(){
    const b=box();if(!b)return;
    const P=plugin();
    if(!P){b.innerHTML='<p class="sm" style="margin:0">Android用の健康記録アプリで開くと、Health Connect から体重・歩数・運動・睡眠を自動で取り込みます。</p>';return}
    let h='';
    if(!granted.length){
      h+='<p class="sm" style="margin:0 0 10px">Health Connect から体重・歩数・運動・睡眠を読み取ります。読むだけで、Health Connect に書き込むことはありません。</p>';
      h+='<div class="copyrow" style="margin-top:0"><button class="btn pri" type="button" id="hc-connect">Health Connect とつなぐ</button></div>';
    }else{
      const names={weight:'体重',steps:'歩数',exercise:'運動',sleep:'睡眠'};
      h+='<p class="sm" style="margin:0 0 8px">読み取り中の項目：'+esc(granted.filter(g=>names[g]).map(g=>names[g]).join('・')||'なし')+'。アプリを開くたびに直近7日分を読み直します。体重は、その日が空のときだけ入れます。</p>';
      const rows=recent();
      if(rows.length){
        h+='<table style="width:100%;font-size:13px;border-collapse:collapse"><tr><th style="text-align:left">日付</th><th>体重</th><th>歩数</th><th>運動</th><th>睡眠</th></tr>';
        for(const r of rows)h+='<tr><td>'+esc(r.d.slice(5).replace('-','/'))+'</td><td style="text-align:center">'+(r.h.w!=null?r.h.w.toFixed(1):'—')+'</td><td style="text-align:center">'+(r.h.st!=null?Number(r.h.st).toLocaleString('ja-JP'):'—')+'</td><td style="text-align:center">'+hm(r.h.exm)+'</td><td style="text-align:center">'+hm(r.h.sl)+'</td></tr>';
        h+='</table>';
      }
      h+='<div class="copyrow"><button class="btn pri" type="button" id="hc-now"'+(busy?' disabled':'')+'>'+(busy?'取り込み中…':'今すぐ取り込む')+'</button><button class="btn" type="button" id="hc-set">許可を変える</button></div>';
    }
    if(lastInfo){
      const d=new Date(lastInfo.t),tm=d.getHours()+':'+String(d.getMinutes()).padStart(2,'0');
      h+='<p class="sm" style="margin:6px 0 0">'+(lastInfo.error?'前回（'+tm+'）は読めませんでした：'+esc(lastInfo.error):'前回の取り込み：'+tm+'（'+lastInfo.days+'日分を確認）')+'</p>';
      if(lastInfo.errors&&lastInfo.errors.length)h+='<p class="sm" style="margin:4px 0 0">一部読めなかった項目：'+esc(lastInfo.errors.join(' / '))+'</p>';
    }
    b.innerHTML=h;
    const c=el('hc-connect');if(c)c.onclick=connectHc;
    const nw=el('hc-now');if(nw)nw.onclick=()=>importNow(true);
    const st=el('hc-set');if(st)st.onclick=()=>{P.openSettings().catch(()=>{})};
  }

  // アプリの中では、リンクでのダウンロードができないので「ファイルに保存」を保存先の選択に置き換える
  function patchDownload(){
    const P=plugin(),btn=el('bk-dl');if(!P||!btn||typeof exportText!=='function')return;
    btn.addEventListener('click',async ev=>{
      ev.stopImmediatePropagation();ev.preventDefault();
      try{const r=await P.saveText({name:'kenko-kiroku-'+todayS()+'.json',text:exportText()});
        if(r&&r.saved){if(typeof markBk==='function')markBk();const m=el('bk-msg');if(m)m.textContent='ファイルに保存しました'}}
      catch(e){const m=el('bk-msg');if(m)m.textContent='保存できませんでした'}
    },true);
  }

  async function start(){
    render();
    if(!plugin())return;
    patchDownload();
    await refreshStatus();render();
    importNow(false);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshStatus().then(()=>{render();importNow(false)})});
  }

  window.KenkoHC={mergeDays,importNow,today:()=>{const x=S.days[todayS()];return x&&x.hc||null}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
