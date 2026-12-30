/* Logo Effects by SWC
   All processing is local. No uploads. */

const qs = sel => document.querySelector(sel);

const stage = qs('#stage');
const ctx = stage.getContext('2d');
const statusEl = qs('#status');

const fileInput = qs('#file-input');
const btnBrowse = qs('#btn-browse');
const dropArea = qs('#drop-area');

const presetSel = qs('#preset');
const speedEl = qs('#speed');
const intensityEl = qs('#intensity');
const scaleEl = qs('#scale');
const glowEl = qs('#glow');
const bgSel = qs('#background');
const sizeSel = qs('#size');

const speedVal = qs('#speed-val');
const intensityVal = qs('#intensity-val');
const scaleVal = qs('#scale-val');
const glowVal = qs('#glow-val');

const btnPlay = qs('#btn-play');
const btnPause = qs('#btn-pause');
const btnFrame = qs('#btn-frame');
const btnRecord = qs('#btn-record');
const btnSurprise = qs('#btn-surprise');
const btnReset = qs('#btn-reset');

let imageBitmap = null;
let animId = null;
let t0 = 0;
let playing = false;
let mediaRecorder = null;
let recordedChunks = [];

const state = {
  preset: 'pulse',
  speed: 1.0,
  intensity: 0.7,
  scale: 1.0,
  glow: 20,
  bg: 'radial-1',
  size: 'auto'
};

function setStatus(msg){
  statusEl.textContent = msg;
}

function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }

function lerp(a,b,t){ return a+(b-a)*t; }

function choice(arr){ return arr[Math.floor(Math.random()*arr.length)]; }

function randomize(){
  const presets = ['pulse','rgb','wave','glitch','sparkles','outline','spin','bounce'];
  state.preset = choice(presets);
  state.speed = +(Math.random()*2.5 + 0.3).toFixed(1);
  state.intensity = +(Math.random()).toFixed(2);
  state.scale = +(Math.random()*1.3 + 0.7).toFixed(2);
  state.glow = Math.floor(Math.random()*50);
  state.bg = choice(['radial-1','radial-2','linear-1','linear-2','solid-0']);
  applyStateToUI();
  setStatus('Surprise preset ' + state.preset + ' speed ' + state.speed + ' intensity ' + state.intensity);
}

function applyStateToUI(){
  presetSel.value = state.preset;
  speedEl.value = state.speed;
  intensityEl.value = state.intensity;
  scaleEl.value = state.scale;
  glowEl.value = state.glow;
  bgSel.value = state.bg;
  sizeSel.value = state.size;

  speedVal.textContent = state.speed.toFixed(1);
  intensityVal.textContent = state.intensity.toFixed(2);
  scaleVal.textContent = state.scale.toFixed(2);
  glowVal.textContent = state.glow;
}

function resetState(){
  Object.assign(state, {preset:'pulse', speed:1.0, intensity:0.7, scale:1.0, glow:20, bg:'radial-1', size:'auto'});
  applyStateToUI();
  setStatus('Reset to defaults');
}

function setCanvasSizeByImage(img){
  const maxDim = sizeSel.value === 'auto' ? 1080 : parseInt(sizeSel.value, 10);
  const iw = img.width;
  const ih = img.height;
  const scale = Math.min(maxDim/Math.max(iw, ih), 1.0);
  const w = Math.round(iw * scale);
  const h = Math.round(ih * scale);
  stage.width = w;
  stage.height = h;
}

async function handleFile(file){
  try{
    const img = await createImageBitmap(file);
    imageBitmap = img;
    setCanvasSizeByImage(img);
    setStatus('Image loaded ' + img.width + 'x' + img.height);
    drawFrame(0); // show first frame
  }catch(err){
    console.error(err);
    setStatus('Could not load image');
  }
}

btnBrowse.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) handleFile(f);
});

['dragenter','dragover'].forEach(ev => dropArea.addEventListener(ev, e => { e.preventDefault(); dropArea.classList.add('hover'); }));
['dragleave','drop'].forEach(ev => dropArea.addEventListener(ev, e => { e.preventDefault(); dropArea.classList.remove('hover'); }));
dropArea.addEventListener('drop', e => {
  const f = e.dataTransfer.files[0];
  if (f) handleFile(f);
});

