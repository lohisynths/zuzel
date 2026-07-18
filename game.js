const canvas = document.querySelector('#game');
const ctx = canvas.getContext('2d');
const overlay = document.querySelector('#overlay');
const overlayTitle = document.querySelector('#overlayTitle');
const overlayText = document.querySelector('#overlayText');
const soundButton = document.querySelector('#soundButton');
const lapValue = document.querySelector('#lapValue');
const positionValue = document.querySelector('#positionValue');
const timeValue = document.querySelector('#timeValue');

const W = canvas.width, H = canvas.height, CX = W / 2, CY = H / 2;
const OUTER_R = 150, INNER_R = 51, HALF_STRAIGHT = 168, LAPS = 3;
const HEATS_PER_MATCH = 3;
const BASE_SPEED = 98, BASE_TURN_SPEED = 2.15;
const TRAIL_LIFETIME = 3200;
const riders = [
  { color:'#e67671', key:'ControlRight', label:'prawy <CTRL>' },
  { color:'#dddddd', key:'ControlLeft', label:'lewy  <CTRL>' },
  { color:'#d8d24b', key:'AltRight', label:'prawy ALT' },
  { color:'#ad4aa0', key:'AltLeft', label:'lewy  ALT' },
];
let bikes = [], pressed = new Set(), state = 'setup', setupStage = 'speed', setupInput = '';
let programSpeed = 1, playerCount = 1, raceNo = 1;
let scores = [0,0,0,0], eliminationCounter = 0, heatWinner = -1;
let playerNames=['Zawodnik 1','Zawodnik 2','Zawodnik 3','Zawodnik 4'];
let nameIndex=0, scoringMode='b';
let heatPoints=[0,0,0,0], trackRecord=null, matchBestTime=null;
let startTime = 0, last = performance.now(), soundOn = true, audio;

function stadiumDistance(x, y) {
  const nearestX = Math.max(CX - HALF_STRAIGHT, Math.min(CX + HALF_STRAIGHT, x));
  return Math.hypot(x - nearestX, y - CY);
}

function onTrack(x, y) {
  const d = stadiumDistance(x, y);
  return d > INNER_R + 6 && d < OUTER_R - 6;
}

function prepareRace() {
  const {centers,slotOrder}=startGridGeometry();
  bikes = riders.slice(0, playerCount).map((r, i) => ({
    ...r, x: CX - 20, y: centers[slotOrder[i]], angle: 0,
    lap: 1, progress: 0, lastProgress: 0, alive: true, finished: false,
    trail: [], place: 0, riderIndex:i, eliminatedAt:0, eliminationOrder:0,
  }));
  pressed.clear();eliminationCounter=0;heatWinner=-1;heatPoints=[0,0,0,0];state='ready';
  lapValue.textContent = `1 / ${LAPS}`; positionValue.textContent = '—';
  timeValue.textContent = '00:00.000'; beep(180, .08);
}

function beginRace() {
  if (state !== 'ready') return;
  const now=performance.now();
  bikes.forEach(b => { b.trail.push({x:b.x,y:b.y,born:now}); b.lastProgress=courseProgress(b.x,b.y); });
  state='racing'; startTime=performance.now();
}

function beep(freq, duration = .05) {
  if (!soundOn) return;
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = 'square'; osc.frequency.value = freq;
  gain.gain.setValueAtTime(.025, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration);
  osc.connect(gain).connect(audio.destination); osc.start(); osc.stop(audio.currentTime + duration);
}

// Continuous clockwise position around the stadium, used only for laps and ranking.
function courseProgress(x, y) {
  const topY = CY - (INNER_R + OUTER_R) / 2;
  const bottomY = CY + (INNER_R + OUTER_R) / 2;
  const midR = (INNER_R + OUTER_R) / 2;
  const straightLength = HALF_STRAIGHT * 2;
  const arcLength = Math.PI * midR;
  const total = straightLength * 2 + arcLength * 2;
  let distance;
  if (x >= CX + HALF_STRAIGHT) {
    const a = Math.atan2(y - CY, x - (CX + HALF_STRAIGHT));
    distance = straightLength + (a + Math.PI / 2) * midR;
  } else if (y >= CY && x < CX + HALF_STRAIGHT && x > CX - HALF_STRAIGHT) {
    distance = straightLength + arcLength + (CX + HALF_STRAIGHT - x);
  } else if (x <= CX - HALF_STRAIGHT) {
    let a = Math.atan2(y - CY, x - (CX - HALF_STRAIGHT));
    if (a < Math.PI / 2) a += Math.PI * 2;
    distance = straightLength * 2 + arcLength + (a - Math.PI / 2) * midR;
  } else {
    distance = x - (CX - HALF_STRAIGHT);
  }
  const clockwise = ((distance % total) + total) % total / total;
  return ((1 - clockwise + .5) % 1 + 1) % 1;
}

