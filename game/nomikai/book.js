'use strict';
/* 本の見た目：縦書き、ふりがな、ページめくり。物語と判定は index.html 側 */
const R=t=>ruby(String(t)).replace(/\d+/g,m=>m.length<3?`<span class="tcy">${m}</span>`:m); /* 二けたまでは縦中横 */
const view={flow:null,page:0,count:1,scene:null,choices:[],m:null,busy:false};

function metrics(){
  /* 携帯の横向きなど高さが低い画面では、操作欄を左右に置いて本に高さを使う（CSSの max-height:500px と対） */
  if(innerHeight<=500&&innerWidth>innerHeight){
    const room=innerWidth-236,spread=room>=500,fs=15,L=31,pad=14;
    const pw=Math.floor(Math.min(spread?room/2:room,480)),ph=innerHeight-12;
    return {spread,fs,L,pw,ph,W:Math.floor((pw-2*pad)/L)*L,H:Math.floor((ph-44)/fs)*fs};
  }
  const spread=innerWidth>=820&&innerWidth>innerHeight;
  const fs=innerWidth<500?17:18,L=Math.round(fs*2.1),pad=innerWidth<500?14:28;
  const pw=Math.floor(Math.min(spread?(innerWidth-48)/2:innerWidth-16,480));
  const ph=Math.floor(Math.min(innerHeight-112,760));
  return {spread,fs,L,pw,ph,W:Math.floor((pw-2*pad)/L)*L,H:Math.floor((ph-76)/fs)*fs};
}

function buildHTML(){
  let h='';
  view.choices=[];
  const p=(t,cls)=>t.split('\n').filter(x=>x.trim()).forEach(x=>{h+=`<p class="${cls||(x.startsWith('「')?'talk':'')}">${R(x)}</p>`;});
  const h2=(t,cls)=>{h+=`<h2 class="keep ${cls||''}">${R(t)}</h2>`;};
  const choice=(label,attr)=>{h+=`<div class="keep choice" ${attr}>${R(label)}</div>`;};
  if(msg)h+=`<p class="msg">${R(msg.replace(/　+$/,''))}</p>`;
  if(tale){p(tale);h+='<p class="sep">＊</p>';}
  if(S.scene==='end'){
    const [name,text]=ENDINGS[S.ending];
    h2(`エンディング「${name}」`);p(text);
    /* リストは本の中身ではないので、本文に混ぜず別の画面で開く */
    choice(`エンディングリストを見る（${seen().length}／${Object.keys(ENDINGS).length}）`,'data-act="zukan"');
  }else{
    const s=SCENES[S.scene]();
    h2(s.h,S.scene==='title'?'title':'');if(s.sub)h2(s.sub,'sub');p(s.t);
    if(s.note)h+=`<div class="keep note">${s.note.split('\n').map(R).join('<br>')}</div>`; /* 枠ごと同じページに置く */
    view.choices=s.c.filter(c=>!c.off);
    view.choices.forEach((c,i)=>choice(c.label,`data-i="${i}"`));
  }
  if(S.scene==='end')choice('最初から読み直す','data-act="restart"');
  if(history.length&&S.scene!=='dice'&&marks)choice(`こっそり一つ戻る（あと${marks}回）`,'data-act="back"');
  return h;
}

/* 本文を組み、見出しと選択肢がページをまたがないように送る */
function layout(){
  const m=view.m=metrics(),root=document.documentElement.style;
  for(const [k,v] of Object.entries({fs:m.fs,L:m.L,pw:m.pw,ph:m.ph,W:m.W,H:m.H}))root.setProperty('--'+k,v+'px');
  const box=document.createElement('div');box.className='measure';
  const flow=document.createElement('div');flow.className='flow';flow.innerHTML=buildHTML();
  box.appendChild(flow);document.body.appendChild(box);
  for(const e of flow.querySelectorAll('.keep')){
    const start=flow.offsetWidth-(e.offsetLeft+e.offsetWidth),end=start+e.offsetWidth-1;
    if(e.offsetWidth<=m.W&&Math.floor(start/m.W)!==Math.floor(end/m.W)){
      const gap=document.createElement('div');gap.style.width=(Math.ceil((start+1)/m.W)*m.W-start)+'px';
      e.before(gap);
    }
  }
  view.count=Math.max(1,Math.ceil(flow.offsetWidth/m.W));
  /* 各選択肢が何ページ目にあるか */
  box.appendChild(flow);document.body.appendChild(box);
  view.choicePages=([...flow.querySelectorAll('.choice')].map(e=>Math.floor((flow.offsetWidth-(e.offsetLeft+e.offsetWidth))/m.W)));
  box.remove();view.flow=flow;
}

