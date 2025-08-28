// Turbo Car — Upgraded Canvas Racer
// No external deps, works on desktop & mobile (serve with any static server).

(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const W0 = canvas.width, H0 = canvas.height; // logical size
  let DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

  // --- Globals / State
  const state = {
    running: false,
    paused: false,
    inMenu: true,
    perfMode: false,
    mute: false,
    difficulty: 'normal',
    t: 0,
    dt: 0,
    score: 0,
    coins: 0,
    speed: 0, // kmh
    nitro: 0, // 0..1
    level: 1,
    lanes: 3,
    roadScroll: 0,
    objects: [],
    particles: [],
    car: null,
    input: { left:false, right:false, up:false, down:false, nitro:false, pause:false },
    lastPauseToggle: 0,
  };

  // --- UI helpers
  const el = (id) => document.getElementById(id);
  const hud = {
    speed: el('speed'),
    nitro: el('nitro'),
    score: el('score'),
    coins: el('coins'),
    highs: el('highscores'),
    menus: {
      root: document.getElementById('menus'),
      main: document.getElementById('menu-main'),
      how: document.getElementById('menu-how'),
      settings: document.getElementById('menu-settings'),
      pause: document.getElementById('menu-pause'),
      gameover: document.getElementById('menu-gameover'),
      goStats: document.getElementById('go-stats'),
    }
  };

  function showMenu(which) {
    for (const panel of hud.menus.root.querySelectorAll('.card')) panel.classList.remove('visible');
    const mapping = {
      main: hud.menus.main,
      how: hud.menus.how,
      settings: hud.menus.settings,
      pause: hud.menus.pause,
      gameover: hud.menus.gameover,
    };
    mapping[which].classList.add('visible');
  }

  // --- Local storage highscores
  function loadScores(){
    try { return JSON.parse(localStorage.getItem('tc_highscores')||'[]') } catch { return [] }
  }
  function saveScores(list){
    try { localStorage.setItem('tc_highscores', JSON.stringify(list.slice(0,10))); } catch {}
  }
  function renderScores(){
    const list = loadScores();
    hud.highs.innerHTML = list.map((s,i)=>`<li>#${i+1} <b>${s.name||'Anonymous'}</b> — ${s.score}</li>`).join('') || '<li>No scores yet</li>';
  }
  renderScores();

  // --- Audio (WebAudio bleeps so we don't need files)
  const Audio = (() => {
    const ctx = new (window.AudioContext||window.webkitAudioContext)();
    let muted = false;
    const play = (type='beep', vol=0.25, duration=0.08, pitch=440) => {
      if (muted) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type === 'hit' ? 'square' : 'sine';
      o.frequency.value = pitch;
      g.gain.value = vol;
      o.connect(g); g.connect(ctx.destination);
      o.start();
      setTimeout(()=>{ o.stop(); }, duration*1000);
      // quick decay
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    };
    return {
      setMuted(v){ muted = v },
      coin(){ play('sine', 0.2, 0.07, 880) },
      nitro(){ play('sine', 0.2, 0.12, 660) },
      hit(){ play('hit', 0.25, 0.12, 110) },
      tick(){ play('sine', 0.12, 0.05, 520) },
      level(){ play('sine', 0.25, 0.2, 740) }
    };
  })();

  // --- Utility
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a,b) => a + Math.random()*(b-a);
  const choice = (arr) => arr[(Math.random()*arr.length)|0];

  // --- Resize for crisp rendering
  function resize(){
    DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * DPR;
    canvas.height = rect.height * DPR;
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  // --- Input (keyboard + touch)
  const keys = new Set();
  const keymap = { ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down', ShiftLeft:'nitro', ShiftRight:'nitro', KeyP:'pause', KeyW:'up', KeyA:'left', KeyS:'down', KeyD:'right' };
  window.addEventListener('keydown', (e)=>{
    if (keymap[e.code]) { keys.add(keymap[e.code]); e.preventDefault(); }
  });
  window.addEventListener('keyup', (e)=>{
    if (keymap[e.code]) { keys.delete(keymap[e.code]); e.preventDefault(); }
  });

  function setupTouch(){
    const t = (id, prop) => {
      const btn = document.getElementById(id);
      const on = (ev)=>{ ev.preventDefault(); keys.add(prop); };
      const off = (ev)=>{ ev.preventDefault(); keys.delete(prop); };
      btn.addEventListener('touchstart', on, {passive:false});
      btn.addEventListener('touchend', off, {passive:false});
      btn.addEventListener('mousedown', on);
      btn.addEventListener('mouseup', off);
      btn.addEventListener('mouseleave', off);
    };
    t('t-left','left'); t('t-right','right'); t('t-up','up'); t('t-down','down'); t('t-nitro','nitro');
    document.getElementById('t-pause').addEventListener('click', ()=>togglePause());
  }
  setupTouch();

  // --- Buttons / Menus
  document.getElementById('btn-play').onclick = () => start();
  document.getElementById('btn-settings').onclick = () => showMenu('settings');
  document.getElementById('btn-how').onclick = () => showMenu('how');
  for (const b of document.querySelectorAll('[data-back="main"]')) b.onclick = ()=>showMenu('main');
  document.getElementById('btn-resume').onclick = () => togglePause(false);
  document.getElementById('btn-restart').onclick = () => start();
  document.getElementById('btn-exit').onclick = () => { endGame(); showMenu('main'); };
  document.getElementById('btn-menu').onclick = () => { endGame(); showMenu('main'); };

  const optMute = document.getElementById('opt-mute');
  const optPerf = document.getElementById('opt-perf');
  const optDiff = document.getElementById('opt-diff');
  optMute.onchange = () => Audio.setMuted(optMute.checked);
  optPerf.onchange = () => state.perfMode = optPerf.checked;
  optDiff.onchange = () => state.difficulty = optDiff.value;

  document.getElementById('btn-save-score').onclick = () => {
    const name = (document.getElementById('hs-name').value||'').trim();
    const list = loadScores();
    list.push({ name, score: state.score, ts: Date.now() });
    list.sort((a,b)=>b.score-a.score);
    saveScores(list);
    renderScores();
    showMenu('main');
  };

  // --- Game objects
  class Car {
    constructor(){
      this.x = 0.5; // 0..1 lane space
      this.y = 0.8;
      this.w = 0.08;
      this.h = 0.16;
      this.vx = 0;
      this.vy = 0;
      this.maxSpeed = 220;
      this.accel = 140;
      this.brake = 220;
      this.turn = 3.2;
      this.nitro = 0;
      this.invul = 0;
      this.color = '#22e1ff';
    }
    update(dt){
      const kmh = state.speed;
      const max = this.maxSpeed + (keys.has('nitro') ? 140 : 0);
      const acc = this.accel * (keys.has('nitro')?1.35:1);

      if (keys.has('up')) state.speed = clamp(kmh + acc*dt, 0, max);
      else state.speed = clamp(kmh - this.brake*0.4*dt, 0, max);

      if (keys.has('down')) state.speed = clamp(state.speed - this.brake*dt, 0, max);

      if (keys.has('left')) this.x -= this.turn * dt;
      if (keys.has('right')) this.x += this.turn * dt;
      this.x = clamp(this.x, 0.12, 0.88);

      // build nitro
      if (keys.has('up')) this.nitro = clamp(this.nitro + 0.06*dt, 0, 1);
      if (keys.has('nitro') && this.nitro > 0){
        this.nitro = clamp(this.nitro - 0.4*dt, 0, 1);
        if ((state.t*10|0)%3===0) spawnParticle(this.x, this.y+this.h*0.48, '#39f', 0.004, 0.7);
      }

      if (this.invul>0) this.invul -= dt;
    }
    draw(){
      const {x,y,w,h} = this;
      const [px,py,pw,ph] = toPx(x,y,w,h);
      ctx.save();
      ctx.translate(px, py);
      // glow
      if (!state.perfMode){
        ctx.shadowColor = '#39f8';
        ctx.shadowBlur = 18;
      }
      // body
      ctx.fillStyle = this.color;
      roundRect(-pw/2, -ph/2, pw, ph, 8);
      ctx.fill();
      // windshield
      ctx.fillStyle = '#0a0c12';
      roundRect(-pw*0.35, -ph*0.3, pw*0.7, ph*0.28, 6);
      ctx.fill();
      // stripes
      ctx.fillStyle = '#14a7ff';
      ctx.fillRect(-pw*0.05, -ph*0.5, pw*0.1, ph*0.32);
      ctx.fillRect(-pw*0.05, ph*0.1, pw*0.1, ph*0.34);
      // wheels
      ctx.fillStyle = '#0a0c12';
      const ww = pw*0.16, wh = ph*0.22;
      ctx.fillRect(-pw/2-ww*0.3, -ph*0.28, ww, wh);
      ctx.fillRect(pw/2-ww*0.7, -ph*0.28, ww, wh);
      ctx.fillRect(-pw/2-ww*0.3, ph*0.02, ww, wh);
      ctx.fillRect(pw/2-ww*0.7, ph*0.02, ww, wh);
      // invulnerability blink
      if (this.invul>0 && (state.t*20|0)%2===0){
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#fff6';
        roundRect(-pw/2, -ph/2, pw, ph, 10); ctx.fill();
      }
      ctx.restore();
    }
    hit(){
      if (this.invul>0) return;
      this.invul = 1.2;
      state.speed = Math.max(0, state.speed * 0.45);
      state.score = Math.max(0, state.score - 50);
      Audio.hit();
      shake(10, 0.35);
      for (let i=0;i<12;i++) spawnParticle(this.x, this.y, '#fb3', 0.005, 1.2);
    }
    bounds(){ const [px,py,pw,ph] = toPx(this.x,this.y,this.w,this.h); return {x:px-pw/2,y:py-ph/2,w:pw,h:ph}; }
  }

  class Traffic {
    constructor(lane, speedMul=1){
      this.lane = lane;
      this.x = laneToX(lane);
      this.y = -0.2;
      this.w = 0.08;
      this.h = 0.16;
      this.speed = rand(60, 130) * speedMul;
      this.color = choice(['#ff4d4d','#ffd166','#06d6a0','#ef476f','#a78bfa']);
    }
    update(dt){
      const rel = (this.speed + 40) - state.speed;
      this.y += (rel/400) * dt; // scale to screen
    }
    draw(){
      const {x,y,w,h} = this;
      const [px,py,pw,ph] = toPx(x,y,w,h);
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = this.color;
      roundRect(-pw/2, -ph/2, pw, ph, 8); ctx.fill();
      ctx.fillStyle = '#0a0c12'; roundRect(-pw*0.35, -ph*0.3, pw*0.7, ph*0.28, 6); ctx.fill();
      ctx.restore();
    }
    offscreen(){ return this.y > 1.25; }
    bounds(){ const [px,py,pw,ph] = toPx(this.x,this.y,this.w,this.h); return {x:px-pw/2,y:py-ph/2,w:pw,h:ph}; }
  }

  class Coin {
    constructor(lane){
      this.x = laneToX(lane);
      this.y = -0.1;
      this.r = 0.028;
      this.spin = Math.random()*Math.PI*2;
    }
    update(dt){ this.y += (0.4 + (state.speed/400)) * dt; this.spin += dt*8; }
    draw(){
      const [px,py,pr] = toPx(this.x,this.y,this.r,this.r);
      ctx.save();
      ctx.translate(px,py);
      const a = (Math.sin(this.spin)*0.4+0.6);
      const w = pr*a, h = pr;
      ctx.fillStyle = '#ffd54a';
      roundRect(-w, -h, w*2, h*2, Math.min(10, w*0.5)); ctx.fill();
      if (!state.perfMode){ ctx.strokeStyle='#0007'; ctx.lineWidth=2; ctx.stroke(); }
      ctx.restore();
    }
    offscreen(){ return this.y > 1.25; }
    bounds(){ const [px,py,pr] = toPx(this.x,this.y,this.r,this.r); return {x:px-pr,y:py-pr,w:pr*2,h:pr*2}; }
  }

  class Nitro {
    constructor(lane){
      this.x = laneToX(lane);
      this.y = -0.15;
      this.w = 0.06; this.h = 0.06;
      this.t = 0;
    }
    update(dt){ this.y += (0.42 + (state.speed/420)) * dt; this.t += dt; }
    draw(){
      const [px,py,pw,ph] = toPx(this.x,this.y,this.w,this.h);
      ctx.save(); ctx.translate(px,py);
      if (!state.perfMode){ ctx.shadowColor='#39f9'; ctx.shadowBlur=15; }
      ctx.fillStyle = '#39f';
      roundRect(-pw/2,-ph/2,pw,ph,6); ctx.fill();
      ctx.fillStyle = '#0a0c12';
      roundRect(-pw*0.3,-ph*0.2,pw*0.6,ph*0.4,4); ctx.fill();
      ctx.restore();
    }
    offscreen(){ return this.y > 1.25; }
    bounds(){ const [px,py,pw,ph] = toPx(this.x,this.y,this.w,this.h); return {x:px-pw/2,y:py-ph/2,w:pw,h:ph}; }
  }

  // --- Particles
  function spawnParticle(nx, ny, color, size=0.003, life=0.7){
    if (state.perfMode) return;
    state.particles.push({
      x:nx, y:ny, vx:rand(-0.03,0.03), vy:rand(-0.01,0.02),
      life, t:0, size, color
    });
  }

  // --- Camera shake
  let shakeT = 0, shakeAmp = 0;
  function shake(amp=8, time=0.3){ shakeAmp = amp; shakeT = time; }

  // --- Coordinate & drawing helpers
  function toPx(nx, ny, nw, nh){
    // normalized to pixels based on min dimension
    const minDim = Math.min(canvas.width, canvas.height);
    const ox = canvas.width*0.5;
    const oy = canvas.height*0.5;
    const px = (nx-0.5)*minDim + ox;
    const py = (ny-0.5)*minDim + oy;
    const pw = nw*minDim;
    const ph = nh*minDim;
    return [px,py,pw,ph];
  }
  function laneToX(l){ const lanes = state.lanes; const left=0.2, right=0.8; const step=(right-left)/(lanes-1); return left + step*l; }
  function roundRect(x,y,w,h,r){ ctx.beginPath(); const rr=Math.min(r, Math.abs(w/2), Math.abs(h/2));
    ctx.moveTo(x+rr,y); ctx.arcTo(x+w,y,x+w,y+h,rr); ctx.arcTo(x+w,y+h,x,y+h,rr); ctx.arcTo(x,y+h,x,y,rr); ctx.arcTo(x,y,x+w,y,rr); ctx.closePath(); }

  // --- Spawning
  let spawnT = 0, coinT = 0, nitroT = 0;
  function updateSpawns(dt){
    const diffMul = state.difficulty === 'easy' ? 0.9 : state.difficulty === 'hard' ? 1.25 : 1.0;
    const base = 1.2 / diffMul;
    spawnT -= dt; coinT -= dt; nitroT -= dt;
    if (spawnT <= 0){
      const lane = (Math.random()*state.lanes)|0;
      state.objects.push(new Traffic(lane, diffMul));
      spawnT = rand(0.7, 1.2) / (1 + state.level*0.08);
    }
    if (coinT <= 0){
      state.objects.push(new Coin((Math.random()*state.lanes)|0));
      coinT = rand(0.25,0.55);
    }
    if (nitroT <= 0){
      state.objects.push(new Nitro((Math.random()*state.lanes)|0));
      nitroT = rand(6, 10);
    }
  }

  // --- Collision
  function isHit(a,b){ return !(a.x+a.w < b.x || b.x+b.w < a.x || a.y+a.h < b.y || b.y+b.h < a.y); }

  // --- Road rendering
  function drawRoad(dt){
    const [cx,cy,cw,ch] = [canvas.width/2, canvas.height/2, canvas.width, canvas.height];
    // asphalt
    ctx.fillStyle = '#0f141a';
    ctx.fillRect(0, 0, cw, ch);

    // side shoulders
    ctx.fillStyle = '#0a0e12';
    ctx.fillRect(0, 0, cw*0.15, ch);
    ctx.fillRect(cw*0.85, 0, cw*0.15, ch);

    // dashed lane lines (scrolling)
    state.roadScroll += dt * (state.speed/180);
    const dashH = Math.max(20, ch*0.06), gap = dashH*1.4;
    ctx.fillStyle = '#e8ecf0';
    for (let lane=1; lane<state.lanes; lane++){
      const nx = laneToX(lane-0.5);
      const x = (nx-0.5)*Math.min(canvas.width,canvas.height) + canvas.width*0.5;
      for (let y = -dashH + (-state.roadScroll % (dashH+gap)); y < ch+dashH; y += dashH+gap){
        ctx.fillRect(x-3, y, 6, dashH);
      }
    }
  }

  // --- Heads-up display & formatting
  function formatSpeed(v){ return `${Math.round(v)} km/h`; }
  function updateHUD(){
    hud.speed.textContent = formatSpeed(state.speed);
    hud.nitro.textContent = `NITRO: ${Math.round((state.car?.nitro||0)*100)}%`;
    hud.score.textContent = `Score: ${Math.round(state.score)}`;
    hud.coins.textContent = `Coins: ${state.coins}`;
  }

  // --- Game lifecycle
  function start(){
    state.running = true;
    state.paused = false;
    state.inMenu = false;
    showMenu(''); // hide menus
    for (const p of document.querySelectorAll('.card')) p.classList.remove('visible');
    state.t = 0; state.dt = 0; state.score = 0; state.coins = 0;
    state.speed = 0; state.nitro = 0; state.level = 1;
    state.objects.length = 0; state.particles.length = 0;
    state.lanes = 3;
    state.car = new Car();
    Audio.tick();
  }
  function endGame(){
    state.running = false;
    state.inMenu = true;
    state.objects.length = 0;
    state.particles.length = 0;
  }
  function togglePause(force){
    const now = performance.now();
    if (now - state.lastPauseToggle < 250) return;
    state.lastPauseToggle = now;
    if (typeof force === 'boolean') state.paused = !force ? false : true;
    else state.paused = !state.paused;
    if (state.paused) { showMenu('pause'); } else { for (const p of document.querySelectorAll('.card')) p.classList.remove('visible'); }
  }

  // --- Main loop
  let last = performance.now();
  function loop(now){
    let dt = (now - last)/1000; last = now;
    dt = Math.min(dt, 1/30); // clamp large deltas
    state.dt = dt; state.t += dt;

    // Update input mapping
    state.input.left = keys.has('left'); state.input.right = keys.has('right');
    state.input.up = keys.has('up'); state.input.down = keys.has('down');
    state.input.nitro = keys.has('nitro'); state.input.pause = keys.has('pause');

    if (state.inMenu){
      // idle animation
      drawRoad(dt*0.5);
      drawTitle();
      requestAnimationFrame(loop); return;
    }

    if (state.input.pause){ togglePause(); keys.delete('pause'); }
    if (!state.running){ requestAnimationFrame(loop); return; }
    if (state.paused){ requestAnimationFrame(loop); return; }

    // Game update
    // Apply camera shake transform
    ctx.save();
    if (shakeT > 0){
      shakeT -= dt;
      const amp = shakeAmp * (shakeT);
      ctx.translate((Math.random()*2-1)*amp, (Math.random()*2-1)*amp);
    }
    drawRoad(dt);
    state.car.update(dt);
    state.car.draw();

    // spawn
    updateSpawns(dt);

    // update and draw objects
    const carB = state.car.bounds();
    for (let i=state.objects.length-1; i>=0; i--){
      const o = state.objects[i];
      o.update(dt);
      o.draw();
      if (o.offscreen()) { state.objects.splice(i,1); continue; }
      const b = o.bounds();
      if (isHit(carB, b)){
        if (o instanceof Traffic){
          state.car.hit();
        } else if (o instanceof Coin){
          state.coins += 1; state.score += 25; Audio.coin();
          state.objects.splice(i,1);
          for (let k=0;k<6;k++) spawnParticle(o.x, o.y, '#ffd54a', 0.0025, 0.5);
        } else if (o instanceof Nitro){
          state.car.nitro = clamp(state.car.nitro + 0.5, 0, 1);
          state.score += 10; Audio.nitro();
          state.objects.splice(i,1);
        }
      }
    }

    // particles
    for (let i=state.particles.length-1; i>=0; i--){
      const p = state.particles[i];
      p.t += dt; p.x += p.vx*dt; p.y += p.vy*dt;
      const [px,py,ps] = toPx(p.x,p.y,p.size,p.size);
      const life = 1 - (p.t/p.life);
      if (life <= 0) { state.particles.splice(i,1); continue; }
      ctx.globalAlpha = Math.max(0, life);
      ctx.fillStyle = p.color; ctx.fillRect(px-ps, py-ps, ps*2, ps*2);
      ctx.globalAlpha = 1;
    }

    // scoring & level
    state.score += dt * (2 + state.level*0.5 + state.speed/140);
    if (state.score > state.level*300){
      state.level += 1; Audio.level();
      if (state.level % 2 === 0 && state.lanes < 5) state.lanes += 1;
    }

    // HUD
    updateHUD();


    // speed-based vignette
    if (!state.perfMode){
      const v = clamp((state.speed-40)/220, 0, 0.5);
      const grd = ctx.createRadialGradient(canvas.width/2, canvas.height/2, canvas.width*0.2, canvas.width/2, canvas.height/2, canvas.width*0.7);
      grd.addColorStop(0, 'transparent');
      grd.addColorStop(1, `rgba(0,0,0,${v})`);
      ctx.fillStyle = grd; ctx.fillRect(0,0,canvas.width,canvas.height);
    }

    // game over condition: too many hits at high speed => if speed hits 0 while colliding 3x quickly
    // simpler: end when speed < 5 after a hit and score > 100
    if (state.score > 80 && state.speed < 5 && state.car.invul > 0.9){
      gameOver();
    }

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function gameOver(){
    state.running = false;
    const s = Math.round(state.score);
    hud.menus.goStats.textContent = `You scored ${s} points and collected ${state.coins} coins.`;
    document.getElementById('hs-name').value='';
    showMenu('gameover');
  }

  function drawTitle(){
    const t = state.t;
    const text = 'TURBO CAR';
    ctx.save();
    ctx.scale(DPR, DPR);
    ctx.translate(canvas.width/(2*DPR), canvas.height/(2*DPR) - 140);
    ctx.font = '700 56px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const glow = Math.sin(t*2)*0.5+0.5;
    ctx.shadowColor = `rgba(0,150,255,${0.6*glow})`;
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#f0fbff';
    ctx.fillText(text, 0, 0);
    ctx.shadowBlur = 0;
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillStyle = '#9bb6c7';
    ctx.fillText('Collect coins, dodge traffic, use NITRO!', 0, 42);
    ctx.restore();
  }

  // Pause with P
  window.addEventListener('keydown', (e)=>{
    if (e.code === 'KeyP') togglePause();
  });

  // Expose for console debugging
  window.__TC__ = { state, start };

  // Initial menu visible
  showMenu('main');
  Audio.setMuted(false);
})();