function crash(b) {
  if (!b.alive) return;
  b.alive=false;
  b.eliminatedAt=performance.now()-startTime;
  b.eliminationOrder=++eliminationCounter;
  beep(90,.18);
}

function update(dt) {
  if (state !== 'racing') return;
  const speedFactor=1+(programSpeed-1)*.1;

  bikes.forEach(b => {
    if (!b.alive || b.finished) return;
    if (pressed.has(b.key)) b.angle -= BASE_TURN_SPEED * speedFactor * dt;
    b.x += Math.cos(b.angle) * BASE_SPEED * speedFactor * dt;
    b.y += Math.sin(b.angle) * BASE_SPEED * speedFactor * dt;

    const p = courseProgress(b.x, b.y);
    // Crossing from the end of the course back to its beginning completes a lap.
    if (b.lastProgress > .82 && p < .18) {
      b.lap++;
      if (b.lap > LAPS) {
        b.finished=true;b.place=bikes.filter(x=>x.finished).length;
        b.eliminatedAt=performance.now()-startTime;b.eliminationOrder=++eliminationCounter;
        beep(620,.22);
      }
    }
    b.lastProgress = p; b.progress = (b.lap - 1) + p;
    const now=performance.now();
    b.trail.push({x:b.x, y:b.y, born:now});
    while(b.trail.length && now-b.trail[0].born>TRAIL_LIFETIME)b.trail.shift();
    if (!onTrack(b.x, b.y)) crash(b);
  });

  const active = bikes.filter(b => b.alive && !b.finished);
  const leader = [...bikes].sort((a,b) => b.progress-a.progress)[0];
  lapValue.textContent = `${Math.min(LAPS, leader.lap)} / ${LAPS}`;
  positionValue.textContent = `${active.length} W GRZE`;
  timeValue.textContent = formatTime(performance.now() - startTime);
  if (!active.length) finishRace();
}

function finishRace() {
  state='finished';
  let winner;
  if(scoringMode==='a'){
    winner=bikes.filter(b=>b.finished).sort((a,b)=>a.place-b.place)[0];
  }else{
    winner=[...bikes].sort((a,b)=>
      b.eliminatedAt-a.eliminatedAt || b.eliminationOrder-a.eliminationOrder || b.progress-a.progress
    )[0];
  }
  heatWinner=winner?.riderIndex ?? -1;
  if(heatWinner>=0){heatPoints[heatWinner]=1;scores[heatWinner]++;}
  const finishTimes=bikes.filter(b=>b.finished).map(b=>b.eliminatedAt);
  if(finishTimes.length){
    const best=Math.min(...finishTimes);
    matchBestTime=matchBestTime===null?best:Math.min(matchBestTime,best);
    trackRecord=trackRecord===null?best:Math.min(trackRecord,best);
  }
  overlayTitle.textContent = 'Koniec - <ESC>';
}

function formatTime(ms) {
  ms = Math.max(0, ms);
  return `${Math.floor(ms/60000).toString().padStart(2,'0')}:${Math.floor(ms/1000%60).toString().padStart(2,'0')}.${Math.floor(ms%1000).toString().padStart(3,'0')}`;
}

function stadiumPath(radius) {
  ctx.beginPath();
  ctx.moveTo(CX-HALF_STRAIGHT, CY-radius);
  ctx.lineTo(CX+HALF_STRAIGHT, CY-radius);
  ctx.arc(CX+HALF_STRAIGHT,CY,radius,-Math.PI/2,Math.PI/2);
  ctx.lineTo(CX-HALF_STRAIGHT,CY+radius);
  ctx.arc(CX-HALF_STRAIGHT,CY,radius,Math.PI/2,Math.PI*1.5);
  ctx.closePath();
}