function pageEl(flow,k,side){
  const page=document.createElement('div');page.className='page '+side;
  const v=document.createElement('div');v.className='view';
  if(flow){
    const f=flow.cloneNode(true);f.style.transform=`translateX(${k*view.m.W}px)`;v.appendChild(f);
    if(k<flow.pages){
      const n=document.createElement('span');n.className='folio';n.textContent=k+1;page.appendChild(n);
    }
  }
  page.appendChild(v);return page;
}

/* いま開いている面を組み立てる。見開きは右が先、左が次 */
function faces(flow,k){
  return view.m.spread?[pageEl(flow,k,'right'),pageEl(flow,k+1,'left')]:[pageEl(flow,k,'single')];
}

let shown=null; /* {flow,page} */
function draw(dir){
  const book=$('book'),m=view.m;
  view.flow.pages=view.count;
  const now={flow:view.flow,page:view.page};
  const old=shown;shown=now;
  const put=list=>{
    book.textContent='';list.forEach(e=>book.appendChild(e));
    /* めくれる側の端に三角を点滅させる（縦書きの本なので、次は左） */
    for(const [on,cls,ch] of [[view.page+(m.spread?2:1)<view.count,'next','◀'],[view.page>0,'prev','▶']])
      if(on){const a=document.createElement('div');a.className='arrow '+cls;a.textContent=ch;book.appendChild(a);}
    /* 指で読む端末には、最初の場面の1・2ページ目だけ、めくり方を添える */
    if(S.scene==='title'&&view.page<(m.spread?3:2)&&matchMedia('(pointer:coarse)').matches)
      for(const [on,cls,label] of [[view.page+(m.spread?2:1)<view.count,'flick','右へフリックで次の頁 →'],[view.page>0,'flick back','← 左フリックで前の頁']])
        if(on){const t=document.createElement('div');t.className=cls;t.textContent=label;book.appendChild(t);}
    /* 選択肢が途中で切れて、続きに気づけないときだけ知らせる */
    const next=view.page+(m.spread?2:1),at=view.choicePages;
    if(at.some(p=>p>=view.page&&p<next)&&at.some(p=>p>=next)){
      const h=document.createElement('div');h.className='more';h.textContent='◀ 次ページにも選択肢があります';book.appendChild(h);
    }
  };
  const step=m.spread?2:1;
  $('next').disabled=view.page+step>=view.count;
  $('prev').disabled=view.page===0;
  if(!dir||!old||matchMedia('(prefers-reduced-motion: reduce)').matches){put(faces(now.flow,now.page));return;}
  let under,front,back=null,right=false,from=0,to=180;
  if(m.spread){
    const [oR,oL]=faces(old.flow,old.page),[nR,nL]=faces(now.flow,now.page);
    if(dir>0){under=[oR,nL];front=oL;back=nR;}
    else{under=[nR,oL];front=oR;back=nL;right=true;}
  }else if(dir>0){under=faces(now.flow,now.page);front=faces(old.flow,old.page)[0];to=118;}
  else{under=faces(old.flow,old.page);front=faces(now.flow,now.page)[0];from=118;to=0;}
  put(under);
  curl(book,front,back,right,from,to,!m.spread,()=>put(faces(shown.flow,shown.page)));
}

