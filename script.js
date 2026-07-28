(function(){
  // ---------- elements ----------
  const exprLine = document.getElementById('exprLine');
  const mainLine = document.getElementById('mainLine');
  const conversions = document.getElementById('conversions');
  const modeLabel = document.getElementById('modeLabel');
  const historyLine = document.getElementById('historyLine');
  const copyBtn = document.getElementById('copyBtn');
  const easterToast = document.getElementById('easterToast');
  const mainGrid = document.getElementById('mainGrid');
  const bitwiseRow = document.getElementById('bitwiseRow');
  const baseTabs = document.getElementById('baseTabs');
  const modeStandardBtn = document.getElementById('modeStandard');
  const modeProgrammerBtn = document.getElementById('modeProgrammer');
  const darkToggle = document.getElementById('darkToggle');
  const dtIcon = darkToggle.querySelector('.dt-icon');
  const themeLabel = document.getElementById('themeLabel');
  const soundToggle = document.getElementById('soundToggle');
  const soundIcon = document.getElementById('soundIcon');

  // ---------- state ----------
  let mode = 'standard';       // 'standard' | 'programmer'
  let base = 16;                // 16 | 10 | 2  (programmer mode only)
  let current = '0';            // string currently on screen (in active base for programmer mode)
  let previous = null;          // stored operand, always a plain JS number (decimal)
  let operator = null;          // pending operator
  let waitingForNew = false;    // true right after an operator/equals press
  let justEvaluated = false;    // true right after =
  let lastHistory = '';         // last completed calculation, shown in Standard mode

  // ---------- Sound (subtle synthesized click, no audio files needed) ----------
  let audioCtx = null;
  let muted = localStorage.getItem('calcos_muted') === '1';
  function updateSoundIcon(){ soundIcon.textContent = muted ? '🔇' : '🔊'; }
  updateSoundIcon();
  soundToggle.addEventListener('click', () => {
    muted = !muted;
    localStorage.setItem('calcos_muted', muted ? '1' : '0');
    updateSoundIcon();
    if(!muted) playClick();
  });
  function playClick(){
    if(muted) return;
    try{
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'square';
      osc.frequency.value = 720;
      gain.gain.setValueAtTime(0.025, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.045);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.05);
    }catch(e){ /* audio not available, fail silently */ }
  }

  // ---------- keypad ----------
  const STANDARD_KEYS = [
    {label:'AC', action:'clear', cls:'key-fn'},
    {label:'⌫', action:'back', cls:'key-fn'},
    {label:'%', action:'op', op:'%', cls:'key-op'},
    {label:'÷', action:'op', op:'÷', cls:'key-op'},

    {label:'7', action:'digit', d:'7'},
    {label:'8', action:'digit', d:'8'},
    {label:'9', action:'digit', d:'9'},
    {label:'×', action:'op', op:'×', cls:'key-op'},

    {label:'4', action:'digit', d:'4'},
    {label:'5', action:'digit', d:'5'},
    {label:'6', action:'digit', d:'6'},
    {label:'−', action:'op', op:'−', cls:'key-op'},

    {label:'1', action:'digit', d:'1'},
    {label:'2', action:'digit', d:'2'},
    {label:'3', action:'digit', d:'3'},
    {label:'+', action:'op', op:'+', cls:'key-op'},

    {label:'±', action:'sign', cls:'key-fn'},
    {label:'0', action:'digit', d:'0'},
    {label:'.', action:'decimal'},
    {label:'=', action:'equals', cls:'key-eq'},
  ];

  const PROGRAMMER_KEYS = [
    {label:'A', action:'digit', d:'A', minBase:16, cls:'key-digit-hex'},
    {label:'B', action:'digit', d:'B', minBase:16, cls:'key-digit-hex'},
    {label:'C', action:'digit', d:'C', minBase:16, cls:'key-digit-hex'},
    {label:'D', action:'digit', d:'D', minBase:16, cls:'key-digit-hex'},

    {label:'E', action:'digit', d:'E', minBase:16, cls:'key-digit-hex'},
    {label:'F', action:'digit', d:'F', minBase:16, cls:'key-digit-hex'},
    {label:'AC', action:'clear', cls:'key-fn'},
    {label:'⌫', action:'back', cls:'key-fn'},

    {label:'7', action:'digit', d:'7', minBase:10},
    {label:'8', action:'digit', d:'8', minBase:10},
    {label:'9', action:'digit', d:'9', minBase:10},
    {label:'÷', action:'op', op:'÷', cls:'key-op'},

    {label:'4', action:'digit', d:'4', minBase:10},
    {label:'5', action:'digit', d:'5', minBase:10},
    {label:'6', action:'digit', d:'6', minBase:10},
    {label:'×', action:'op', op:'×', cls:'key-op'},

    {label:'1', action:'digit', d:'1', minBase:2},
    {label:'2', action:'digit', d:'2', minBase:10},
    {label:'3', action:'digit', d:'3', minBase:10},
    {label:'−', action:'op', op:'−', cls:'key-op'},

    {label:'0', action:'digit', d:'0', minBase:2, cls:'key-zero'},
    {label:'+', action:'op', op:'+', cls:'key-op'},
    {label:'=', action:'equals', cls:'key-eq'},
  ];

  function buildKeypad(){
    mainGrid.innerHTML = '';
    const keys = mode === 'standard' ? STANDARD_KEYS : PROGRAMMER_KEYS;
    keys.forEach(k => {
      const btn = document.createElement('button');
      btn.className = 'key' + (k.cls ? ' ' + k.cls : '');
      btn.textContent = k.label;
      btn.dataset.action = k.action;
      if(k.d !== undefined) btn.dataset.digit = k.d;
      if(k.op !== undefined) btn.dataset.op = k.op;
      if(k.minBase !== undefined) btn.dataset.minBase = k.minBase;
      btn.addEventListener('click', () => { playClick(); handleKey(k); });
      mainGrid.appendChild(btn);
    });
    refreshDigitAvailability();
  }

  function refreshDigitAvailability(){
    if(mode !== 'programmer') return;
    mainGrid.querySelectorAll('[data-min-base]').forEach(btn => {
      const minBase = parseInt(btn.dataset.minBase, 10);
      btn.disabled = base < minBase;
    });
  }

  // ---------- Number formatts ----------
  function toDisplayBase(decimalValue, targetBase){
    const n = Math.trunc(decimalValue);
    if(targetBase === 10) return String(n);
    const sign = n < 0 ? '-' : '';
    return sign + Math.abs(n).toString(targetBase).toUpperCase();
  }

  function parseCurrent(){
    if(mode === 'standard') return parseFloat(current) || 0;
    const neg = current.startsWith('-');
    const digits = neg ? current.slice(1) : current;
    const val = parseInt(digits || '0', base);
    return neg ? -val : (isNaN(val) ? 0 : val);
  }

  function formatBinaryGrouped(str){
    const neg = str.startsWith('-');
    const digits = neg ? str.slice(1) : str;
    const grouped = digits.replace(/\B(?=(\d{4})+(?!\d))/g, ' ');
    return (neg ? '-' : '') + grouped;
  }

  function baseName(b){
    return b === 16 ? 'HEX' : b === 10 ? 'DEC' : 'BIN';
  }

  // ---------- screen renderingh ----------
  function render(){
    if(mode === 'standard'){
      mainLine.textContent = current;
      exprLine.textContent = previous !== null && operator
        ? `${trimNum(previous)} ${operator}`
        : '\u00A0';
      modeLabel.textContent = 'STANDARD';
      conversions.classList.remove('visible');
      conversions.innerHTML = '';
      if(lastHistory){
        historyLine.innerHTML = `<span class="hist-label">HISTORY</span>${lastHistory}`;
        historyLine.classList.add('visible');
      } else {
        historyLine.classList.remove('visible');
      }
    } else {
      const displayVal = base === 2 ? formatBinaryGrouped(current) : current;
      mainLine.textContent = displayVal || '0';
      exprLine.textContent = previous !== null && operator
        ? `${toDisplayBase(previous, base)} ${operator}`
        : '\u00A0';
      modeLabel.textContent = baseName(base);
      historyLine.classList.remove('visible');

      const decVal = parseCurrent();
      const rows = [
        {b:16, label:'HEX'},
        {b:10, label:'DEC'},
        {b:2,  label:'BIN'},
      ].filter(r => r.b !== base);

      conversions.innerHTML = rows.map(r => {
        let val = toDisplayBase(decVal, r.b);
        if(r.b === 2) val = formatBinaryGrouped(val);
        return `<div class="conv-row"><span class="conv-label">${r.label}</span><span class="conv-val">${val}</span></div>`;
      }).join('');
      conversions.classList.add('visible');

      checkEasterEgg();
    }
  }

  function trimNum(n){
    if(Number.isInteger(n)) return String(n);
    return String(parseFloat(n.toFixed(10)));
  }

  // ---------- Eeaster eggs uwu----------
  let toastTimer = null;
  function checkEasterEgg(){
    // Fires whenever the literal digits "1337" have been typed,
    // regardless of which base (HEX/DEC/BIN) is currently active.
    if(current === '1337' || current === '-1337'){
      easterToast.textContent = 'SYSTEM READY.';
      triggerToast();
    }
  }
  function triggerToast(){
    easterToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => easterToast.classList.remove('show'), 1400);
  }

  // ---------- Core actions ----------
  function inputDigit(d){
    if(waitingForNew || justEvaluated){
      current = d;
      waitingForNew = false;
      justEvaluated = false;
    } else {
      current = (current === '0') ? d : current + d;
    }
    render();
    if(mode === 'standard' && current === '1337') { easterToast.textContent = 'HELLO, NERD.'; triggerToast(); }
  }

  function inputDecimal(){
    if(mode !== 'standard') return;
    if(waitingForNew || justEvaluated){
      current = '0.';
      waitingForNew = false;
      justEvaluated = false;
      render();
      return;
    }
    if(!current.includes('.')) current += '.';
    render();
  }

  function toggleSign(){
    if(mode !== 'standard') return;
    if(current === '0') return;
    current = current.startsWith('-') ? current.slice(1) : '-' + current;
    render();
  }

  function clearAll(){
    current = '0';
    previous = null;
    operator = null;
    waitingForNew = false;
    justEvaluated = false;
    render();
  }

  function backspace(){
    if(waitingForNew || justEvaluated) return;
    current = current.length > 1 ? current.slice(0, -1) : '0';
    render();
  }

  function computeStandard(a, b, op){
    switch(op){
      case '+': return a + b;
      case '−': return a - b;
      case '×': return a * b;
      case '÷': return b === 0 ? NaN : a / b;
      case '%': return a % b;
      default: return b;
    }
  }

  function computeProgrammer(a, b, op){
    switch(op){
      case '+': return a + b;
      case '−': return a - b;
      case '×': return a * b;
      case '÷': return b === 0 ? 0 : Math.trunc(a / b);
      case 'AND': return (a & b);
      case 'OR': return (a | b);
      case 'XOR': return (a ^ b);
      case 'LSH': return (a << b);
      case 'RSH': return (a >> b);
      default: return b;
    }
  }

  function setOperator(op){
    const val = parseCurrent();
    if(operator && !waitingForNew){
      previous = mode === 'standard'
        ? computeStandard(previous, val, operator)
        : computeProgrammer(previous, val, operator);
      current = mode === 'standard' ? trimNum(previous) : toDisplayBase(previous, base);
    } else {
      previous = val;
    }
    operator = op;
    waitingForNew = true;
    justEvaluated = false;
    render();
  }

  function equals(){
    if(operator === null || previous === null) return;
    const val = parseCurrent();
    const result = mode === 'standard'
      ? computeStandard(previous, val, operator)
      : computeProgrammer(previous, val, operator);
    if(mode === 'standard'){
      lastHistory = `${trimNum(previous)} ${operator} ${trimNum(val)}`;
    }
    current = mode === 'standard' ? trimNum(result) : toDisplayBase(result, base);
    previous = null;
    operator = null;
    waitingForNew = false;
    justEvaluated = true;
    render();
  }

  function notOperation(){
    const val = parseCurrent();
    const result = ~val;
    current = toDisplayBase(result, base);
    previous = null;
    operator = null;
    waitingForNew = false;
    justEvaluated = true;
    render();
  }

  function handleKey(k){
    switch(k.action){
      case 'digit': inputDigit(k.d); break;
      case 'decimal': inputDecimal(); break;
      case 'sign': toggleSign(); break;
      case 'clear': clearAll(); break;
      case 'back': backspace(); break;
      case 'op': setOperator(k.op); break;
      case 'equals': equals(); break;
    }
  }

  bitwiseRow.querySelectorAll('[data-op]').forEach(btn => {
    btn.addEventListener('click', () => {
      playClick();
      const op = btn.dataset.op;
      if(op === 'NOT'){ notOperation(); return; }
      setOperator(op);
    });
  });

  // ---------- Copy to clipboard ----------
  copyBtn.addEventListener('click', async () => {
    const text = mainLine.textContent.trim();
    try{
      await navigator.clipboard.writeText(text);
      copyBtn.classList.add('copied');
      copyBtn.textContent = '✓';
      setTimeout(() => { copyBtn.classList.remove('copied'); copyBtn.textContent = '⧉'; }, 900);
    }catch(e){ /* clipboard unavailable, ignore */ }
  });

  // ---------- mode switching ----------
  function setMode(newMode){
    mode = newMode;
    clearAll();
    modeStandardBtn.classList.toggle('active', mode === 'standard');
    modeProgrammerBtn.classList.toggle('active', mode === 'programmer');
    baseTabs.classList.toggle('visible', mode === 'programmer');
    bitwiseRow.classList.toggle('visible', mode === 'programmer');
    buildKeypad();
    render();
  }

  modeStandardBtn.addEventListener('click', () => { playClick(); setMode('standard'); });
  modeProgrammerBtn.addEventListener('click', () => { playClick(); setMode('programmer'); });

  // ---------- Base switching ----------
  baseTabs.querySelectorAll('.base-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      playClick();
      const newBase = parseInt(btn.dataset.base, 10);
      if(newBase === base) return;
      const decVal = parseCurrent();
      base = newBase;
      current = toDisplayBase(decVal, base);
      baseTabs.querySelectorAll('.base-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      refreshDigitAvailability();
      render();
    });
  });

  // ---------- Dark mode (MIDNIGHT / DAYLIGHT) ----------
  function setDark(isDark){
    document.body.classList.toggle('dark', isDark);
    dtIcon.textContent = isDark ? '☀' : '☾';
    themeLabel.textContent = isDark ? 'MIDNIGHT' : 'DAYLIGHT';
    darkToggle.setAttribute('aria-label', isDark ? 'Switch to Daylight theme' : 'Switch to Midnight theme');
    localStorage.setItem('calcos_dark', isDark ? '1' : '0');
  }
  darkToggle.addEventListener('click', () => {
    playClick();
    setDark(!document.body.classList.contains('dark'));
  });
  const savedDark = localStorage.getItem('calcos_dark');
  if(savedDark !== null){
    setDark(savedDark === '1');
  } else {
    setDark(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  // ---------- Keyboard support + visual flash feedback ----------
  function flashButton(selector){
    const btn = mainGrid.querySelector(selector) || bitwiseRow.querySelector(selector);
    if(!btn) return;
    btn.classList.add('pressed');
    setTimeout(() => btn.classList.remove('pressed'), 120);
  }

  document.addEventListener('keydown', (e) => {
    const key = e.key;
    if(/^[0-9]$/.test(key)){
      inputDigit(key); playClick(); flashButton(`[data-digit="${key}"]`); return;
    }
    if(mode === 'programmer' && /^[a-fA-F]$/.test(key)){
      const d = key.toUpperCase();
      inputDigit(d); playClick(); flashButton(`[data-digit="${d}"]`); return;
    }
    if(key === '.') { inputDecimal(); playClick(); return; }
    if(key === '+') { setOperator('+'); playClick(); flashButton(`[data-op="+"]`); return; }
    if(key === '-') { setOperator('−'); playClick(); flashButton(`[data-op="−"]`); return; }
    if(key === '*') { setOperator('×'); playClick(); flashButton(`[data-op="×"]`); return; }
    if(key === '/') { e.preventDefault(); setOperator('÷'); playClick(); flashButton(`[data-op="÷"]`); return; }
    if(key === '%') { if(mode==='standard'){ setOperator('%'); playClick(); flashButton(`[data-op="%"]`);} return; }
    if(key === 'Enter' || key === '=') { e.preventDefault(); equals(); playClick(); flashButton(`[data-action="equals"]`); return; }
    if(key === 'Backspace') { backspace(); playClick(); return; }
    if(key === 'Escape') { clearAll(); playClick(); return; }
  });

  // ---------- ----------
  const bootScreen = document.getElementById('bootScreen');
  const bootLine = document.getElementById('bootLine');
  const bootFill = document.getElementById('bootFill');
  const appEl = document.getElementById('app');

  let pct = 0;
  const bootDurationMs = 1800; // total time the loading screen is visible
  const tickMs = 35;
  const totalTicks = bootDurationMs / tickMs;
  let tick = 0;

  const bootInterval = setInterval(() => {
    tick++;
    // ease-out curve so it feels like its catching up near the end
    pct = Math.min(100, Math.round((1 - Math.pow(1 - tick / totalTicks, 2)) * 100));
    bootLine.textContent = `Loading... ${pct}%`;
    bootFill.style.width = pct + '%';

    if(pct >= 100){
      clearInterval(bootInterval);
      setTimeout(() => {
        bootScreen.classList.add('hide');
        appEl.classList.add('show');
      }, 250);
      setTimeout(() => { bootScreen.remove(); }, 900);
    }
  }, tickMs);

  // ---------- Subtle sparkle cursor for barbie vibeee ----------
  let lastSparkleTime = 0;
  document.addEventListener('mousemove', (e) => {
    const now = Date.now();
    if(now - lastSparkleTime < 140) return;
    lastSparkleTime = now;
    const s = document.createElement('span');
    s.className = 'trail-sparkle';
    s.textContent = '✨';
    s.style.left = (e.clientX + (Math.random() * 10 - 5)) + 'px';
    s.style.top = (e.clientY + (Math.random() * 10 - 5)) + 'px';
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 700);
  });

  // ---------- Sparkle burst on = ----------
  function burstSparkles(originEl){
    const rect = originEl.getBoundingClientRect();
    for(let i = 0; i < 6; i++){
      const s = document.createElement('span');
      s.className = 'burst-sparkle';
      s.textContent = '✨';
      const angle = (Math.PI * 2 * i) / 6;
      const dist = 26 + Math.random() * 10;
      s.style.setProperty('--burst-end', `translate(${Math.cos(angle)*dist}px, ${Math.sin(angle)*dist}px)`);
      s.style.left = (rect.width / 2) + 'px';
      s.style.top = (rect.height / 2) + 'px';
      originEl.appendChild(s);
      setTimeout(() => s.remove(), 600);
    }
  }
  mainGrid.addEventListener('click', (e) => {
    const eqBtn = e.target.closest('.key-eq');
    if(eqBtn) burstSparkles(eqBtn);
  });

  // ---------- Init ----------
  buildKeypad();
  render();
})();