function bgiGlyph(char){
  const replacements={'ą':'a','Ą':'A','ć':'c','Ć':'C','ę':'e','Ę':'E','ł':'l','Ł':'L','ń':'n','Ń':'N','ó':'o','Ó':'O','ś':'s','Ś':'S','ż':'z','Ż':'Z','ź':'z','Ź':'Z'};
  return BGI_SANS[char] || BGI_SANS[replacements[char]] || BGI_SANS['?'];
}

function measureBgiText(text,scaleX){
  return [...text].reduce((sum,char)=>sum+(bgiGlyph(char)?.[0] || 12)+2,0)*scaleX;
}

function drawBgiText(text,x,y,scaleX=.88,scaleY=1.1,color='#91b858'){
  let pen=x-measureBgiText(text,scaleX)/2;
  const top=y-(28*scaleY)/2;
  ctx.save();ctx.lineWidth=1;ctx.lineCap='butt';ctx.lineJoin='miter';
  let charIndex=0;
  for(const char of text){
    ctx.strokeStyle=typeof color==='function'?color(char,charIndex):color;
    const glyph=bgiGlyph(char);
    if(!glyph){charIndex++;continue;}
    const [width,data]=glyph;
    for(let i=0;i<data.length;i+=4){
      ctx.beginPath();
      ctx.moveTo(pen+data[i]*scaleX,top+(data[i+1]-14)*scaleY);
      ctx.lineTo(pen+data[i+2]*scaleX,top+(data[i+3]-14)*scaleY);
      ctx.stroke();
    }
    pen+=(width+2)*scaleX;
    charIndex++;
  }
  ctx.restore();
}

function drawMatchOver(){
  ctx.save();
  const promptColor='#a96a72',hotkeyColor='#d8d24b';
  drawBgiText('Jeszcze jeden mecz ?',CX,CY-18,.82,1.08,promptColor);
  drawBgiText('(Tak/Nie/Menu)',CX,CY+24,.9,1.12,
    char=>['T','N','M'].includes(char)?hotkeyColor:promptColor);
  ctx.restore();
}

function drawTrack() {
  ctx.fillStyle='#003652'; ctx.fillRect(0,0,W,H);
  stadiumPath(OUTER_R);
  ctx.fillStyle='#000'; ctx.fill();
  ctx.strokeStyle='#fff'; ctx.lineWidth=4; ctx.stroke();
  stadiumPath(INNER_R);
  ctx.fillStyle='#003652'; ctx.fill();
  ctx.strokeStyle='#fff'; ctx.lineWidth=4; ctx.stroke();

  let message = `Bieg nr ${raceNo}. Okrążenie: 1`;
  if (state === 'racing') {
    const leader=[...bikes].sort((a,b)=>b.progress-a.progress)[0];
    message=`Bieg nr ${raceNo}. Okrążenie: ${Math.min(LAPS,leader?.lap || 1)}`;
  } else if (state === 'ready') message=`Bieg nr ${raceNo}. Start - <ENTER>`;
  if(!['finished','match_over','goodbye'].includes(state))drawBgiText(message,CX,CY);

  if (state==='ready') drawStartingGrid();
  if(state==='finished')drawResults();
  if(state==='match_over')drawMatchOver();
  if(state==='goodbye')drawBgiText('Koniec',CX,CY);
}

function resultTime(value){
  return value===null?'(brak)':`${(value/1000).toFixed(2)} sek.`;
}

function drawResults(){
  ctx.save();
  ctx.textAlign='left';ctx.font='bold 13px "Courier New", monospace';ctx.fillStyle='#ddd';
  const recordX=CX-110;
  ctx.fillText(`Dzisiejszy rekord toru: ${resultTime(trackRecord)}`,recordX,48);
  ctx.fillText(`Najlepszy  czas  meczu: ${resultTime(matchBestTime)}`,recordX,68);

  ctx.textAlign='center';ctx.font='bold 13px "Courier New", monospace';ctx.fillStyle='#ddd';
  ctx.fillText('Koniec - <ESC>',CX,CY-33);
  ctx.font='bold 12px "Courier New", monospace';
  const nameRight=CX-38;
  const scoreLeft=CX-32;
  const startY=CY-17;
  for(let i=0;i<playerCount;i++){
    ctx.fillStyle=riders[i].color;
    ctx.textAlign='right';
    ctx.fillText(playerNames[i].slice(0,18),nameRight,startY+i*17);
    ctx.textAlign='left';
    ctx.fillText(`- ${String(scores[i]).padStart(3,' ')} pkt. (${String(heatPoints[i]).padStart(2,' ')})`,scoreLeft,startY+i*17);
  }
  ctx.restore();
}