/* 紙を細い短冊に分けて少しずつ曲げ、文字ごとしならせる。短冊0が綴じ目側 */
const STRIPS=12,TURN_MS=950;
function curl(book,front,back,right,from,to,lone,after){
  const m=view.m,w=m.pw/STRIPS,sign=right?-1:1;
  const sheet=document.createElement('div');sheet.className='sheet '+(right?'fromRight':'fromLeft');
  const strips=[];
  let parent=sheet;
  for(let i=0;i<STRIPS;i++){
    const strip=document.createElement('div');strip.className='strip';
    strip.style.width=w+'px';
    strip.style.transformOrigin=right?'left center':'right center';
    strip.style[right?'left':'right']=(i?w:0)+'px';
    const face=(page,cls,x)=>{
      const f=document.createElement('div');f.className='face '+cls;
      const copy=page.cloneNode(true);copy.style.position='absolute';copy.style.top='0';copy.style.left=-x+'px';
      const shade=document.createElement('div');shade.className='shade';
      f.append(copy,shade);strip.appendChild(f);
    };
    /* 表はめくる前の面、裏はめくった先の面の同じ位置 */
    face(front,'front',right?i*w:m.pw-(i+1)*w);
    if(back)face(back,'back',right?m.pw-(i+1)*w:i*w);
    parent.appendChild(strip);parent=strip;strips.push(strip);
  }
  book.appendChild(sheet);view.busy=true;
  const pose=t=>{
    const e=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
    const base=from+(to-from)*e,bend=Math.sin(Math.PI*e)*(to>from?-1:1)*5.5; /* 外側ほど遅れてしなる */
    let angle=0;
    strips.forEach((st,i)=>{
      const local=i?bend:base-bend*STRIPS*.35;
      angle+=local;
      st.style.transform=`rotateY(${sign*local}deg)`;
      st.style.setProperty('--dark',(Math.abs(Math.sin(angle*Math.PI/180))*.28).toFixed(3));
    });
    if(lone)sheet.style.opacity=Math.max(0,Math.min(1,(118-base)/30));
  };
  let start=null,over=false;
  const done=()=>{if(over)return;over=true;view.busy=false;after();};
  const step=now=>{
    if(over||!sheet.isConnected)return;
    if(start===null)start=now;
    const t=Math.min(1,(now-start)/TURN_MS);pose(t);
    if(t<1)requestAnimationFrame(step);else done();
  };
  pose(0);requestAnimationFrame(step);
  setTimeout(()=>{if(sheet.isConnected)done();},TURN_MS+400);
}

function hud(){
  $('hud').hidden=!S.rolls.length;
  const done=S.rolls.length>=3,n=S.rolls.length;
  const hpNow=done?Math.max(0,S.hp):8+S.rolls.slice(0,2).reduce((a,b)=>a+b,0);
  view.max=done?Math.max(view.max||0,hpNow):0;
  /* 変わった数字は赤く光らせる */
  for(const [id,v] of [['hpV',hpNow+(n<2?' + ?':'')],['luckV',String(done?S.luck:'?')]]){
    const e=$(id);if(e.textContent===v)continue;
    const first=!e.textContent;e.textContent=v;
    if(!first){e.classList.remove('changed');void e.offsetWidth;e.classList.add('changed');}
  }
  $('hpBar').style.width=(done?Math.min(100,hpNow/view.max*100):100)+'%';
  $('hpBar').className=done&&hpNow<=8?'low':'';
  $('items').textContent='';
  for(const [k,t] of ITEM_NAMES)
    if(S.items[k]){const e=document.createElement('span');e.textContent=t;$('items').appendChild(e);}
}

/* 本文に出た人物と、分かったことを覚えておく */
function meet(){
  const text='あなた'+tale+(S.scene==='end'?ENDINGS[S.ending].join(''):SCENES[S.scene]().t);
  S.met={...S.met};
  for(const c of CAST){
    if(text.includes(c.key))S.met[c.key]=true;
    c.notes.forEach(([,when],i)=>{if(when.test(text))S.met[c.key+i]=true;});
  }
}

function showCast(open){
  const box=$('cast');box.hidden=!open;
  if(!open)return;
  $('castList').innerHTML=CAST.filter(c=>S.met[c.key]).map(c=>
    `<dt>${R(c.name)}</dt><dd>${R(c.desc)}${c.notes.filter((n,i)=>S.met[c.key+i]).map(n=>`<span>${R(n[0])}</span>`).join('')}</dd>`).join('');
}

