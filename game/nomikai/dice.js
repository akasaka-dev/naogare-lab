'use strict';
/* 本の上を転がる立体サイコロ。出目は呼ぶ側が先に決めて、その面で止める */
const PIPS={1:[4],2:[2,6],3:[2,4,6],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
const FACE_AT={1:'',6:'rotateY(180deg)',2:'rotateY(90deg)',5:'rotateY(-90deg)',3:'rotateX(90deg)',4:'rotateX(-90deg)'};
const SHOW={1:[0,0],6:[0,180],2:[0,-90],5:[0,90],3:[-90,0],4:[90,0]}; /* その目を手前に向ける回転 [x,y] */

function makeDie(){
  const cube=document.createElement('div');cube.className='cube';
  for(let v=1;v<=6;v++){
    const f=document.createElement('div');f.className='side n'+v;
    f.style.transform=`${FACE_AT[v]} translateZ(calc(var(--die) / 2))`;
    for(let i=0;i<9;i++){const c=document.createElement('i');if(PIPS[v].includes(i))c.className='pip';f.appendChild(c);}
    cube.appendChild(f);
  }
  return cube;
}

/* roll = {title, values:[...], note, ok} 。クリックで早送り */
function throwOne(roll){
  return new Promise(resolve=>{
    const stage=document.createElement('div');stage.id='stage';
    document.body.appendChild(stage);
    const r=$('book').getBoundingClientRect();
    const size=Math.round(Math.min(72,r.width/6));
    stage.style.setProperty('--die',size+'px');
    const n=roll.values.length,gap=size*1.7,cx=r.left+r.width/2,cy=r.top+r.height*.52;
    const anims=roll.values.map((v,i)=>{
      const x=cx+(i-(n-1)/2)*gap-size/2+(Math.random()-.5)*size*.3, y=cy+(Math.random()-.5)*size*.8;
      const die=document.createElement('div');die.className='die';
      const shadow=document.createElement('div');shadow.className='shadow';
      const tilt=document.createElement('div');tilt.className='tilt';
      const cube=makeDie();tilt.appendChild(cube);die.appendChild(tilt);stage.append(shadow,die);
      const sx=r.right+size*(1+i*.6), sy=cy-r.height*.18, dur=1250+i*130;
      const at=(px,py,s=1)=>`translate(${px}px,${py}px) scale(${s})`;
      const path=[[0,sx,sy,1.35],[.34,x+(sx-x)*.45,y+size*.4,1],[.52,x+(sx-x)*.27,y-size*1.1,1.18],[.7,x+(sx-x)*.12,y+size*.15,1],[.83,x+(sx-x)*.05,y-size*.35,1.06],[1,x,y,1]];
      die.animate(path.map(([o,px,py,s])=>({offset:o,transform:at(px,py,s),easing:'ease-in-out'})),{duration:dur,fill:'forwards'});
      shadow.animate(path.map(([o,px])=>({offset:o,transform:at(px,y+size*.7),opacity:.15+o*.25})),{duration:dur,fill:'forwards'});
      /* 転がる間は斜めから見て立体に、止まる時は真上から見て出目を読みやすくする */
      const slant='rotateX(-20deg) rotateY(14deg)';
      tilt.animate([{offset:0,transform:slant},{offset:.7,transform:slant},{offset:1,transform:'rotateX(0deg) rotateY(0deg)'}],{duration:dur,fill:'forwards'});
      const [rx,ry]=SHOW[v],spin=()=>(2+Math.floor(Math.random()*2))*360;
      const z=(Math.random()-.5)*30;
      return cube.animate([
        {transform:`rotateZ(${z+spin()}deg) rotateX(${rx+spin()}deg) rotateY(${ry+spin()}deg)`},
        {transform:`rotateZ(${z}deg) rotateX(${rx}deg) rotateY(${ry}deg)`}
      ],{duration:dur,easing:'cubic-bezier(.2,.6,.3,1)',fill:'forwards'});
    });
    let landed=false,closed=false,timer;
    const close=()=>{if(closed)return;closed=true;clearTimeout(timer);stage.classList.add('out');setTimeout(()=>{stage.remove();resolve();},200);};
    const land=()=>{
      if(landed)return;landed=true;clearTimeout(timer);
      stage.querySelectorAll('*').forEach(e=>e.getAnimations().forEach(a=>a.finish()));
      const sum=roll.values.reduce((a,b)=>a+b,0);
      const box=document.createElement('div');box.className='result'+(roll.ok===true?' ok':roll.ok===false?' ng':'');
      const head=document.createElement('small');head.textContent=roll.title;
      const big=document.createElement('b');big.textContent=roll.ok===undefined?sum:roll.ok?'成功':'失敗';
      const note=document.createElement('span');note.textContent=(n>1?roll.values.join(' + ')+' = ':'出目 ')+sum+(roll.note?'　'+roll.note:'');
      box.append(head,big,note);
      box.style.left=cx+'px';box.style.top=(cy+size*1.8)+'px';
      stage.appendChild(box);
      timer=setTimeout(close,1500);
    };
    stage.addEventListener('pointerdown',()=>landed?close():land());
    timer=setTimeout(land,1250+(n-1)*130+150);
  });
}

/* 判定の前に、成功の条件を全画面で見せる。読者がボタンを押すまで振らない */
function showGate(roll){
  return new Promise(resolve=>{
    const gate=document.createElement('div');gate.id='gate';
    const n=roll.values.length;
    gate.innerHTML=`<div class="paper" role="dialog" aria-label="${roll.title}">
      <h3>${R(roll.title)}</h3>
      <p>${R(`サイコロ${n}個の合計が`)}</p>
      <p class="need"><b>${roll.need}</b>${R('以下なら成功')}</p>
      <p>${R(`今の${roll.stat}は${roll.need}。`)}${roll.stat==='運'?'<br>'+R('運は、この一振りで1減る。'):''}</p>
      <button>${R('願いを込めて振る')}</button>
    </div>`;
    document.body.appendChild(gate);
    const btn=gate.querySelector('button');
    /* 直前の選択肢の二度押しで、読む前に振ってしまわないように少し待つ */
    setTimeout(()=>{gate.classList.add('ready');btn.focus({preventScroll:true});},600);
    btn.onclick=()=>{if(!gate.classList.contains('ready'))return;btn.onclick=null;gate.classList.add('out');setTimeout(()=>{gate.remove();resolve();},250);};
  });
}

async function throwDice(rolls){
  view.busy=true;
  for(const r of rolls){if(r.need!==undefined)await showGate(r);await throwOne(r);}
  view.busy=false;
}