function drawStartingGrid() {
  const {x,top,bottom,dividers,centers,slotOrder}=startGridGeometry();
  ctx.lineWidth=1;
  ctx.strokeStyle='#ad4aa0';
  ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();
  dividers.forEach(y=>{
    ctx.beginPath();ctx.moveTo(x-15,y);ctx.lineTo(x,y);ctx.stroke();
  });
  ctx.font='10px "Courier New", monospace';ctx.textAlign='right';
  for(let i=0;i<playerCount;i++) {
    const y=centers[slotOrder[i]];
    ctx.fillStyle=riders[i].color;ctx.fillText(String(i+1),x-21,y+3);
    ctx.strokeStyle=riders[i].color;ctx.beginPath();ctx.moveTo(x-18,y);ctx.lineTo(x,y);ctx.stroke();
  }
}

function startGridGeometry(){
  const x=CX;
  const top=CY+INNER_R+3;
  const bottom=CY+OUTER_R-3;
  const height=bottom-top;
  return {
    x,top,bottom,
    dividers:[1,2,3].map(i=>top+height*i/4),
    centers:[0,1,2,3].map(i=>top+height*(i+.5)/4),
    // W nagraniu zawodnik nr 1 zaczyna w drugim polu.
    slotOrder:[1,2,0,3],
  };
}

function drawSetup() {
  ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  ctx.textAlign='left';ctx.font='16px "Courier New", monospace';ctx.fillStyle='#ddd';
  const speedValue=setupStage==='speed'?setupInput:String(programSpeed);
  const playerValue=setupStage==='players'?setupInput:'';
  const lines=[
    {text:'Żużel  wersja 1.71 (PII compatible). FreeWare. ZUZEL /? - pomoc.'},
    {text:'Autor: Piotr Kamiński. <e-mail: pkam@infocomp.torun.pl>'},
    {text:''},
    {text:'Wprowadź dane. Polskie znaki z ALT.'},
    {text:`Podaj prędkość działania programu (1-9) - ${speedValue}`},
  ];
  let cursorLine=4,cursorPrompt=lines[4].text;
  if(setupStage!=='speed'){
    lines.push({text:`Podaj ilość zawodników: (1-4) - ${setupStage==='players'?playerValue:playerCount}`});
    cursorLine=5;cursorPrompt=lines[5].text;
  }
  if(setupStage==='name'||setupStage==='scoring'){
    for(let i=0;i<playerCount;i++){
      if(i<nameIndex||setupStage==='scoring')lines.push({text:`Podaj imię ${i+1} zawodnika (${riders[i].label}) - ${playerNames[i]}`,color:riders[i].color});
      else if(i===nameIndex){
        const text=`Podaj imię ${i+1} zawodnika (${riders[i].label}) - `;
        lines.push({text,color:riders[i].color,input:setupInput});cursorLine=lines.length-1;cursorPrompt=text;
      }
    }
  }
  if(setupStage==='scoring'){
    lines.push({text:''},{text:'Wybierz zasady punktacji:'},
      {text:'   a) punkty otrzymują tylko zawodnicy, którzy ukończą bieg'},
      {text:'   b) punktacja według kolejności upadków'});
    const text=`                                      (a/b) ? ${setupInput}`;
    lines.push({text});cursorLine=lines.length-1;cursorPrompt=text;
  }
  let nameInputBox=null;
  lines.forEach((line,i)=>{
    const baseline=24+i*20;
    ctx.fillStyle=line.color||'#ddd';ctx.fillText(line.text,4,baseline);
    if(line.input!==undefined){
      const x=4+ctx.measureText(line.text).width;
      const width=168;
      ctx.fillStyle='#0000aa';ctx.fillRect(x,baseline-16,width,18);
      ctx.fillStyle='#ddd';ctx.fillText(line.input,x+2,baseline);
      nameInputBox={x:x+2,y:baseline-16,width:width-4,value:line.input};
    }
  });
  if(Math.floor(performance.now()/500)%2===0){
    ctx.fillStyle='#fff';
    if(nameInputBox){
      const cursorX=Math.min(nameInputBox.x+ctx.measureText(nameInputBox.value).width,nameInputBox.x+nameInputBox.width-9);
      ctx.fillRect(cursorX,nameInputBox.y,9,17);
    }else{
      ctx.fillRect(4+ctx.measureText(cursorPrompt).width+2,24+cursorLine*20-16,9,17);
    }
  }
}