/* 共有用の画像。画面の撮影はできないので、今回のエンディングとリストを1枚に描き直す */
let shotBlob=null;
function makeShot(){
  shotBlob=null;
  const cv=document.createElement('canvas');cv.width=1080;cv.height=1200;
  const g=cv.getContext('2d'),serif='"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif';
  const text=(s,x,y,size,color,align='center',max)=>{g.font=`bold ${size}px ${serif}`;g.fillStyle=color;g.textAlign=align;g.fillText(s,x,y,max);};
  g.fillStyle='#f4ecd8';g.fillRect(0,0,1080,1200);
  g.fillStyle='#8a2c1c';g.fillRect(0,0,1080,18);g.fillRect(0,1182,1080,18);
  text(BOOK.title,540,100,BOOK.title.length>8?52:68,'#8a2c1c');
  const cur=S.scene==='end'?S.ending:null;
  text(cur?'今回のエンディング':'集めたエンディング',540,165,30,'#2a2119');
  text(cur?`「${ENDINGS[cur][0]}」`:`${Object.keys(ENDINGS).filter(k=>seen().includes(k)).length}／${Object.keys(ENDINGS).length}`,540,250,68,'#c0210f','center',1000);
  const img=document.querySelector('#coverBtn img');
  if(!img){ /* 田中編は線画の表紙に題字を重ねる */
    g.fillStyle='#1b2850';g.fillRect(50,310,480,720);
    if(tanakaArt.complete&&tanakaArt.naturalWidth)g.drawImage(tanakaArt,50,310,480,720);
    text('幹事・田中の',290,390,44,'#f8e7a8');text('異世界宴会録',290,450,44,'#f8e7a8');}
  else if(img.complete&&img.naturalWidth)g.drawImage(img,50,310,480,480*img.naturalHeight/img.naturalWidth);
  const a=seen(),keys=Object.keys(ENDINGS);
  text(`エンディングリスト　${$('zukanCount').textContent}`,800,345,34,'#8a2c1c');
  keys.forEach((k,i)=>{
    const y=408+i*55,now=k===cur,got=a.includes(k);
    if(now){g.fillStyle='#c0210f1f';g.fillRect(560,y-39,480,52);}
    text(String(i+1),610,y,24,'#8a2c1c','right');
    text(ENDINGS[k][0],635,y,32,got?'#2a2119':'#8c8578','left',355);
    if(got)text('🏅',1035,y,30,'#2a2119','right');
  });
  text(BOOK.sub||'唐揚げにレモンをかけたなら',540,1140,32,'#2a2119');
  if(keys.every(k=>a.includes(k))){ /* 全制覇のハンコ。表紙の右下に斜めに押す */
    g.save();g.translate(450,960);g.rotate(-0.24);g.globalAlpha=.94;
    g.beginPath();g.arc(0,0,128,0,Math.PI*2);g.fillStyle='#f4ecd8';g.fill();
    g.strokeStyle='#c0210f';g.lineWidth=8;g.stroke();g.beginPath();g.arc(0,0,112,0,Math.PI*2);g.lineWidth=3;g.stroke();
    text('全制覇',0,-8,62,'#c0210f');text('PERFECT',0,40,28,'#c0210f');text('CLEAR',0,72,28,'#c0210f');
    g.restore();
  }
  cv.toBlob(b=>{shotBlob=b;},'image/png');
}
/* 指の端末は共有シート（写真への保存や X への画像付き投稿が選べる）、PC はそのまま保存 */
const canShareShot=()=>!matchMedia('(pointer:fine)').matches&&!!navigator.canShare&&navigator.canShare({files:[new File([''],'a.png',{type:'image/png'})]});
function saveShot(){
  if(!shotBlob)return;
  const file=new File([shotBlob],'nomikai.png',{type:'image/png'});
  const download=()=>{const a=document.createElement('a'),u=URL.createObjectURL(shotBlob);a.href=u;a.download=file.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000);};
  if(canShareShot())navigator.share({files:[file]}).catch(e=>{if(e.name!=='AbortError')download();});
  else download();
}

const tanakaArt=new Image();
if(new URLSearchParams(location.search).has('tanaka'))tanakaArt.src='assets/tanaka-cover.webp';
function showZukan(open){
  const box=$('zukan');box.hidden=!open;
  if(!open)return;
  const a=seen(),keys=Object.keys(ENDINGS),cur=S.scene==='end'?S.ending:null;
  $('zukanCount').textContent=`${keys.filter(k=>a.includes(k)).length}／${keys.length}`;
  $('zukanList').innerHTML=keys.map(k=>a.includes(k)
    ?`<li${k===cur?' class="now"':''}><span>${R(ENDINGS[k][0])}</span>${k===cur?'<small>今回</small>':''}</li>`
    :`<li class="unknown"><span>${R(ENDINGS[k][0])}</span></li>`).join('');
  $('zukanList').scrollTop=0;
  $('zukanStamp').hidden=!keys.every(k=>a.includes(k));
  $('shotBtn').textContent=canShareShot()?'画像を保存・共有':'画像を保存';
  makeShot();
  /* 投稿文には今回のエンディングとリストの進みを入れる。手元の確認用アドレスは載せない */
  const where=/^(localhost|127\.)/.test(location.hostname)?'':'\n'+location.origin+location.pathname;
  const count=$('zukanCount').textContent;
  const text=encodeURIComponent((cur?`『${BOOK.title}』でエンディング「${ENDINGS[cur][0]}」にたどり着きました（エンディングリスト ${count}）`:`『${BOOK.title}』のエンディングを ${count} 集めました`)+` #新年会の迷宮${where}`);
  $('shareX').href='https://x.com/intent/post?text='+text;
  $('shareThreads').href='https://www.threads.com/intent/post?text='+text;
}