// UI sync
presetSel.addEventListener('change', e => state.preset = e.target.value);
speedEl.addEventListener('input', e => { state.speed = parseFloat(e.target.value); speedVal.textContent = state.speed.toFixed(1); });
intensityEl.addEventListener('input', e => { state.intensity = parseFloat(e.target.value); intensityVal.textContent = state.intensity.toFixed(2); });
scaleEl.addEventListener('input', e => { state.scale = parseFloat(e.target.value); scaleVal.textContent = state.scale.toFixed(2); });
glowEl.addEventListener('input', e => { state.glow = parseInt(e.target.value,10); glowVal.textContent = state.glow; });
bgSel.addEventListener('change', e => state.bg = e.target.value);
sizeSel.addEventListener('change', e => { state.size = e.target.value; if(imageBitmap) setCanvasSizeByImage(imageBitmap); });

btnSurprise.addEventListener('click', randomize);
btnReset.addEventListener('click', resetState);

btnPlay.addEventListener('click', () => { if(!playing){ playing = true; t0 = performance.now(); loop(); setStatus('Playing'); } });
btnPause.addEventListener('click', () => { playing = false; cancelAnimationFrame(animId); setStatus('Paused'); });
btnFrame.addEventListener('click', downloadPNG);
btnRecord.addEventListener('click', recordClip);

// Rendering