function drawBike(b) {
  ctx.strokeStyle=b.color;ctx.lineWidth=2.5;ctx.globalAlpha=1;
  ctx.beginPath();
  b.trail.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
  ctx.stroke();
}

function draw() {
  if(state==='setup'){drawSetup();return;}
  drawTrack(); bikes.forEach(drawBike);
}

function frame(now) { const dt=Math.min(.04,(now-last)/1000);last=now;update(dt);draw();requestAnimationFrame(frame); }
addEventListener('keydown',e=>{
  if(state==='setup'){
    e.preventDefault();
    if(e.key==='Backspace'||e.key==='Delete')setupInput=setupInput.slice(0,-1);
    else if(setupStage==='speed'&&/^[1-9]$/.test(e.key))setupInput=e.key;
    else if(setupStage==='players'&&/^[1-4]$/.test(e.key))setupInput=e.key;
    else if(setupStage==='name'&&e.key.length===1&&!e.ctrlKey&&!e.metaKey&&setupInput.length<18)setupInput+=e.key;
    else if(setupStage==='scoring'&&/^[abAB]$/.test(e.key))setupInput=e.key.toLowerCase();
    else if(e.key==='Enter'&&setupInput){
      if(setupStage==='speed'){
        programSpeed=Number(setupInput);setupInput='';setupStage='players';
      }else if(setupStage==='players'){
        playerCount=Number(setupInput);setupInput='';nameIndex=0;setupStage='name';
      }else if(setupStage==='name'){
        playerNames[nameIndex]=setupInput.trim()||`Zawodnik ${nameIndex+1}`;
        setupInput='';nameIndex++;
        if(nameIndex>=playerCount)setupStage='scoring';
      }else if(setupStage==='scoring'){
        scoringMode=setupInput;scores=[0,0,0,0];heatPoints=[0,0,0,0];
        trackRecord=null;matchBestTime=null;raceNo=1;prepareRace();
      }
    }else if(e.key==='Enter'&&setupStage==='name'){
      playerNames[nameIndex]=`Zawodnik ${nameIndex+1}`;nameIndex++;
      if(nameIndex>=playerCount)setupStage='scoring';
    }
    return;
  }
  if(state==='ready' && e.code==='Enter'){e.preventDefault();beginRace();return;}
  if(state==='finished' && e.code==='Escape'){
    if(raceNo>=HEATS_PER_MATCH)state='match_over';
    else{raceNo++;prepareRace();}
    return;
  }
  if(state==='match_over'){
    if(e.code==='KeyT'){
      scores=[0,0,0,0];heatPoints=[0,0,0,0];matchBestTime=null;raceNo=1;prepareRace();
    }else if(e.code==='KeyN'){
      state='goodbye';
    }else if(e.code==='KeyM'){
      state='setup';setupStage='speed';setupInput='';nameIndex=0;
    }
    return;
  }
  if(state==='goodbye'&&e.code==='KeyM'){
    state='setup';setupStage='speed';setupInput='';nameIndex=0;return;
  }
  if(riders.some(r=>r.key===e.code)){e.preventDefault();pressed.add(e.code);}
  if(e.code==='KeyR'){raceNo=1;scores=[0,0,0,0];heatPoints=[0,0,0,0];matchBestTime=null;prepareRace();}
});
addEventListener('keyup',e=>pressed.delete(e.code));
canvas.addEventListener('pointerdown',()=>canvas.focus());
soundButton.addEventListener('click',()=>{soundOn=!soundOn;soundButton.textContent=`DŹWIĘK: ${soundOn?'WŁ.':'WYŁ.'}`;});
canvas.focus();
draw();requestAnimationFrame(frame);