function render(){
  meet();
  /* サイコロを振っている間以外は、読み進むたびにめくる */
  const turn=view.scene===null||(S.scene==='dice'&&view.scene==='dice')?0:(view.backward?-1:1);
  view.scene=S.scene;view.backward=false;view.page=0;
  hud();
  layout();draw(turn);
}

function turnPage(d){
  if(view.busy)return;
  const k=view.page+d*(view.m.spread?2:1);
  if(k<0||k>=view.count)return;
  view.page=k;draw(d);
}

/* 表紙。押すと右綴じの表紙が開く */
function showCover(){const c=$('cover');c.classList.remove('open');c.hidden=false;}
function openCover(){
  const c=$('cover');if(c.classList.contains('open'))return;
  c.classList.add('open');setTimeout(()=>{if(c.classList.contains('open'))c.hidden=true;},950);
}

function toTitle(ended){
  view.backward=true;restart();showCover();showTanakaButton();
  if(TANAKA)$('coverListBtn').hidden=!seen().length;
  if(ended)deliverMail();
}

function setupBook(){
  $('coverBtn').onclick=openCover;
  let x0=null,swiped=false,finger=false; /* 指やペンは、タップではめくらずフリックだけ */
  const book=$('book');
  book.addEventListener('click',e=>{
    if(swiped){swiped=false;return;}
    if(view.busy)return;
    const c=e.target.closest('.choice');
    if(c){
      if(c.dataset.act==='zukan')showZukan(true);
      else if(c.dataset.act==='back'){view.backward=true;back();}
      else if(c.dataset.act==='restart')toTitle(true);
      else choose(view.choices[+c.dataset.i]);
      return;
    }
    if(finger)return;
    const r=book.getBoundingClientRect();
    turnPage(e.clientX<r.left+r.width/2?1:-1);
  });
  book.addEventListener('pointerdown',e=>{x0=e.clientX;swiped=false;finger=e.pointerType!=='mouse';});
  book.addEventListener('pointerup',e=>{
    if(x0!==null&&Math.abs(e.clientX-x0)>50){swiped=true;turnPage(e.clientX>x0?1:-1);}
    x0=null;
  });
  $('next').onclick=()=>turnPage(1);
  $('prev').onclick=()=>turnPage(-1);
  $('castBtn').onclick=()=>showCast(true);
  /* 表紙に戻ると最初から。読んでいる途中は、押し間違いに備えて確かめる */
  $('titleBtn').onclick=()=>{
    if(view.busy||!$('cover').hidden)return;
    const ended=S.scene==='end';
    if(!ended&&S.scene!=='title'&&!confirm('表紙に戻りますか？\n読んでいる途中の内容は消え、最初からになります。'))return;
    toTitle(ended);
  };
  $('shotBtn').onclick=saveShot;
  $('zukan').addEventListener('click',e=>{if(e.target.id==='zukan'||e.target.id==='zukanClose')showZukan(false);});
  $('cast').addEventListener('click',e=>{if(e.target.id==='cast'||e.target.id==='castClose')showCast(false);});
  $('rubyBtn').onclick=()=>{
    if(view.busy)return;
    const off=document.body.classList.toggle('noruby');
    $('rubyBtn').textContent='ふりがな：'+(off?'なし':'あり');
    view.page=0;layout();draw(0);
  };
  addEventListener('keydown',e=>{if(!$('mail').hidden||!$('tanaka').hidden)return;if(!$('zukan').hidden){if(e.key==='Escape')showZukan(false);return;}if(!$('cover').hidden){if(e.key==='ArrowLeft'){e.preventDefault();openCover();}return;}if(!$('zukan').hidden){if(e.key==='Escape')showZukan(false);return;}if(!$('cast').hidden){if(e.key==='Escape')showCast(false);return;}if(e.key==='ArrowLeft')turnPage(1);else if(e.key==='ArrowRight')turnPage(-1);});
  addEventListener('resize',()=>{view.page=0;layout();draw(0);});
}
