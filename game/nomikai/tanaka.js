'use strict';
/* 幹事・田中からのメール。エンディングを集めた数だけ、「最初から読み直す」の後に1通ずつ届く */
const MAIL_KEY='nomikai.mail';
const TANAKA_TITLE='幹事・田中の異世界宴会録';
const MAILS=[
  ['遅れています','すみません、少し遅れます。もし間に合わなかったら、幹事をお願いします！'],
  ['道に迷いました','駅前にいるはずなのですが、月が二つ見えます。'],
  ['領収書の件','こちらは金貨払いです。経理の鈴木さんは認めてくれるでしょうか。'],
  ['幹事になりました','王様主催の打ち上げを任されました。エルフは肉を食べず、ドワーフは飲み放題で店を潰します。'],
  ['状況説明','なんか電波状態がいいようなので、書き溜めていた記録を全部送っておきます。なんであなたしか送れないのかもわかりませんが、もしかしたら帰れないのか……家族や部長には謝っておいてください。']
];
const delivered=()=>{try{return Math.min(MAILS.length,Number(localStorage.getItem(MAIL_KEY))||0);}catch(e){return 0;}};

function tanakaBox(html){
  const box=$('mail');box.innerHTML=`<div class="card" role="dialog">${html}</div>`;box.hidden=false;
  box.querySelector('button').focus({preventScroll:true});
  return box.querySelector('button');
}
const closeBox=()=>{$('mail').hidden=true;};

/* 隠しストーリーは5通目で存在が分かり、読めるのは全エンディングを見てから */
const UNLOCK_KEY='nomikai.unlocked';
const total=()=>Object.keys(ENDINGS).length;
const found=()=>Object.keys(ENDINGS).filter(k=>seen().includes(k)).length;
const readable=()=>delivered()>=MAILS.length&&found()>=total();

function notice(text,after){
  tanakaBox(`<p class="body unlock">${R(text)}</p><button>閉じる</button>`).onclick=()=>{closeBox();showTanakaButton();after&&after();};
}
/* 解放のお知らせは一度だけ */
function announceUnlock(){
  if(!readable())return false;
  try{if(localStorage.getItem(UNLOCK_KEY))return false;localStorage.setItem(UNLOCK_KEY,'1');}catch(e){return false;}
  notice(`隠しストーリー「${TANAKA_TITLE}」が解放されました。`);
  return true;
}

/* まだ届けていないメールがあれば1通だけ見せる */
function deliverMail(){
  if(TANAKA)return;
  const n=delivered();
  if(n>=Math.min(MAILS.length,seen().length)){announceUnlock();return;}
  const [subject,body]=MAILS[n];
  try{localStorage.setItem(MAIL_KEY,n+1);}catch(e){}
  tanakaBox(`<p class="from">${R('新着メール')}　${n+1}／${MAILS.length}</p><p class="from">${R('差出人：田中')}</p><h3>${R(subject)}</h3><p class="body">${R(body)}</p><button>閉じる</button>`)
    .onclick=()=>{
      closeBox();
      if(n+1<MAILS.length||announceUnlock())return;
      notice(`隠しストーリー「${TANAKA_TITLE}」を見つけました。全部で${total()}のエンディングをすべて見ると読めます。（今は${found()}）`);
    };
}

function showTanakaButton(){
  if(TANAKA)return;
  $('coverListBtn').hidden=!found();
  const b=$('tanakaBtn');b.hidden=delivered()<MAILS.length;
  b.querySelector('small').textContent=readable()?'':`あと${total()-found()}エンディングで読めます`;
}

function setupTanaka(){
  $('tanakaBtn').onclick=()=>{
    $('tanakaState').textContent=readable()?'二つの月の打ち上げ':`全エンディングを見ると読めます\n（${found()}／${total()}）`;
    $('tanakaRead').hidden=!readable();
    $('tanaka').hidden=false;$('tanakaBack').focus({preventScroll:true});
  };
  $('coverListBtn').onclick=()=>showZukan(true);
  $('tanakaRead').onclick=()=>{location.href='?tanaka';};
  $('tanakaBack').onclick=()=>{$('tanaka').hidden=true;};
  showTanakaButton();
}