function drawBackground(){
  const w = stage.width, h = stage.height;
  if (state.bg.startsWith('solid')){
    ctx.fillStyle = '#0b0f14';
    ctx.fillRect(0,0,w,h);
    return;
  }
  if (state.bg.startsWith('radial')){
    const g = ctx.createRadialGradient(w*0.5, h*0.2, Math.min(w,h)*0.1, w*0.5, h*0.5, Math.max(w,h)*0.8);
    if (state.bg === 'radial-1'){
      g.addColorStop(0, 'rgba(140,180,255,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,1)');
    } else {
      g.addColorStop(0, 'rgba(255,150,200,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,1)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0,0,w,h);
    return;
  }
  // linear variants
  const g = ctx.createLinearGradient(0,0,w,h);
  if (state.bg === 'linear-1'){
    g.addColorStop(0, 'rgba(0,160,220,0.25)');
    g.addColorStop(1, 'rgba(120,0,200,0.25)');
  } else {
    g.addColorStop(0, 'rgba(10,10,20,1)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0,0,w,h);
}

function drawImageEffects(img, time){
  const w = stage.width, h = stage.height;
  const sw = img.width, sh = img.height;
  const s = state.scale;
  const dw = sw * s * Math.min(w/sw, h/sh);
  const dh = sh * s * Math.min(w/sw, h/sh);
  const dx = w/2 - dw/2;
  const dy = h/2 - dh/2;

  // Base composite
  ctx.save();

  // Common pulsing shadow glow
  const pulse = (Math.sin(time*state.speed*1.5) * 0.5 + 0.5) * state.intensity;
  const glowPx = state.glow * (0.6 + 0.4*pulse);
  ctx.shadowColor = `rgba(110,231,255,${0.35 + 0.35*pulse})`;
  ctx.shadowBlur = glowPx;

  switch(state.preset){
    case 'pulse':
      ctx.globalAlpha = 0.95;
      ctx.drawImage(img, dx, dy, dw, dh);
      break;

    case 'rgb':
      // draw three channels with slight offsets
      const off = 8 * state.intensity * (Math.sin(time*state.speed*2) + 1);
      ctx.globalCompositeOperation = 'screen';
      ctx.filter = 'brightness(1.0)';
      // red
      ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(img, dx-off, dy, dw, dh); ctx.restore();
      // green
      ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(img, dx+off, dy, dw, dh); ctx.restore();
      // blue
      ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(img, dx, dy-off, dw, dh); ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      break;

    case 'wave':
      // slice render wobble
      const slices = 80;
      const sliceH = dh / slices;
      for (let i=0;i<slices;i++){
        const sy = (sh/slices)*i;
        const dySlice = dy + (sliceH)*i;
        const wob = Math.sin((i*0.2) + time*state.speed*2) * 12 * state.intensity;
        ctx.drawImage(img,
          0, sy, sw, sh/slices,
          dx + wob, dySlice, dw, sliceH);
      }
      break;

    case 'glitch':
      // base
      ctx.drawImage(img, dx, dy, dw, dh);
      // slice shifts
      const bands = 8;
      for(let i=0;i<bands;i++){
        if (Math.random() < 0.2 * state.intensity){
          const y = dy + Math.random()*dh;
          const h2 = Math.random()*dh*0.12;
          const xShift = (Math.random()*40 - 20) * state.intensity;
          ctx.drawImage(stage, dx, y, dw, h2, dx + xShift, y, dw, h2);
        }
      }
      // noise flash
      if (Math.random() < 0.05 * state.intensity){
        ctx.globalAlpha = 0.15;
        ctx.fillStyle = '#fff';
        ctx.fillRect(dx, dy, dw, dh);
        ctx.globalAlpha = 1;
      }
      break;

    case 'sparkles':
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.globalCompositeOperation = 'lighter';
      const count = Math.floor(80 * state.intensity + 20);
      for(let i=0;i<count;i++){
        const sx = dx + Math.random()*dw;
        const sy = dy + Math.random()*dh;
        const r = Math.random()*2 + 0.5;
        ctx.globalAlpha = Math.random()*0.8;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI*2);
        ctx.fillStyle = `hsla(${Math.random()*360}, 90%, 70%, 1)`;
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      break;

    case 'outline':
      // draw blur underlay for aura
      ctx.filter = `blur(${12 + 40*state.intensity}px) saturate(1.2)`;
      ctx.globalAlpha = 0.8;
      ctx.drawImage(img, dx, dy, dw, dh);
      // sharpen foreground
      ctx.filter = 'contrast(1.1) saturate(1.05)';
      ctx.globalAlpha = 1;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.filter = 'none';
      break;

    case 'spin':
      const angle = time*state.speed*0.8;
      ctx.translate(w/2, h/2);
      ctx.rotate(angle);
      ctx.translate(-w/2, -h/2);
      ctx.drawImage(img, dx, dy, dw, dh);
      break;

    case 'bounce':
      const b = Math.abs(Math.sin(time*state.speed*2));
      const yOff = lerp(-20, 20, b) * state.intensity;
      const s2 = 1 + Math.sin(time*state.speed*4)*0.03*state.intensity;
      const dw2 = dw*s2, dh2 = dh*s2;
      const dx2 = w/2 - dw2/2;
      const dy2 = h/2 - dh2/2 + yOff;
      ctx.drawImage(img, dx2, dy2, dw2, dh2);
      break;
  }

  ctx.restore();
}

function glowOverlay(time){
  const w = stage.width, h = stage.height;
  const g = ctx.createRadialGradient(w*0.5, h*0.2, 10, w*0.5, h*0.5, Math.max(w,h)*0.8);
  g.addColorStop(0, `rgba(110,231,255,${0.05 + 0.1*Math.abs(Math.sin(time*0.8))})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = g;
  ctx.fillRect(0,0,w,h);
  ctx.globalCompositeOperation = 'source-over';
}

function drawFrame(time){
  drawBackground();
  if (imageBitmap){
    drawImageEffects(imageBitmap, time/1000);
  } else {
    // idle vignette
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    const t = time/1000;
    const r = 40 + 20*Math.sin(t*0.8);
    ctx.beginPath();
    ctx.arc(stage.width*0.5, stage.height*0.5, Math.min(stage.width,stage.height)*0.25 + r, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
  glowOverlay(time/1000);
}

function loop(now){
  animId = requestAnimationFrame(loop);
  if (!playing){ return; }
  const dt = now - t0;
  t0 = now;
  drawFrame(now);
}

// Exporters
function downloadPNG(){
  const link = document.createElement('a');
  link.download = 'logo-effects.png';
  link.href = stage.toDataURL('image/png');
  link.click();
}

async function recordClip(){
  if (mediaRecorder){
    setStatus('Recorder is busy');
    return;
  }

  const stream = stage.captureStream(60);
  mediaRecorder = new MediaRecorder(stream, {mimeType: 'video/webm;codecs=vp9'});
  recordedChunks = [];

  mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
  mediaRecorder.onstop = () => {
    const blob = new Blob(recordedChunks, {type: 'video/webm'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'logo-effects.webm';
    a.click();
    URL.revokeObjectURL(url);
    mediaRecorder = null;
    setStatus('Clip saved as WebM');
  };

  mediaRecorder.start();
  setStatus('Recording 5 seconds');
  const dur = 5000;
  // ensure animation plays while recording
  if (!playing){ playing = true; loop(performance.now()); }
  await new Promise(res => setTimeout(res, dur));
  mediaRecorder.stop();
}

applyStateToUI();
drawFrame(0);
setStatus('Ready for your image');

// Gentle motion
;(() => {
  const field = id => document.getElementById(id);
  const control = field('toolExtra');
  control.addEventListener('click', () => {
    const values = {"speed": 0.5, "intensity": 0.25, "glow": 5};
    for (const [key, value] of Object.entries(values)) {
      const input = field(key);
      input.value = value;
      input.dispatchEvent(new Event('input', {bubbles: true}));
      input.dispatchEvent(new Event('change', {bubbles: true}));
    }
  });
})();
