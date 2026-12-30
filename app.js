'use strict';

(() => {
  const TAU = Math.PI * 2;

  const GEOM = Object.freeze({
    pivotY: 1.475,
    zStand: -0.105,
    zStick1: 0.0,
    zStick2: 0.095,
    rStand: 0.045,
    rStick1: 0.045,
    rStick2: 0.040,
    l1Tail: 1.415,
    l1Head: 0.525,
    p2Offset: 0.505,
    l2Long: 0.855,
    l2Short: 0.715,
    baseHalfX: 1.15,
    baseHalfZ: 0.49,
    baseTopY: 0.0,
    baseBotY: -0.35,
    ChevronX: 0.715,
    ChevronPeakY: 0.395,
    BranchX: 0.430,
    BranchY: 0.1574,
    SpireAxisY: 1.460
  });

  const PHYS_DEFAULTS = Object.freeze({
    J1: 0.460,
    J2: 0.052,
    K: 0.042,
    G1: 0.880,
    G2: 0.220,
    b1: 0.0135,
    b1Air: 0.0052,
    b2: 0.0030,
    b2Air: 0.00105,
    eTarget: 2.36,
    coilGain: 2.45,
    subStep: 1 / 240,
    maxFrameDt: 0.05
  });

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function wrapAngle(a) {
    let r = a % TAU;
    if (r > Math.PI) r -= TAU;
    if (r < -Math.PI) r += TAU;
    return r;
  }

  function createSwingingSticksPhysics(overrides) {
    const P = Object.assign({}, PHYS_DEFAULTS, overrides || {});
    // Iconic reference-photo tilted-T pose as default live opening state
    const state = {
      th1: -1.008,
      th2: 0.795,
      w1: 1.82,
      w2: -6.15,
      alpha1: 0,
      alpha2: 0,
      coilPulse: 0,
      perpetual: true,
      undamped: false,
      atRest: false,
      grabbed: 0, // 0 = none, 1 = stick1, 2 = stick2
      grabTargetAngle: 0,
      grabFingerVel: 0
    };

    function computeEnergy(s) {
      const st = s || state;
      const dth = st.th1 - st.th2;
      const T = 0.5 * P.J1 * st.w1 * st.w1 +
        0.5 * P.J2 * st.w2 * st.w2 -
        P.K * Math.cos(dth) * st.w1 * st.w2;
      const V = P.G1 * (1 - Math.cos(st.th1)) + P.G2 * (1 - Math.cos(st.th2));
      return T + V;
    }

    function computeKinematics(s) {
      const st = s || state;
      const s1 = Math.sin(st.th1);
      const c1 = Math.cos(st.th1);
      const s2 = Math.sin(st.th2);
      const c2 = Math.cos(st.th2);
      const p1x = 0;
      const p1y = GEOM.pivotY;
      const t1TailX = p1x + GEOM.l1Tail * s1;
      const t1TailY = p1y - GEOM.l1Tail * c1;
      const t1HeadX = p1x - GEOM.l1Head * s1;
      const t1HeadY = p1y + GEOM.l1Head * c1;
      const p2x = p1x - GEOM.p2Offset * s1;
      const p2y = p1y + GEOM.p2Offset * c1;
      const t2LongX = p2x + GEOM.l2Long * s2;
      const t2LongY = p2y - GEOM.l2Long * c2;
      const t2ShortX = p2x - GEOM.l2Short * s2;
      const t2ShortY = p2y + GEOM.l2Short * c2;
      return {
        p1x, p1y,
        t1TailX, t1TailY,
        t1HeadX, t1HeadY,
        p2x, p2y,
        t2LongX, t2LongY,
        t2ShortX, t2ShortY
      };
    }

    function derivatives(th1, th2, w1, w2) {
      const dth = th1 - th2;
      const c = Math.cos(dth);
      const sn = Math.sin(dth);
      let tau1 = 0;
      let tau2 = 0;
      let pulse = 0;

      if (!state.undamped) {
        const relW = w2 - w1;
        tau1 -= P.b1 * w1 + P.b1Air * w1 * Math.abs(w1) - P.b2 * relW;
        tau2 -= P.b2 * relW + P.b2Air * w2 * Math.abs(w2);

        if (state.perpetual && state.grabbed === 0) {
          const c1 = Math.cos(th1);
          if (c1 > 0.82) {
            const E = computeEnergy({ th1, th2, w1, w2 });
            if (E < P.eTarget) {
              const gate = (c1 - 0.82) / 0.18;
              const gate2 = gate * gate;
              const deficit = Math.min(1, (P.eTarget - E) / P.eTarget);
              const dir = Math.abs(w1) < 0.045
                ? (Math.sin(th1) >= 0 ? -0.65 : 0.65)
                : (w1 / Math.sqrt(w1 * w1 + 0.04));
              const mag = P.coilGain * deficit * gate2;
              tau1 += mag * dir;
              pulse = Math.min(1, mag * 0.5);
            }
          }
        }
      }

      if (state.grabbed === 1) {
        const err = wrapAngle(state.grabTargetAngle - th1);
        tau1 += 28.0 * err + 4.8 * (state.grabFingerVel - w1);
      } else if (state.grabbed === 2) {
        const err2 = wrapAngle(state.grabTargetAngle - th2);
        tau2 += 6.2 * err2 + 1.05 * (state.grabFingerVel - w2);
        tau1 -= 0.45 * w1;
      }

      const R1 = tau1 + P.K * sn * w2 * w2 - P.G1 * Math.sin(th1);
      const R2 = tau2 - P.K * sn * w1 * w1 - P.G2 * Math.sin(th2);
      const det = P.J1 * P.J2 - P.K * P.K * c * c;
      const dw1 = (P.J2 * R1 + P.K * c * R2) / det;
      const dw2 = (P.K * c * R1 + P.J1 * R2) / det;
      return { dth1: w1, dth2: w2, dw1, dw2, pulse };
    }

    function sanitize() {
      if (!Number.isFinite(state.th1) || !Number.isFinite(state.th2) ||
          !Number.isFinite(state.w1) || !Number.isFinite(state.w2)) {
        state.th1 = -1.008;
        state.th2 = 0.795;
        state.w1 = 1.82;
        state.w2 = -6.15;
        state.alpha1 = 0;
        state.alpha2 = 0;
      }
      // Keep angles bounded in [-1000*TAU, 1000*TAU] without breaking continuous spins
      if (Math.abs(state.th1) > 2000) state.th1 = wrapAngle(state.th1);
      if (Math.abs(state.th2) > 2000) state.th2 = wrapAngle(state.th2);
      state.w1 = clamp(state.w1, -26, 26);
      state.w2 = clamp(state.w2, -42, 42);
    }

    function stepSingleRK4(h) {
      const k1 = derivatives(state.th1, state.th2, state.w1, state.w2);
      const k2 = derivatives(
        state.th1 + 0.5 * h * k1.dth1,
        state.th2 + 0.5 * h * k1.dth2,
        state.w1 + 0.5 * h * k1.dw1,
        state.w2 + 0.5 * h * k1.dw2
      );
      const k3 = derivatives(
        state.th1 + 0.5 * h * k2.dth1,
        state.th2 + 0.5 * h * k2.dth2,
        state.w1 + 0.5 * h * k2.dw1,
        state.w2 + 0.5 * h * k2.dw2
      );
      const k4 = derivatives(
        state.th1 + h * k3.dth1,
        state.th2 + h * k3.dth2,
        state.w1 + h * k3.dw1,
        state.w2 + h * k3.dw2
      );
      state.th1 += (h / 6) * (k1.dth1 + 2 * k2.dth1 + 2 * k3.dth1 + k4.dth1);
      state.th2 += (h / 6) * (k1.dth2 + 2 * k2.dth2 + 2 * k3.dth2 + k4.dth2);
      state.w1 += (h / 6) * (k1.dw1 + 2 * k2.dw1 + 2 * k3.dw1 + k4.dw1);
      state.w2 += (h / 6) * (k1.dw2 + 2 * k2.dw2 + 2 * k3.dw2 + k4.dw2);
      state.alpha1 = k4.dw1;
      state.alpha2 = k4.dw2;
      state.coilPulse = Math.max(state.coilPulse * 0.96, k4.pulse);
    }

    function step(dtRaw) {
      if (!Number.isFinite(dtRaw) || dtRaw <= 0) return state;
      const dt = Math.min(dtRaw, P.maxFrameDt);
      if (state.atRest && !state.perpetual && state.grabbed === 0) return state;
      state.atRest = false;

      const count = Math.max(1, Math.ceil(dt / P.subStep));
      const h = dt / count;
      for (let i = 0; i < count; i++) {
        stepSingleRK4(h);
      }
      sanitize();

      if (!state.undamped && !state.perpetual && state.grabbed === 0) {
        const e = computeEnergy();
        const a1 = Math.abs(wrapAngle(state.th1));
        const a2 = Math.abs(wrapAngle(state.th2));
        if (e < 1.2e-5 && a1 < 0.004 && a2 < 0.004 && Math.abs(state.w1) < 0.004 && Math.abs(state.w2) < 0.006) {
          state.th1 = 0;
          state.th2 = 0;
          state.w1 = 0;
          state.w2 = 0;
          state.alpha1 = 0;
          state.alpha2 = 0;
          state.coilPulse = 0;
          state.atRest = true;
        }
      }
      return state;
    }

    function stepExact(totalSeconds, subDt) {
      const h = subDt || P.subStep;
      const steps = Math.round(totalSeconds / h);
      for (let i = 0; i < steps; i++) {
        stepSingleRK4(h);
      }
      sanitize();
      return state;
    }

    function setState(patch) {
      if (!patch || typeof patch !== 'object') return state;
      if (typeof patch.th1 === 'number') state.th1 = patch.th1;
      if (typeof patch.th2 === 'number') state.th2 = patch.th2;
      if (typeof patch.w1 === 'number') state.w1 = patch.w1;
      if (typeof patch.w2 === 'number') state.w2 = patch.w2;
      if (typeof patch.perpetual === 'boolean') state.perpetual = patch.perpetual;
      if (typeof patch.undamped === 'boolean') state.undamped = patch.undamped;
      if (typeof patch.atRest === 'boolean') state.atRest = patch.atRest;
      sanitize();
      return state;
    }

    function beginGrab(which, targetAngle) {
      state.grabbed = which === 2 ? 2 : 1;
      state.grabTargetAngle = Number.isFinite(targetAngle) ? targetAngle : (which === 2 ? state.th2 : state.th1);
      state.grabFingerVel = 0;
      state.atRest = false;
    }

    function moveGrab(targetAngle, dt) {
      if (!state.grabbed || !Number.isFinite(targetAngle)) return;
      const prev = state.grabTargetAngle;
      const delta = wrapAngle(targetAngle - prev);
      state.grabTargetAngle = prev + delta;
      if (Number.isFinite(dt) && dt > 0.001) {
        const instVel = clamp(delta / dt, -24, 24);
        state.grabFingerVel = state.grabFingerVel * 0.52 + instVel * 0.48;
      }
    }

    function endGrab(flingBoost) {
      if (!state.grabbed) return;
      const boost = Number.isFinite(flingBoost) ? clamp(flingBoost, -18, 18) : 0;
      if (state.grabbed === 1) {
        state.w1 = clamp(state.w1 * 0.45 + state.grabFingerVel * 0.65 + boost, -15, 15);
      } else if (state.grabbed === 2) {
        state.w2 = clamp(state.w2 * 0.45 + state.grabFingerVel * 0.75 + boost, -26, 26);
      }
      state.grabbed = 0;
      state.grabFingerVel = 0;
      state.atRest = false;
      sanitize();
    }

    function restSticks() {
      state.grabbed = 0;
      state.perpetual = false;
      state.th1 = 0;
      state.th2 = 0;
      state.w1 = 0;
      state.w2 = 0;
      state.alpha1 = 0;
      state.alpha2 = 0;
      state.coilPulse = 0;
      state.atRest = true;
    }

    function nudge(direction) {
      const dir = direction === -1 ? -1 : (direction === 1 ? 1 : (state.w1 >= 0 ? 1 : -1));
      state.atRest = false;
      if (Math.abs(state.w1) < 0.25 && Math.abs(wrapAngle(state.th1)) < 0.15) {
        state.w1 = clamp(state.w1 + dir * 2.55, -14, 14);
        state.w2 = clamp(state.w2 - dir * 5.8, -26, 26);
      } else {
        state.w1 = clamp(state.w1 + dir * 1.15, -14, 14);
        state.w2 = clamp(state.w2 + (state.w2 >= 0 ? 4.4 : -4.4), -26, 26);
      }
      sanitize();
    }

    return {
      params: P,
      geom: GEOM,
      state,
      computeEnergy,
      computeKinematics,
      step,
      stepExact,
      setState,
      beginGrab,
      moveGrab,
      endGrab,
      restSticks,
      nudge
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createSwingingSticksPhysics, GEOM, PHYS_DEFAULTS };
  }

  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  // =========================================================================
  // Browser App Runtime: UI, i18n, WebGL 2 Analytical Raytracer, 2D Fallback,
  // Tactile Direct Grab/Flick, Whisper Ceramic-Bearing Audio & Wake Lock
  // =========================================================================
  const el = id => document.getElementById(id);
  const storageKey = 'swinging-sticks.language';
  const soundPrefKey = 'swinging-sticks.sound';
  const drivePrefKey = 'swinging-sticks.drive';

  const stage = el('stage');
  const chrome = el('chrome');
  const helpBtn = el('help');
  const dialog = el('helpDialog') || document.querySelector('dialog');
  const closeBtn = el('close');
  const language = el('language');
  const driveBtn = el('driveBtn');
  const driveState = el('driveState');
  const nudgeBtn = el('nudgeBtn');
  const calmBtn = el('calmBtn');
  const soundBtn = el('soundBtn');
  const soundState = el('soundState');
  const soundWave1 = el('soundWave1');
  const soundWave2 = el('soundWave2');
  const soundSlash = el('soundSlash');
  const fullscreenBtn = el('fullscreenBtn');
  const fullscreenLabel = el('fullscreenLabel');
  const shareBtn = el('share');
  const toast = el('toast');

  let toastTimer = 0;
  function showToast(message, durationMs = 2000) {
    if (!toast || !message) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message);
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  // Physics instance (Perpetual Desk Mode enabled by default unless user saved '0')
  const sim = createSwingingSticksPhysics();

  let soundEnabled = true;
  try {
    const savedSound = localStorage.getItem(soundPrefKey);
    if (savedSound === '0') soundEnabled = false;
  } catch {}

  try {
    const savedDrive = localStorage.getItem(drivePrefKey);
    if (savedDrive === '0') {
      sim.state.perpetual = false;
    }
  } catch {}

  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  try { choice ||= matchLanguage(localStorage.getItem(storageKey)); } catch {}

  function activeLangCode() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function currentMessages() {
    const code = activeLangCode();
    return messages[code] || messages.en;
  }

  const verText = typeof RELEASE === 'string' ? RELEASE : 'v001';
  if (el('version')) el('version').textContent = verText;
  if (el('dialogVersion')) el('dialogVersion').textContent = verText;

  if (language) {
    language.add(new Option('', 'auto'));
    for (const [code, text] of Object.entries(messages)) {
      language.add(new Option(text.name, code));
    }
  }

  function syncToggleLabels() {
    const t = currentMessages();
    if (driveBtn && driveState) {
      driveBtn.setAttribute('aria-pressed', sim.state.perpetual ? 'true' : 'false');
      driveState.textContent = sim.state.perpetual ? t.driveOn : t.driveOff;
    }
    if (soundBtn && soundState) {
      soundBtn.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
      soundState.textContent = soundEnabled ? t.soundOn : t.soundOff;
      if (soundWave1) soundWave1.toggleAttribute('hidden', !soundEnabled);
      if (soundWave2) soundWave2.toggleAttribute('hidden', !soundEnabled);
      if (soundSlash) soundSlash.toggleAttribute('hidden', soundEnabled);
    }
    if (fullscreenBtn && fullscreenLabel) {
      const fsActive = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      fullscreenLabel.textContent = fsActive ? t.fullscreenExit : t.fullscreenEnter;
    }
  }

  function translate() {
    const code = activeLangCode();
    const t = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.title;
    if (stage) stage.setAttribute('aria-label', t.title);
    if (language && language.options[0]) {
      language.options[0].textContent = t.auto;
      language.value = choice || 'auto';
    }
    for (const id of ['language', 'help', 'close']) {
      const node = el(id);
      if (node && t[id]) node.setAttribute('aria-label', t[id]);
    }
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key]) node.textContent = t[key];
    }
    syncToggleLabels();
    const moreApps = el('moreApps');
    if (moreApps && t.moreAppsAria) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb) {
      const params = new URLSearchParams({ app: 'swinging-sticks', v: verText, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
  }

  if (language) {
    language.onchange = () => {
      choice = matchLanguage(language.value);
      try {
        if (choice) localStorage.setItem(storageKey, choice);
        else localStorage.removeItem(storageKey);
      } catch {}
      if (location.protocol !== 'file:') {
        const url = new URL(location.href);
        url.searchParams.delete('lang');
        history.replaceState(null, '', url);
      }
      translate();
    };
  }
  window.addEventListener('languagechange', () => {
    if (!choice) translate();
  });

  // =========================================================================
  // Screen Wake Lock (R188 / R194) — active in Perpetual Desk Mode when visible
  // =========================================================================
  let wakeSentinel = null;
  let wakeSession = 0;
  let wakeWarnedOnce = false;
  let userHasInteracted = false;

  async function releaseWakeLock() {
    wakeSession++;
    const cur = wakeSentinel;
    wakeSentinel = null;
    if (cur) {
      try { await cur.release(); } catch {}
    }
  }

  async function syncWakeLock() {
    if (!userHasInteracted || document.hidden || !sim.state.perpetual || sim.state.atRest) {
      await releaseWakeLock();
      return;
    }
    if (wakeSentinel && !wakeSentinel.released) return;
    if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
      if (!wakeWarnedOnce) {
        wakeWarnedOnce = true;
        showToast(currentMessages().wakeLockFallback, 2400);
      }
      return;
    }
    const mySession = ++wakeSession;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (mySession !== wakeSession || document.hidden || !sim.state.perpetual) {
        try { await sentinel.release(); } catch {}
        return;
      }
      wakeSentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (wakeSentinel === sentinel) wakeSentinel = null;
      });
    } catch {
      if (!wakeWarnedOnce) {
        wakeWarnedOnce = true;
        showToast(currentMessages().wakeLockFallback, 2400);
      }
    }
  }

  // =========================================================================
  // Whisper-Quiet Ceramic Bearing & Brushed Aluminium Air-Whoosh Audio (R194)
  // =========================================================================
  let audioCtx = null;
  let audioGraph = null;
  let audioSession = 0;

  function buildPanner(ctx) {
    if (typeof ctx.createStereoPanner === 'function') {
      const sp = ctx.createStereoPanner();
      return {
        input: sp,
        output: sp,
        setPan(pan, now) {
          sp.pan.setTargetAtTime(clamp(pan, -0.85, 0.85), now, 0.04);
        }
      };
    }
    // ChannelMergerNode(2) fallback per KNOWLEDGE-SENSOR-INSTRUMENT.md
    const splitGainL = ctx.createGain();
    const splitGainR = ctx.createGain();
    const input = ctx.createGain();
    const merger = ctx.createChannelMerger(2);
    input.connect(splitGainL);
    input.connect(splitGainR);
    splitGainL.connect(merger, 0, 0);
    splitGainR.connect(merger, 0, 1);
    return {
      input,
      output: merger,
      setPan(pan, now) {
        const p = clamp(pan, -0.85, 0.85);
        const angle = (p + 1) * (Math.PI * 0.25);
        splitGainL.gain.setTargetAtTime(Math.cos(angle), now, 0.04);
        splitGainR.gain.setTargetAtTime(Math.sin(angle), now, 0.04);
      }
    };
  }

  function ensureAudio() {
    if (!soundEnabled || !userHasInteracted || document.hidden) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    if (!audioCtx) {
      try {
        const ctx = new Ctor();
        const len = Math.floor(ctx.sampleRate * 2.0);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        // Smooth pink-ish air noise buffer
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          ch[i] = (b0 + b1 + b2 + white * 0.018) * 1.6;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        // Air whoosh bandpass for fast aluminium rod tips
        const airFilter = ctx.createBiquadFilter();
        airFilter.type = 'bandpass';
        airFilter.frequency.value = 340;
        airFilter.Q.value = 1.35;

        const airGain = ctx.createGain();
        airGain.gain.value = 0.0;

        // Precision ceramic ball-bearing micro-glide high-band whisper
        const bearingFilter = ctx.createBiquadFilter();
        bearingFilter.type = 'bandpass';
        bearingFilter.frequency.value = 1680;
        bearingFilter.Q.value = 4.2;

        const bearingGain = ctx.createGain();
        bearingGain.gain.value = 0.0;

        const panner = buildPanner(ctx);
        const master = ctx.createGain();
        master.gain.value = 0.55;

        src.connect(airFilter);
        airFilter.connect(airGain);
        airGain.connect(panner.input);

        src.connect(bearingFilter);
        bearingFilter.connect(bearingGain);
        bearingGain.connect(panner.input);

        panner.output.connect(master);
        master.connect(ctx.destination);
        src.start();

        audioCtx = ctx;
        audioGraph = { airFilter, airGain, bearingFilter, bearingGain, panner, master };
      } catch {
        audioCtx = null;
        audioGraph = null;
        return;
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      const mySession = ++audioSession;
      audioCtx.resume().then(() => {
        if (mySession !== audioSession || !soundEnabled || document.hidden || sim.state.atRest) {
          if (audioCtx && audioCtx.state === 'running') {
            audioCtx.suspend().catch(() => {});
          }
        }
      }).catch(() => {});
    }
  }

  function suspendAudio() {
    audioSession++;
    if (audioCtx && audioGraph) {
      try {
        const now = audioCtx.currentTime;
        audioGraph.airGain.gain.setTargetAtTime(0, now, 0.02);
        audioGraph.bearingGain.gain.setTargetAtTime(0, now, 0.02);
      } catch {}
    }
    if (audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }

  function closeAudio() {
    audioSession++;
    const ctx = audioCtx;
    audioCtx = null;
    audioGraph = null;
    if (ctx) {
      try { ctx.close().catch(() => {}); } catch {}
    }
  }

  function updateAudioFrame() {
    if (!audioCtx || !audioGraph || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime;
    if (!soundEnabled || sim.state.atRest || document.hidden) {
      audioGraph.airGain.gain.setTargetAtTime(0, now, 0.03);
      audioGraph.bearingGain.gain.setTargetAtTime(0, now, 0.03);
      return;
    }
    const kin = sim.computeKinematics();
    const tipSpeed1 = Math.abs(sim.state.w1) * GEOM.l1Tail;
    const tipSpeed2 = Math.abs(sim.state.w2) * GEOM.l2Long;
    const relSpin = Math.abs(sim.state.w2 - sim.state.w1);

    const airNorm = clamp((tipSpeed1 * 0.55 + tipSpeed2 * 0.48) / 8.5, 0, 1);
    const airAmp = Math.pow(airNorm, 1.85) * 0.075;
    const airFreq = 230 + airNorm * 520;

    const bearNorm = clamp(relSpin / 14.0, 0, 1);
    const bearAmp = Math.pow(bearNorm, 1.6) * 0.018;
    const bearFreq = 1350 + bearNorm * 950;

    const panX = clamp((kin.t2LongX * 0.6 + kin.t1TailX * 0.4) / 1.55, -0.82, 0.82);

    audioGraph.airFilter.frequency.setTargetAtTime(airFreq, now, 0.045);
    audioGraph.airGain.gain.setTargetAtTime(airAmp, now, 0.045);
    audioGraph.bearingFilter.frequency.setTargetAtTime(bearFreq, now, 0.05);
    audioGraph.bearingGain.gain.setTargetAtTime(bearAmp, now, 0.05);
    audioGraph.panner.setPan(panX, now);
  }

  // =========================================================================
  // Shared 3D Perspective Camera (Exact match between WebGL 2, Hit-Test & 2D)
  // =========================================================================
  function getCamera(w, h) {
    const aspect = (w || 1) / (h || 1);
    const camDist = 6.4;
    const targetY = aspect < 0.78 ? 1.16 : 1.23;
    const ro = [0.0, targetY + 0.22, camDist];
    const ta = [0.0, targetY, 0.0];
    // Guarantee zero clipping of full horizontal reach (±1.65) and full 360° zenith (+3.05) + plinth shadow (-0.60)
    const focal = Math.min((0.5 * camDist) / 1.84, (0.5 * aspect * camDist) / 1.65);

    const fzX = ta[0] - ro[0];
    const fzY = ta[1] - ro[1];
    const fzZ = ta[2] - ro[2];
    const fLen = Math.hypot(fzX, fzY, fzZ) || 1;
    const fw = [fzX / fLen, fzY / fLen, fzZ / fLen];
    // right = normalize(cross(fw, (0,1,0))) = normalize((-fw[2], 0, fw[0]))
    const rLen = Math.hypot(fw[2], fw[0]) || 1;
    const rt = [-fw[2] / rLen, 0, fw[0] / rLen];
    // up = cross(rt, fw)
    const up = [
      rt[1] * fw[2] - rt[2] * fw[1],
      rt[2] * fw[0] - rt[0] * fw[2],
      rt[0] * fw[1] - rt[1] * fw[0]
    ];

    function project(wx, wy, wz) {
      const dx = wx - ro[0];
      const dy = wy - ro[1];
      const dz = wz - ro[2];
      const cz = dx * fw[0] + dy * fw[1] + dz * fw[2];
      if (cz <= 0.05) return { x: w * 0.5, y: h * 0.5, scale: 1 };
      const cx = dx * rt[0] + dy * rt[1] + dz * rt[2];
      const cy = dx * up[0] + dy * up[1] + dz * up[2];
      const ux = (cx / cz) * focal;
      const uy = (cy / cz) * focal;
      return {
        x: w * 0.5 + ux * h,
        y: h * 0.5 - uy * h,
        scale: (focal * h) / cz
      };
    }

    function screenToPlaneZ(clientX, clientY, rect, planeZ) {
      const ux = (clientX - rect.left - rect.width * 0.5) / (rect.height || 1);
      const uy = -(clientY - rect.top - rect.height * 0.5) / (rect.height || 1);
      const rdx = ux * rt[0] + uy * up[0] + focal * fw[0];
      const rdy = ux * rt[1] + uy * up[1] + focal * fw[1];
      const rdz = ux * rt[2] + uy * up[2] + focal * fw[2];
      const t = (planeZ - ro[2]) / (rdz || -1e-6);
      return {
        x: ro[0] + t * rdx,
        y: ro[1] + t * rdy
      };
    }

    return { aspect, ro, ta, focal, fw, rt, up, project, screenToPlaneZ };
  }

  // =========================================================================
  // WebGL 2 Photorealistic Analytical Raytracer + High-Craft Canvas 2D Fallback
  // =========================================================================
  const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}`;

  const FRAG_SRC = `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform vec3 uCamPos;
uniform vec3 uCamFwd;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uFocal;
uniform vec4 uStick1; // (tailX, tailY, headX, headY)
uniform vec4 uStick2; // (shortX, shortY, longX, longY)
uniform vec2 uPivot2; // (p2x, p2y)
uniform float uPulse;
uniform float uAA;
uniform int uHasBg;
uniform sampler2D uBgSharp;
uniform sampler2D uBgBlur;
uniform float uBgBlurAmt;
uniform vec4 uBgUv;
uniform vec4 uObjTrans;
uniform vec3 uEnvAvg;
uniform vec3 uEnvTop;
uniform vec3 uEnvBot;

out vec4 fragColor;

const float Z_STAND = -0.105;
const float Z_STICK1 = 0.0;
const float Z_STICK2 = 0.095;
const float R_STAND = 0.045;
const float R_STICK1 = 0.045;
const float R_STICK2 = 0.040;
const float PIVOT1_Y = 1.475;
const float DESK_Y = -0.35;

const int MAT_NONE = 0;
const int MAT_DESK = 1;
const int MAT_PLINTH = 2;
const int MAT_STAND = 3;
const int MAT_STICK1 = 4;
const int MAT_STICK2 = 5;
const int MAT_AXLE = 6;

struct Hit {
  float t;
  vec3 n;
  int mat;
  vec3 axis;
  float axialU;
};

// Clip ray interval [t0, t1] against half-space dot(P - q, pn) <= 0
bool clipPlane(vec3 ro, vec3 rd, vec3 q, vec3 pn, inout float t0, inout float t1, inout vec3 n0) {
  float num = dot(q - ro, pn);
  float den = dot(rd, pn);
  if (abs(den) < 1e-8) {
    return num >= 0.0;
  }
  float t = num / den;
  if (den > 0.0) {
    t1 = min(t1, t);
  } else {
    if (t > t0) {
      t0 = t;
      n0 = pn;
    }
  }
  return t0 <= t1;
}

// Exact analytical ray vs infinite cylinder clipped by 2 arbitrary planes
void hitMiterCylinder(
  vec3 ro, vec3 rd,
  vec3 A, vec3 U, float R,
  vec3 q1, vec3 n1,
  vec3 q2, vec3 n2,
  int matId,
  inout Hit best
) {
  vec3 oc = ro - A;
  float rdU = dot(rd, U);
  float ocU = dot(oc, U);
  vec3 rdp = rd - rdU * U;
  vec3 ocp = oc - ocU * U;
  float a = dot(rdp, rdp);
  float b = dot(ocp, rdp);
  float c = dot(ocp, ocp) - R * R;

  float t0, t1;
  vec3 n0 = vec3(0.0, 0.0, 1.0);
  if (a < 1e-8) {
    if (c > 0.0) return;
    t0 = -1e6;
    t1 = 1e6;
  } else {
    float disc = b * b - a * c;
    if (disc < 0.0) return;
    float sq = sqrt(disc);
    t0 = (-b - sq) / a;
    t1 = (-b + sq) / a;
    vec3 hp = oc + t0 * rd;
    n0 = normalize(hp - dot(hp, U) * U);
  }

  if (!clipPlane(ro, rd, q1, n1, t0, t1, n0)) return;
  if (!clipPlane(ro, rd, q2, n2, t0, t1, n0)) return;

  if (t0 <= t1 && t0 > 1e-4 && t0 < best.t) {
    vec3 hp = ro + t0 * rd;
    best.t = t0;
    best.n = n0;
    best.mat = matId;
    best.axis = U;
    best.axialU = dot(hp - A, U);
  }
}

// Exact analytical capped cylinder along segment A -> B with machined micro-chamfer shading normal
void hitCappedRod(vec3 ro, vec3 rd, vec3 A, vec3 B, float R, int matId, inout Hit best) {
  vec3 AB = B - A;
  float L = length(AB);
  if (L < 1e-5) return;
  vec3 U = AB / L;
  float prevT = best.t;
  hitMiterCylinder(ro, rd, A, U, R, A, -U, B, U, matId, best);
  if (best.t < prevT && matId >= MAT_STICK1 && matId <= MAT_STICK2) {
    // Subtle 45-degree CNC micro-chamfer normal blend at rod ends
    vec3 hp = ro + best.t * rd;
    float s = dot(hp - A, U);
    vec3 radial = hp - A - s * U;
    float rDist = length(radial);
    vec3 rDir = rDist > 1e-5 ? radial / rDist : vec3(0.0, 0.0, 1.0);
    float bevel = 0.0085;
    if (abs(dot(best.n, U)) < 0.5) {
      if (s < bevel) {
        best.n = normalize(mix(normalize(rDir - U), best.n, clamp(s / bevel, 0.0, 1.0)));
      } else if (s > L - bevel) {
        best.n = normalize(mix(normalize(rDir + U), best.n, clamp((L - s) / bevel, 0.0, 1.0)));
      }
    } else if (rDist > R - bevel) {
      float f = clamp((rDist - (R - bevel)) / bevel, 0.0, 1.0);
      best.n = normalize(mix(best.n, normalize(best.n + rDir), f * 0.75));
    }
  }
}

// SDF + tight AABB intersection ONLY for the chamfered matte-satin black plinth
float sdRoundBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

float mapPlinth(vec3 p) {
  // Crisp CNC-machined 0.0035 micro-chamfer (zero 3-4px perspective corner recession at bottom corners!)
  float dBox = sdRoundBox(p - vec3(0.0, -0.177, 0.0), vec3(1.15 - 0.0035, 0.177 - 0.0035, 0.49 - 0.0035), 0.0035);
  return max(dBox, DESK_Y - p.y);
}

vec3 calcPlinthNormal(vec3 p) {
  const float e = 0.0005;
  return normalize(vec3(
    mapPlinth(p + vec3(e, 0.0, 0.0)) - mapPlinth(p - vec3(e, 0.0, 0.0)),
    mapPlinth(p + vec3(0.0, e, 0.0)) - mapPlinth(p - vec3(0.0, e, 0.0)),
    mapPlinth(p + vec3(0.0, 0.0, e)) - mapPlinth(p - vec3(0.0, 0.0, e))
  ));
}

void hitPlinth(vec3 ro, vec3 rd, inout Hit best) {
  vec3 bMin = vec3(-1.16, -0.355, -0.50);
  vec3 bMax = vec3( 1.16,  0.005,  0.50);
  vec3 safeRd = vec3(
    abs(rd.x) < 1e-7 ? (rd.x >= 0.0 ? 1e-7 : -1e-7) : rd.x,
    abs(rd.y) < 1e-7 ? (rd.y >= 0.0 ? 1e-7 : -1e-7) : rd.y,
    abs(rd.z) < 1e-7 ? (rd.z >= 0.0 ? 1e-7 : -1e-7) : rd.z
  );
  vec3 invD = 1.0 / safeRd;
  vec3 t0s = (bMin - ro) * invD;
  vec3 t1s = (bMax - ro) * invD;
  vec3 tSm = min(t0s, t1s);
  vec3 tBg = max(t0s, t1s);
  float tEnter = max(max(tSm.x, tSm.y), max(tSm.z, 0.0005));
  float tExit = min(min(tBg.x, tBg.y), min(tBg.z, best.t));
  if (tEnter > tExit) return;

  float t = tEnter;
  for (int i = 0; i < 48; i++) {
    vec3 p = ro + t * rd;
    float d = mapPlinth(p);
    if (d < 0.00018) {
      if (t < best.t) {
        best.t = t;
        best.n = calcPlinthNormal(p);
        best.mat = MAT_PLINTH;
        best.axis = vec3(1.0, 0.0, 0.0);
        best.axialU = p.x;
      }
      return;
    }
    t += max(d, 0.0004);
    if (t > tExit) break;
  }
}

void traceTubes(vec3 ro, vec3 rd, inout Hit best) {
  // 1) Chevron A-Frame Stand (4 analytical mitered brushed-aluminium cylinders at Z_STAND)
  vec3 cPeak = vec3(0.0, 0.395, Z_STAND);
  vec3 uLowL = normalize(vec3(0.715, 0.395, 0.0));
  vec3 uLowR = normalize(vec3(-0.715, 0.395, 0.0));
  hitMiterCylinder(ro, rd, cPeak, uLowL, R_STAND, vec3(0.0), vec3(0.0, -1.0, 0.0), vec3(0.0), vec3(1.0, 0.0, 0.0), MAT_STAND, best);
  hitMiterCylinder(ro, rd, cPeak, uLowR, R_STAND, vec3(0.0), vec3(0.0, -1.0, 0.0), vec3(0.0), vec3(-1.0, 0.0, 0.0), MAT_STAND, best);

  vec3 brL = vec3(-0.430, 0.1574, Z_STAND);
  vec3 brR = vec3( 0.430, 0.1574, Z_STAND);
  vec3 uUpL = normalize(vec3(0.430, 1.460 - 0.1574, 0.0));
  vec3 uUpR = normalize(vec3(-0.430, 1.460 - 0.1574, 0.0));
  vec3 nSeatL = vec3(uLowL.y, -uLowL.x, 0.0);
  vec3 nSeatR = vec3(-uLowR.y, uLowR.x, 0.0);
  hitMiterCylinder(ro, rd, brL, uUpL, R_STAND, brL, nSeatL, vec3(0.0), vec3(1.0, 0.0, 0.0), MAT_STAND, best);
  hitMiterCylinder(ro, rd, brR, uUpR, R_STAND, brR, nSeatR, vec3(0.0), vec3(-1.0, 0.0, 0.0), MAT_STAND, best);

  // 2) Hidden precision stainless micro-axles
  hitCappedRod(ro, rd, vec3(0.0, PIVOT1_Y, Z_STAND), vec3(0.0, PIVOT1_Y, Z_STICK1), 0.0145, MAT_AXLE, best);
  hitCappedRod(ro, rd, vec3(uPivot2, Z_STICK1), vec3(uPivot2, Z_STICK2), 0.013, MAT_AXLE, best);

  // 3) Main Long Stick 1 (Z_STICK1 = 0.0) & Secondary Short Stick 2 (Z_STICK2 = +0.095)
  hitCappedRod(ro, rd, vec3(uStick1.xy, Z_STICK1), vec3(uStick1.zw, Z_STICK1), R_STICK1, MAT_STICK1, best);
  hitCappedRod(ro, rd, vec3(uStick2.xy, Z_STICK2), vec3(uStick2.zw, Z_STICK2), R_STICK2, MAT_STICK2, best);
}

// Analytical 2D point-to-segment distance for silky continuous softbox shadows
float segDist2D(vec2 p, vec2 a, vec2 b, out float hOut) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float denom = max(dot(ba, ba), 1e-6);
  hOut = clamp(dot(pa, ba) / denom, 0.0, 1.0);
  return length(pa - ba * hOut);
}

float tubePlaneShadow(vec2 pXZ, float planeY, vec3 A, vec3 B, float rad, vec3 L, float strength) {
  if (max(A.y, B.y) <= planeY + 0.001) return 0.0;
  vec3 cA = A.y < planeY ? mix(B, A, (B.y - planeY) / max(B.y - A.y, 1e-4)) : A;
  vec3 cB = B.y < planeY ? mix(A, B, (A.y - planeY) / max(A.y - B.y, 1e-4)) : B;
  vec2 pA = cA.xz - ((cA.y - planeY) / L.y) * L.xz;
  vec2 pB = cB.xz - ((cB.y - planeY) / L.y) * L.xz;
  float h = 0.0;
  float d = segDist2D(pXZ, pA, pB, h);
  float elev = max(0.0, mix(cA.y, cB.y, h) - planeY);
  float penumbra = rad * 1.15 + elev * 0.115;
  float atten = 1.0 / (1.0 + elev * 0.55);
  return (1.0 - smoothstep(rad * 0.35, penumbra, d)) * strength * atten;
}

float evalTubeShadowsOnPlane(vec2 pXZ, float planeY) {
  vec3 L = normalize(vec3(-0.24, 1.0, 0.32));
  float sh = 0.0;
  sh += tubePlaneShadow(pXZ, planeY, vec3(-0.715, 0.0, Z_STAND), vec3(0.0, 0.395, Z_STAND), R_STAND, L, 0.22);
  sh += tubePlaneShadow(pXZ, planeY, vec3( 0.715, 0.0, Z_STAND), vec3(0.0, 0.395, Z_STAND), R_STAND, L, 0.22);
  sh += tubePlaneShadow(pXZ, planeY, vec3(-0.430, 0.1574, Z_STAND), vec3(0.0, 1.56, Z_STAND), R_STAND, L, 0.20);
  sh += tubePlaneShadow(pXZ, planeY, vec3( 0.430, 0.1574, Z_STAND), vec3(0.0, 1.56, Z_STAND), R_STAND, L, 0.20);
  sh += tubePlaneShadow(pXZ, planeY, vec3(uStick1.xy, Z_STICK1), vec3(uStick1.zw, Z_STICK1), R_STICK1, L, 0.24);
  sh += tubePlaneShadow(pXZ, planeY, vec3(uStick2.xy, Z_STICK2), vec3(uStick2.zw, Z_STICK2), R_STICK2, L, 0.22);
  return clamp(sh, 0.0, 0.46);
}

float rrect2D(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Exact 3D closest distance from reflected ray O + t*D (t>=0) to tube segment A->B for silky ghost-free satin reflection
float satinConeTube(vec3 O, vec3 D, vec3 A, vec3 B, float rad, float coneSpread) {
  vec3 u = B - A;
  vec3 w = O - A;
  float b = dot(D, u);
  float c = max(dot(u, u), 1e-6);
  float d = dot(D, w);
  float e = dot(u, w);
  float denom = max(c - b * b, 1e-5);
  float s = clamp((e - b * d) / denom, 0.0, 1.0);
  float t = dot(A + s * u - O, D);
  if (t < 0.0) {
    t = 0.0;
    s = clamp(-e / c, 0.0, 1.0);
  }
  float dist = length((O + t * D) - (A + s * u));
  float coneR = rad * 1.15 + t * coneSpread;
  float lobe = smoothstep(coneR, rad * 0.15, dist);
  return lobe * lobe * exp(-t * 1.25);
}

vec3 sampleRealBg(vec2 suv, float extraBlur) {
  vec2 iuv = clamp(suv * uBgUv.xy + uBgUv.zw, 0.001, 0.999);
  vec3 s = texture(uBgSharp, iuv).rgb;
  vec3 b = texture(uBgBlur, iuv).rgb;
  return mix(s, b, clamp(uBgBlurAmt + extraBlur, 0.0, 1.0));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Studio environment lookup for realistic brushed anodized 6061-T6 aluminium
vec3 studioMetalEnv(vec3 r, vec3 n) {
  // Overhead & front-left museum softboxes + rich steely studio contrast across curved metal walls
  float keyBox = smoothstep(0.46, 0.92, dot(r, normalize(vec3(-0.38, 0.74, 0.55))));
  float topStrip = smoothstep(0.36, 0.88, dot(r, normalize(vec3(0.16, 0.92, 0.35))));
  float fillRight = smoothstep(0.50, 0.93, dot(r, normalize(vec3(0.80, 0.28, 0.53))));
  vec3 softboxLights =
    vec3(1.00, 0.995, 0.985) * keyBox * 0.78 +
    vec3(0.97, 0.985, 1.00) * topStrip * 0.46 +
    vec3(0.93, 0.955, 1.00) * fillRight * 0.26;

  if (uHasBg == 1) {
    float rx = dot(r, uCamRight);
    float ry = dot(r, uCamUp);
    vec2 ruv = clamp(vec2(0.5 + 0.44 * rx, 0.5 + 0.44 * ry), 0.02, 0.98);
    vec2 envUv = clamp(ruv * uBgUv.xy + uBgUv.zw, 0.002, 0.998);
    vec3 photoSrgb = mix(texture(uBgSharp, envUv).rgb, texture(uBgBlur, envUv).rgb, 0.78);
    vec3 photoLin = pow(max(photoSrgb, vec3(0.0)), vec3(2.2)) * 1.38;
    vec3 envTint = mix(vec3(1.0), clamp(pow(max(uEnvAvg, vec3(0.08)), vec3(2.2)) * 2.4 + uEnvTop * 0.16 + uEnvBot * 0.10, 0.65, 1.45), 0.32);
    return photoLin * envTint + softboxLights * 0.42;
  }

  float frontBounce = smoothstep(0.15, 0.80, r.z) * 0.18;
  float skyGrad = mix(0.18, 0.64, clamp(r.y * 0.5 + 0.5, 0.0, 1.0));
  float plinthBounce = smoothstep(-0.02, -0.60, r.y) * 0.16;

  vec3 base = vec3(skyGrad - plinthBounce + frontBounce) * vec3(0.96, 0.975, 1.0);
  return base + softboxLights;
}

vec3 shadeAluminium(vec3 p, vec3 n, vec3 rd, vec3 axis, float axialU, int matId) {
  vec3 V = -rd;
  float ndv = clamp(dot(n, V), 0.0, 1.0);

  // Fine axial/circumferential micro-brushed anodized grain
  float brush = sin(axialU * 310.0 + dot(p, vec3(37.0, 53.0, 19.0))) * 0.5 +
                sin(axialU * 690.0) * 0.5;
  float microRough = brush * 0.016;

  // Anisotropic spread along rod axis
  vec3 T = normalize(axis - dot(axis, n) * n + vec3(1e-5));
  vec3 r0 = reflect(rd, n);
  vec3 r1 = normalize(r0 + T * 0.15);
  vec3 r2 = normalize(r0 - T * 0.15);
  vec3 env = (studioMetalEnv(r0, n) * 0.5 + studioMetalEnv(r1, n) * 0.25 + studioMetalEnv(r2, n) * 0.25);

  vec3 L1 = normalize(vec3(-0.42, 0.76, 0.50));
  vec3 L2 = normalize(vec3(0.58, 0.36, 0.73));
  float diff1 = max(dot(n, L1), 0.0);
  float diff2 = max(dot(n, L2), 0.0);

  // Crisp anisotropic brushed highlight spine along cylinder ridge
  vec3 H1 = normalize(L1 + V);
  float th1 = dot(T, H1);
  float nh1 = max(dot(n, H1), 0.0);
  float anisoSpec = pow(nh1, 22.0) * exp(-th1 * th1 * 3.2) * 0.64;

  // Strong steely metallic cylinder roll-off at grazing edges (matches photo's solid machined metal depth!)
  float edgeRim = mix(0.21, 1.06, pow(ndv, 0.76));

  vec3 albedo = vec3(0.74, 0.755, 0.78) + microRough;
  vec3 roomTint = uHasBg == 1 ? mix(vec3(1.0), clamp(uEnvAvg * 1.60 + uEnvTop * 0.12, 0.74, 1.34), 0.28) : vec3(1.0);
  vec3 col = albedo * roomTint * (0.24 + 0.48 * diff1 + 0.18 * diff2) * 0.48 + env * 0.56;
  col *= edgeRim;
  col += vec3(1.0, 0.996, 0.99) * anisoSpec;

  // Inter-layer contact ambient occlusion at crossings & plinth entries
  float ao = 1.0;
  if (matId == MAT_STAND) {
    float h1 = 0.0;
    float d1 = segDist2D(p.xy, uStick1.xy, uStick1.zw, h1);
    ao *= mix(0.54, 1.0, smoothstep(R_STICK1 * 0.55, R_STICK1 * 2.4, d1));
    ao *= mix(0.46, 1.0, smoothstep(0.0, 0.12, p.y));
    float dWeldL = length(p.xy - vec2(-0.430, 0.1574));
    float dWeldR = length(p.xy - vec2( 0.430, 0.1574));
    ao *= mix(0.68, 1.0, smoothstep(R_STAND * 0.50, R_STAND * 1.85, min(dWeldL, dWeldR)));
  } else if (matId == MAT_STICK1) {
    float h2 = 0.0;
    float d2 = segDist2D(p.xy, uStick2.xy, uStick2.zw, h2);
    ao *= mix(0.54, 1.0, smoothstep(R_STICK2 * 0.50, R_STICK2 * 2.3, d2));
  }
  return col * ao;
}

vec3 galleryBackdrop(vec3 ro, vec3 rd) {
  // Seamless museum photography cyclorama backdrop (warm architectural gallery paper/stone)
  float upT = clamp(rd.y * 1.6 + 0.38, 0.0, 1.0);
  vec3 wallTop = vec3(0.925, 0.916, 0.896);
  vec3 wallMid = vec3(0.948, 0.940, 0.922);
  vec3 col = mix(wallMid, wallTop, smoothstep(0.25, 0.95, upT));
  float vig = length(vec2(rd.x * 0.72, rd.y - 0.04));
  col *= 1.0 - smoothstep(0.18, 0.95, vig) * 0.085;
  return col;
}

vec3 toneMap(vec3 c) {
  // Neutral photographic filmic roll-off preserving crisp pure whites & rich matte blacks
  c = max(c, vec3(0.0));
  vec3 x = c * 1.03;
  vec3 mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));
}

vec3 renderRaySrgb(vec3 ro, vec3 rd, vec2 screenUV) {
  Hit best;
  best.t = 1e9;
  best.n = vec3(0.0, 1.0, 0.0);
  best.mat = MAT_NONE;
  best.axis = vec3(0.0, 1.0, 0.0);
  best.axialU = 0.0;

  // Desk plane at Y = DESK_Y (-0.35)
  if (rd.y < -1e-5) {
    float tDesk = (DESK_Y - ro.y) / rd.y;
    if (tDesk > 0.0 && tDesk < 28.0) {
      best.t = tDesk;
      best.n = vec3(0.0, 1.0, 0.0);
      best.mat = MAT_DESK;
    }
  }

  hitPlinth(ro, rd, best);
  traceTubes(ro, rd, best);

  if (best.mat == MAT_NONE) {
    if (uHasBg == 1) return sampleRealBg(screenUV, 0.0);
    return toneMap(galleryBackdrop(ro, rd));
  }

  vec3 p = ro + best.t * rd;

  if (best.mat == MAT_DESK) {
    // Seamless cyclorama fade into backdrop so zero artificial horizon line
    float distFade = smoothstep(2.4, 8.8, length(p.xz - vec2(0.0, 0.2)));

    // 1) Analytical 2D rounded-rect multi-scale softbox shadow under matte black plinth
    float dTight = rrect2D(p.xz - vec2(0.015, -0.015), vec2(1.135, 0.475), 0.025);
    float dSoft  = rrect2D(p.xz - vec2(0.055, -0.065), vec2(1.155, 0.495), 0.08);
    float shTight = (1.0 - smoothstep(-0.015, 0.045, dTight)) * 0.56;
    float shMid   = (1.0 - smoothstep(-0.04, 0.22, dSoft)) * 0.28;
    float shWide  = (1.0 - smoothstep(-0.10, 0.62, dSoft)) * 0.12;
    float plinthShadow = clamp(shTight + shMid + shWide, 0.0, 0.78);

    // 2) Analytical 2D capsule penumbra shadows of stand & moving sticks on desk
    float stickShadow = evalTubeShadowsOnPlane(p.xz, DESK_Y);
    float rawOcc = (1.0 - plinthShadow) * (1.0 - stickShadow * 0.72);

    if (uHasBg == 1) {
      float occ = mix(rawOcc, 1.0, distFade);
      return sampleRealBg(screenUV, 0.0) * mix(1.0, occ, 0.94);
    }

    vec3 bg = galleryBackdrop(ro, rd);
    vec3 deskCol = vec3(0.922, 0.912, 0.892);
    float spot = 1.0 - smoothstep(0.4, 3.6, length(p.xz * vec2(0.75, 1.05))) * 0.075;
    deskCol *= spot * rawOcc;
    return toneMap(mix(deskCol, bg, distFade));
  }

  vec3 linCol;
  if (best.mat == MAT_PLINTH) {
    vec3 n = best.n;
    vec3 V = -rd;
    float ndv = clamp(dot(n, V), 0.0, 1.0);
    vec3 L1 = normalize(vec3(-0.34, 0.82, 0.46));
    vec3 H1 = normalize(L1 + V);

    // Deep jet matte-satin black anodized plinth (faithful to reference photo's rich obsidian black!)
    float topMask = clamp(n.y, 0.0, 1.0);
    vec3 baseAlbedo = mix(vec3(0.0085, 0.009, 0.0105), vec3(0.019, 0.020, 0.0225), topMask);
    float diff = max(dot(n, L1), 0.0);
    float bevelSpec = pow(max(dot(n, H1), 0.0), 42.0) * 0.13;
    float fresnel = 0.025 + 0.14 * pow(1.0 - ndv, 4.0);

    vec3 envSpecTint = uHasBg == 1 ? mix(vec3(1.0), clamp(uEnvAvg * 1.65 + uEnvTop * 0.15, 0.75, 1.35), 0.35) : vec3(1.0);
    vec3 col = baseAlbedo * envSpecTint * (0.48 + 0.65 * diff) + vec3(0.92, 0.94, 0.98) * envSpecTint * bevelSpec;

    // Continuous analytical cone-segment satin reflection on black plinth top (zero ghost lines!)
    if (n.y > 0.55) {
      vec3 reflDir = reflect(rd, n);
      vec3 O = p + n * 0.002;
      float rGlow = 0.0;
      rGlow += satinConeTube(O, reflDir, vec3(-0.715, 0.0, Z_STAND), vec3(0.0, 0.395, Z_STAND), R_STAND, 0.135);
      rGlow += satinConeTube(O, reflDir, vec3( 0.715, 0.0, Z_STAND), vec3(0.0, 0.395, Z_STAND), R_STAND, 0.135);
      rGlow += satinConeTube(O, reflDir, vec3(-0.430, 0.1574, Z_STAND), vec3(0.0, 1.56, Z_STAND), R_STAND, 0.15) * 0.55;
      rGlow += satinConeTube(O, reflDir, vec3( 0.430, 0.1574, Z_STAND), vec3(0.0, 1.56, Z_STAND), R_STAND, 0.15) * 0.55;
      rGlow += satinConeTube(O, reflDir, vec3(uStick1.xy, Z_STICK1), vec3(uStick1.zw, Z_STICK1), R_STICK1, 0.14) * 0.85;
      rGlow = clamp(rGlow, 0.0, 1.15);

      // Soft studio room ambient sheen + silver tube reflection on satin black anodized top
      vec3 roomSheen = vec3(0.012, 0.013, 0.015) * (0.5 + 0.5 * smoothstep(-0.45, 0.45, -p.z));
      vec3 tubeRefl = vec3(0.56, 0.58, 0.61) * rGlow * (0.14 + fresnel * 0.75);
      if (uHasBg == 1) {
        float rx = dot(reflDir, uCamRight);
        float ry = dot(reflDir, uCamUp);
        vec2 ruv = clamp(vec2(0.5 + 0.42 * rx, 0.5 + 0.42 * ry), 0.02, 0.98);
        vec2 envUv = clamp(ruv * uBgUv.xy + uBgUv.zw, 0.002, 0.998);
        vec3 envLin = pow(max(texture(uBgBlur, envUv).rgb, vec3(0.0)), vec3(2.2));
        roomSheen = mix(roomSheen, envLin * (0.042 + fresnel * 0.20), 0.78);
        tubeRefl *= envSpecTint;
      }
      col += (roomSheen + tubeRefl) * topMask;

      // Deep velvety contact shadow pool around chevron tube entry points + dynamic stick shadows
      float dEntryL = length(p.xz - vec2(-0.715, Z_STAND));
      float dEntryR = length(p.xz - vec2( 0.715, Z_STAND));
      float entryAO = mix(0.14, 1.0, smoothstep(R_STAND * 0.75, R_STAND * 3.6, min(dEntryL, dEntryR)));
      float topSh = evalTubeShadowsOnPlane(p.xz, 0.0);
      col *= entryAO * (1.0 - topSh * 0.68);

      float dCoil = length(p.xz);
      col += vec3(0.008, 0.012, 0.018) * uPulse * exp(-dCoil * dCoil * 14.0) * 0.25;
    } else {
      if (uHasBg == 1) {
        vec3 envSide = pow(max(uEnvAvg, vec3(0.0)), vec3(2.2));
        col += envSide * fresnel * 0.09;
      }
      col *= mix(0.35, 1.0, smoothstep(-0.35, -0.29, p.y));
    }
    linCol = col;
  } else if (best.mat == MAT_AXLE) {
    // Precision turned stainless micro-axle tucked in shadow between tubes
    float ndl = max(dot(best.n, normalize(vec3(-0.3, 0.7, 0.6))), 0.0);
    linCol = vec3(0.24, 0.25, 0.27) + vec3(0.42) * pow(ndl, 4.0);
  } else {
    linCol = shadeAluminium(p, best.n, rd, best.axis, best.axialU, best.mat);
  }
  return toneMap(linCol);
}

void main() {
  float objScale = max(0.25, uObjTrans.z);
  vec2 screenUV = gl_FragCoord.xy / uRes;
  vec3 sum = vec3(0.0);
  if (uAA > 1.5) {
    // 2x2 rotated-grid supersampling for razor-sharp sub-pixel metal silhouettes
    const vec2 OFFS[4] = vec2[4](
      vec2(-0.375, -0.125),
      vec2( 0.125, -0.375),
      vec2( 0.375,  0.125),
      vec2(-0.125,  0.375)
    );
    for (int i = 0; i < 4; i++) {
      vec2 fragPt = gl_FragCoord.xy + OFFS[i];
      vec2 objFrag = (fragPt - (vec2(0.5) + uObjTrans.xy) * uRes) / objScale + 0.5 * uRes;
      vec2 uv = (objFrag - 0.5 * uRes) / uRes.y;
      vec3 rd = normalize(uv.x * uCamRight + uv.y * uCamUp + uFocal * uCamFwd);
      sum += renderRaySrgb(uCamPos, rd, fragPt / uRes);
    }
    sum *= 0.25;
  } else {
    vec2 objFrag = (gl_FragCoord.xy - (vec2(0.5) + uObjTrans.xy) * uRes) / objScale + 0.5 * uRes;
    vec2 uv = (objFrag - 0.5 * uRes) / uRes.y;
    vec3 rd = normalize(uv.x * uCamRight + uv.y * uCamUp + uFocal * uCamFwd);
    sum = renderRaySrgb(uCamPos, rd, screenUV);
  }
  float dither = (hash12(gl_FragCoord.xy) - hash12(gl_FragCoord.xy + vec2(17.3, 29.7))) / 255.0;
  fragColor = vec4(clamp(sum + dither, 0.0, 1.0), 1.0);
}`;

  let gl = null;
  let glProg = null;
  let glVao = null;
  let glUniforms = null;
  let isSoftwareGL = false;
  let ctx2d = null;
  let cssWidth = 1;
  let cssHeight = 1;
  let pixelDpr = 1;

  function compileShader(context, type, src) {
    const sh = context.createShader(type);
    context.shaderSource(sh, src);
    context.compileShader(sh);
    if (!context.getShaderParameter(sh, context.COMPILE_STATUS)) {
      context.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function initWebGL() {
    if (!stage) return false;
    // Probe shader compile & link on an offscreen test canvas first so stage's 2D fallback is never poisoned
    let probe = null;
    try {
      const testCanvas = document.createElement('canvas');
      probe = testCanvas.getContext('webgl2');
      if (!probe) return false;
      const tvs = compileShader(probe, probe.VERTEX_SHADER, VERT_SRC);
      const tfs = compileShader(probe, probe.FRAGMENT_SHADER, FRAG_SRC);
      if (!tvs || !tfs) return false;
      const tprog = probe.createProgram();
      probe.attachShader(tprog, tvs);
      probe.attachShader(tprog, tfs);
      probe.linkProgram(tprog);
      const ok = Boolean(probe.getProgramParameter(tprog, probe.LINK_STATUS));
      probe.deleteProgram(tprog);
      probe.deleteShader(tvs);
      probe.deleteShader(tfs);
      const loseExt = probe.getExtension('WEBGL_lose_context');
      if (loseExt) loseExt.loseContext();
      if (!ok) return false;
    } catch {
      return false;
    }

    let context = null;
    try {
      context = stage.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true
      });
    } catch {
      context = null;
    }
    if (!context) return false;

    const vs = compileShader(context, context.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(context, context.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return false;

    const prog = context.createProgram();
    context.attachShader(prog, vs);
    context.attachShader(prog, fs);
    context.linkProgram(prog);
    context.deleteShader(vs);
    context.deleteShader(fs);
    if (!context.getProgramParameter(prog, context.LINK_STATUS)) {
      context.deleteProgram(prog);
      return false;
    }

    const vao = context.createVertexArray();
    try {
      const dbg = context.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = String(
        (dbg && context.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) ||
        context.getParameter(context.RENDERER) || ''
      );
      isSoftwareGL = /swiftshader|llvmpipe|software|basic render/i.test(rendererStr);
    } catch {
      isSoftwareGL = false;
    }
    gl = context;
    glProg = prog;
    glVao = vao;
    glUniforms = {
      uRes: context.getUniformLocation(prog, 'uRes'),
      uCamPos: context.getUniformLocation(prog, 'uCamPos'),
      uCamFwd: context.getUniformLocation(prog, 'uCamFwd'),
      uCamRight: context.getUniformLocation(prog, 'uCamRight'),
      uCamUp: context.getUniformLocation(prog, 'uCamUp'),
      uFocal: context.getUniformLocation(prog, 'uFocal'),
      uStick1: context.getUniformLocation(prog, 'uStick1'),
      uStick2: context.getUniformLocation(prog, 'uStick2'),
      uPivot2: context.getUniformLocation(prog, 'uPivot2'),
      uPulse: context.getUniformLocation(prog, 'uPulse'),
      uAA: context.getUniformLocation(prog, 'uAA'),
      uHasBg: context.getUniformLocation(prog, 'uHasBg'),
      uBgSharp: context.getUniformLocation(prog, 'uBgSharp'),
      uBgBlur: context.getUniformLocation(prog, 'uBgBlur'),
      uBgBlurAmt: context.getUniformLocation(prog, 'uBgBlurAmt'),
      uBgUv: context.getUniformLocation(prog, 'uBgUv'),
      uObjTrans: context.getUniformLocation(prog, 'uObjTrans'),
      uEnvAvg: context.getUniformLocation(prog, 'uEnvAvg'),
      uEnvTop: context.getUniformLocation(prog, 'uEnvTop'),
      uEnvBot: context.getUniformLocation(prog, 'uEnvBot')
    };
    return true;
  }

  function initRenderer() {
    if (initWebGL()) {
      ctx2d = null;
      return;
    }
    gl = null;
    try {
      ctx2d = stage.getContext('2d');
    } catch {
      ctx2d = null;
    }
  }

  function resizeStage() {
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    cssWidth = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    cssHeight = Math.max(1, Math.round(rect.height || window.innerHeight || 1));
    // Clamp DPR <= 2 and cap longest pixel edge <= 3840 per KNOWLEDGE-SENSOR-INSTRUMENT.md
    const rawDpr = isSoftwareGL ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const maxEdge = Math.max(cssWidth, cssHeight) * rawDpr;
    pixelDpr = maxEdge > 3840 ? (3840 / Math.max(cssWidth, cssHeight)) : rawDpr;
    const pw = Math.max(1, Math.round(cssWidth * pixelDpr));
    const ph = Math.max(1, Math.round(cssHeight * pixelDpr));
    if (stage.width !== pw || stage.height !== ph) {
      stage.width = pw;
      stage.height = ph;
    }
  }

  // High-craft Canvas 2D fallback (if WebGL 2 is unavailable)
  function drawMetalCylinder2D(c, pA, pB, rPx) {
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const grad = c.createLinearGradient(
      (pA.x + pB.x) * 0.5 - nx * rPx,
      (pA.y + pB.y) * 0.5 - ny * rPx,
      (pA.x + pB.x) * 0.5 + nx * rPx,
      (pA.y + pB.y) * 0.5 + ny * rPx
    );
    grad.addColorStop(0.0, '#4c5158');
    grad.addColorStop(0.24, '#b8bec5');
    grad.addColorStop(0.46, '#fcfcfb');
    grad.addColorStop(0.74, '#b2b7be');
    grad.addColorStop(1.0, '#43484f');

    c.save();
    c.beginPath();
    c.moveTo(pA.x - nx * rPx, pA.y - ny * rPx);
    c.lineTo(pB.x - nx * rPx, pB.y - ny * rPx);
    c.lineTo(pB.x + nx * rPx, pB.y + ny * rPx);
    c.lineTo(pA.x + nx * rPx, pA.y + ny * rPx);
    c.closePath();
    c.fillStyle = grad;
    c.fill();
    c.restore();
  }

  function render2DFallback(cam, kin) {
    if (!ctx2d) return;
    const c = ctx2d;
    const w = stage.width;
    const h = stage.height;
    c.save();
    const hasRealBg = Boolean(backdrop && backdrop.draw2DBackground(c, w, h, false));
    if (!hasRealBg) {
      const bgGrad = c.createRadialGradient(w * 0.48, h * 0.42, h * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      bgGrad.addColorStop(0, '#f1efe8');
      bgGrad.addColorStop(1, '#ddd9d0');
      c.fillStyle = bgGrad;
      c.fillRect(0, 0, w, h);
    } else {
      const pose = backdrop.getPose();
      c.translate(w * (0.5 + pose.objX), h * (0.5 + pose.objY));
      c.scale(pose.objScale, pose.objScale);
      c.translate(-w * 0.5, -h * 0.5);
    }

    // Desk shadow
    const bFL = cam.project(-GEOM.baseHalfX, GEOM.baseBotY, GEOM.baseHalfZ);
    const bFR = cam.project(GEOM.baseHalfX, GEOM.baseBotY, GEOM.baseHalfZ);
    const tFL = cam.project(-GEOM.baseHalfX, GEOM.baseTopY, GEOM.baseHalfZ);
    const tFR = cam.project(GEOM.baseHalfX, GEOM.baseTopY, GEOM.baseHalfZ);
    const tBL = cam.project(-GEOM.baseHalfX, GEOM.baseTopY, -GEOM.baseHalfZ);
    const tBR = cam.project(GEOM.baseHalfX, GEOM.baseTopY, -GEOM.baseHalfZ);

    const shGrad = c.createRadialGradient((bFL.x + bFR.x) * 0.5, bFL.y + 8 * pixelDpr, 10, (bFL.x + bFR.x) * 0.5, bFL.y + 10 * pixelDpr, (bFR.x - bFL.x) * 0.62);
    shGrad.addColorStop(0, 'rgba(20, 22, 25, 0.34)');
    shGrad.addColorStop(1, 'rgba(20, 22, 25, 0)');
    c.fillStyle = shGrad;
    c.fillRect(bFL.x - 60 * pixelDpr, tBL.y, (bFR.x - bFL.x) + 120 * pixelDpr, (bFL.y - tBL.y) + 60 * pixelDpr);

    // Matte satin black plinth first (top face + front face) so back top edge never covers stand roots
    c.beginPath();
    c.moveTo(tBL.x, tBL.y);
    c.lineTo(tBR.x, tBR.y);
    c.lineTo(tFR.x, tFR.y);
    c.lineTo(tFL.x, tFL.y);
    c.closePath();
    c.fillStyle = '#202226';
    c.fill();

    c.beginPath();
    c.moveTo(tFL.x, tFL.y);
    c.lineTo(tFR.x, tFR.y);
    c.lineTo(bFR.x, bFR.y);
    c.lineTo(bFL.x, bFL.y);
    c.closePath();
    c.fillStyle = '#101114';
    c.fill();

    // Stand tubes rising from plinth top
    const sEntryL = cam.project(-0.715, 0.0, GEOM.zStand);
    const sEntryR = cam.project(0.715, 0.0, GEOM.zStand);
    const sMid = cam.project(0.0, 0.395, GEOM.zStand);
    const sBrL = cam.project(-0.430, 0.1574, GEOM.zStand);
    const sBrR = cam.project(0.430, 0.1574, GEOM.zStand);
    const sSpire = cam.project(0.0, 1.56, GEOM.zStand);
    const rSt = GEOM.rStand * sMid.scale;

    drawMetalCylinder2D(c, sEntryL, sMid, rSt);
    drawMetalCylinder2D(c, sEntryR, sMid, rSt);
    drawMetalCylinder2D(c, sBrL, sSpire, rSt);
    drawMetalCylinder2D(c, sBrR, sSpire, rSt);

    // Stick 1 & Stick 2
    const p1A = cam.project(kin.t1TailX, kin.t1TailY, GEOM.zStick1);
    const p1B = cam.project(kin.t1HeadX, kin.t1HeadY, GEOM.zStick1);
    drawMetalCylinder2D(c, p1A, p1B, GEOM.rStick1 * p1A.scale);

    const p2A = cam.project(kin.t2ShortX, kin.t2ShortY, GEOM.zStick2);
    const p2B = cam.project(kin.t2LongX, kin.t2LongY, GEOM.zStick2);
    drawMetalCylinder2D(c, p2A, p2B, GEOM.rStick2 * p2A.scale);
    c.restore();
  }

  function renderFrame() {
    if (!stage) return;
    const pw = stage.width;
    const ph = stage.height;
    const cam = getCamera(pw, ph);
    const kin = sim.computeKinematics();

    if (gl && glProg && !gl.isContextLost()) {
      gl.viewport(0, 0, pw, ph);
      gl.useProgram(glProg);
      gl.bindVertexArray(glVao);
      gl.uniform2f(glUniforms.uRes, pw, ph);
      gl.uniform3f(glUniforms.uCamPos, cam.ro[0], cam.ro[1], cam.ro[2]);
      gl.uniform3f(glUniforms.uCamFwd, cam.fw[0], cam.fw[1], cam.fw[2]);
      gl.uniform3f(glUniforms.uCamRight, cam.rt[0], cam.rt[1], cam.rt[2]);
      gl.uniform3f(glUniforms.uCamUp, cam.up[0], cam.up[1], cam.up[2]);
      gl.uniform1f(glUniforms.uFocal, cam.focal);
      gl.uniform4f(glUniforms.uStick1, kin.t1TailX, kin.t1TailY, kin.t1HeadX, kin.t1HeadY);
      gl.uniform4f(glUniforms.uStick2, kin.t2ShortX, kin.t2ShortY, kin.t2LongX, kin.t2LongY);
      gl.uniform2f(glUniforms.uPivot2, kin.p2x, kin.p2y);
      gl.uniform1f(glUniforms.uPulse, sim.state.coilPulse);
      // 2x2 rotated-grid supersampling on hardware GPUs at standard DPR; 1x on Retina or software GL
      gl.uniform1f(glUniforms.uAA, (!isSoftwareGL && pixelDpr <= 1.35) ? 2.0 : 1.0);
      if (backdrop) {
        backdrop.bindWebGLTextures(gl, 0, 1);
        const bu = backdrop.getWebGLUniforms(cssWidth, cssHeight);
        gl.uniform1i(glUniforms.uHasBg, bu.active);
        gl.uniform1i(glUniforms.uBgSharp, 0);
        gl.uniform1i(glUniforms.uBgBlur, 1);
        gl.uniform1f(glUniforms.uBgBlurAmt, bu.blur);
        gl.uniform4fv(glUniforms.uBgUv, bu.uvTrans);
        gl.uniform4fv(glUniforms.uObjTrans, bu.objTrans);
        gl.uniform3fv(glUniforms.uEnvAvg, bu.envAvg);
        gl.uniform3fv(glUniforms.uEnvTop, bu.envTop);
        gl.uniform3fv(glUniforms.uEnvBot, bu.envBot);
      } else {
        gl.uniform1i(glUniforms.uHasBg, 0);
        gl.uniform4f(glUniforms.uObjTrans, 0, 0, 1, 0);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    render2DFallback(cam, kin);
  }

  if (stage) {
    stage.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      stopLoop();
    });
    stage.addEventListener('webglcontextrestored', () => {
      initRenderer();
      resizeStage();
      renderFrame();
      ensureLoop();
    });
  }

  // =========================================================================
  // Animation Loop Lifecycle (Zero Idle/Background Battery Drain)
  // =========================================================================
  let rafId = 0;
  let lastFrameTs = 0;

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameTs = 0;
  }

  function tick(ts) {
    rafId = 0;
    if (document.hidden) {
      lastFrameTs = 0;
      return;
    }
    const dt = lastFrameTs > 0 ? Math.min((ts - lastFrameTs) / 1000, 0.05) : (1 / 60);
    lastFrameTs = ts;

    sim.step(dt);
    renderFrame();
    updateAudioFrame();

    if (sim.state.atRest && !sim.state.perpetual && sim.state.grabbed === 0) {
      suspendAudio();
      releaseWakeLock();
      lastFrameTs = 0;
      return;
    }
    rafId = requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (document.hidden) return;
    if (!rafId) {
      lastFrameTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function requestFrame() {
    if (document.hidden) return;
    renderFrame();
    if (!sim.state.atRest || sim.state.perpetual || sim.state.grabbed !== 0) {
      ensureLoop();
    }
  }

  // =========================================================================
  // Immersive Top Bar (#chrome) & Direct Pointer Manipulation on Sticks
  // =========================================================================
  let immersiveTimer = 0;
  let isImmersive = false;

  function setImmersive(hide) {
    isImmersive = Boolean(hide);
    if (chrome) chrome.classList.toggle('is-immersive', isImmersive);
  }

  function scheduleImmersive(delayMs = 3400) {
    clearTimeout(immersiveTimer);
    if (dialog && dialog.open) return;
    immersiveTimer = setTimeout(() => {
      if (dialog && dialog.open) return;
      if (document.activeElement === helpBtn) return;
      if (!sim.state.atRest) setImmersive(true);
    }, delayMs);
  }

  function scheduleChromeHide(delayMs = 2600) {
    scheduleImmersive(delayMs);
  }

  function wakeChrome() {
    setImmersive(false);
    scheduleImmersive(4200);
  }

  // --- Real Photo Optical Backdrop & Framing Lock (v002) ---
  const backdrop = typeof createRealBackdrop === 'function' ? createRealBackdrop({
    slug: 'swinging-sticks',
    mode: 'webgl',
    dialog,
    stageEl: stage,
    showToast,
    onChange: () => requestFrame(),
    onEnterFraming: () => hideChrome(),
    onExitFraming: () => scheduleChromeHide(2600)
  }) : null;

  function ptSegDistCss(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const wx = px - ax;
    const wy = py - ay;
    const l2 = vx * vx + vy * vy || 1e-6;
    const t = clamp((wx * vx + wy * vy) / l2, 0, 1);
    return {
      dist: Math.hypot(wx - t * vx, wy - t * vy),
      t
    };
  }

  let activePointerId = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let pointerMoved = false;
  let grabInvertSide = false;
  let lastMoveTime = 0;

  function hitTestSticks(clientX, clientY, pointerType) {
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    const [ox, oy] = backdrop ? backdrop.toObjectClient(clientX, clientY, rect) : [clientX, clientY];
    const px = ox - rect.left;
    const py = oy - rect.top;
    const objScale = backdrop && backdrop.isActive() ? Math.max(0.4, backdrop.getPose().objScale) : 1;
    const cam = getCamera(rect.width, rect.height);
    const kin = sim.computeKinematics();

    const s1A = cam.project(kin.t1TailX, kin.t1TailY, GEOM.zStick1);
    const s1B = cam.project(kin.t1HeadX, kin.t1HeadY, GEOM.zStick1);
    const s2A = cam.project(kin.t2ShortX, kin.t2ShortY, GEOM.zStick2);
    const s2B = cam.project(kin.t2LongX, kin.t2LongY, GEOM.zStick2);

    const hitThreshold = (pointerType === 'touch' ? 46 : 30) / objScale;
    const tieMargin = 8 / objScale;
    const d2 = ptSegDistCss(px, py, s2A.x, s2A.y, s2B.x, s2B.y);
    const d1 = ptSegDistCss(px, py, s1A.x, s1A.y, s1B.x, s1B.y);

    if (d2.dist <= hitThreshold && (d2.dist <= d1.dist + tieMargin)) {
      const wp = cam.screenToPlaneZ(ox, oy, rect, GEOM.zStick2);
      const dx = wp.x - kin.p2x;
      const dy = wp.y - kin.p2y;
      const rawAng = Math.atan2(dx, -dy);
      const diffSame = Math.abs(wrapAngle(rawAng - sim.state.th2));
      const invert = diffSame > Math.PI * 0.5;
      return { which: 2, invert, angle: invert ? wrapAngle(rawAng + Math.PI) : rawAng };
    }
    if (d1.dist <= hitThreshold) {
      const wp = cam.screenToPlaneZ(ox, oy, rect, GEOM.zStick1);
      const dx = wp.x - kin.p1x;
      const dy = wp.y - kin.p1y;
      const rawAng = Math.atan2(dx, -dy);
      const diffSame = Math.abs(wrapAngle(rawAng - sim.state.th1));
      const invert = diffSame > Math.PI * 0.5;
      return { which: 1, invert, angle: invert ? wrapAngle(rawAng + Math.PI) : rawAng };
    }
    return null;
  }

  function computeGrabAngle(clientX, clientY, which, invert) {
    const rect = stage.getBoundingClientRect();
    const [ox, oy] = backdrop ? backdrop.toObjectClient(clientX, clientY, rect) : [clientX, clientY];
    const cam = getCamera(rect.width, rect.height);
    const kin = sim.computeKinematics();
    const planeZ = which === 2 ? GEOM.zStick2 : GEOM.zStick1;
    const pivX = which === 2 ? kin.p2x : kin.p1x;
    const pivY = which === 2 ? kin.p2y : kin.p1y;
    const wp = cam.screenToPlaneZ(ox, oy, rect, planeZ);
    const dx = wp.x - pivX;
    const dy = wp.y - pivY;
    if (Math.hypot(dx, dy) < 0.04) {
      return which === 2 ? sim.state.th2 : sim.state.th1;
    }
    const rawAng = Math.atan2(dx, -dy);
    return invert ? wrapAngle(rawAng + Math.PI) : rawAng;
  }

  function registerFirstGesture() {
    if (!userHasInteracted) {
      userHasInteracted = true;
    }
    ensureAudio();
    syncWakeLock();
  }

  if (stage) {
    stage.addEventListener('pointerdown', e => {
      if (backdrop && backdrop.isFraming()) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (activePointerId !== null) return;
      registerFirstGesture();

      activePointerId = e.pointerId;
      pointerStartX = e.clientX;
      pointerStartY = e.clientY;
      pointerMoved = false;
      lastMoveTime = performance.now();

      const hit = hitTestSticks(e.clientX, e.clientY, e.pointerType);
      if (hit) {
        grabInvertSide = hit.invert;
        sim.beginGrab(hit.which, hit.angle);
        stage.classList.add('is-dragging');
        try { stage.setPointerCapture(e.pointerId); } catch {}
        setImmersive(true);
        ensureLoop();
      } else {
        try { stage.setPointerCapture(e.pointerId); } catch {}
      }
    });

    stage.addEventListener('pointermove', e => {
      if (backdrop && backdrop.isFraming()) return;
      if (e.pointerType === 'mouse' && activePointerId === null && e.clientY < 68) {
        wakeChrome();
      }
      if (e.pointerId !== activePointerId) return;
      const dist = Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY);
      if (dist > 6) pointerMoved = true;

      if (sim.state.grabbed) {
        const now = performance.now();
        const dt = Math.max(0.002, (now - lastMoveTime) / 1000);
        lastMoveTime = now;
        const ang = computeGrabAngle(e.clientX, e.clientY, sim.state.grabbed, grabInvertSide);
        sim.moveGrab(ang, dt);
        ensureLoop();
      }
    });

    const finishPointer = e => {
      if (e.pointerId !== activePointerId) return;
      try {
        if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
      } catch {}
      activePointerId = null;
      stage.classList.remove('is-dragging');

      if (sim.state.grabbed) {
        sim.endGrab(0);
        ensureLoop();
        scheduleImmersive(2600);
      } else if (!pointerMoved) {
        // Tap on empty gallery background toggles top bar visibility
        if (isImmersive) wakeChrome();
        else setImmersive(true);
      }
    };

    stage.addEventListener('pointerup', finishPointer);
    stage.addEventListener('pointercancel', finishPointer);
  }

  // =========================================================================
  // Dialog Controls, Blur Guard, Fullscreen, Share & Keyboard Shortcuts
  // =========================================================================
  if (helpBtn && dialog) {
    helpBtn.addEventListener('pointerdown', () => {
      helpBtn.dataset.pointerOpen = '1';
    });
    helpBtn.onclick = () => {
      clearTimeout(immersiveTimer);
      setImmersive(false);
      dialog.showModal();
      if (helpBtn.dataset.pointerOpen === '1') {
        delete helpBtn.dataset.pointerOpen;
        helpBtn.blur();
      }
    };
    dialog.addEventListener('close', () => {
      if (document.activeElement === helpBtn) helpBtn.blur();
      scheduleImmersive(3800);
      requestFrame();
    });
    dialog.addEventListener('click', e => {
      if (e.target === dialog) dialog.close();
    });
  }
  if (closeBtn && dialog) {
    closeBtn.onclick = e => {
      e.preventDefault();
      dialog.close();
    };
  }

  function setPerpetualMode(on, announce) {
    sim.state.perpetual = Boolean(on);
    try { localStorage.setItem(drivePrefKey, sim.state.perpetual ? '1' : '0'); } catch {}
    if (sim.state.perpetual && sim.state.atRest) {
      sim.nudge(1);
    }
    syncToggleLabels();
    ensureLoop();
    syncWakeLock();
    if (announce) {
      const t = currentMessages();
      showToast(sim.state.perpetual ? t.modePerpetualToast : t.modeInertiaToast);
    }
  }

  if (driveBtn) {
    driveBtn.onclick = () => {
      registerFirstGesture();
      setPerpetualMode(!sim.state.perpetual, true);
    };
  }

  function hideChrome() {
    clearTimeout(immersiveTimer);
    setImmersive(true);
  }

  if (nudgeBtn) {
    nudgeBtn.onclick = () => {
      registerFirstGesture();
      sim.nudge();
      if (dialog && dialog.open) dialog.close();
      hideChrome();
      ensureLoop();
      ensureAudio();
      syncWakeLock();
    };
  }

  if (calmBtn) {
    calmBtn.onclick = () => {
      sim.restSticks();
      try { localStorage.setItem(drivePrefKey, '0'); } catch {}
      syncToggleLabels();
      stopLoop();
      renderFrame();
      suspendAudio();
      releaseWakeLock();
      if (dialog && dialog.open) dialog.close();
      hideChrome();
      showToast(currentMessages().restedToast);
    };
  }

  if (soundBtn) {
    soundBtn.onclick = () => {
      soundEnabled = !soundEnabled;
      try { localStorage.setItem(soundPrefKey, soundEnabled ? '1' : '0'); } catch {}
      syncToggleLabels();
      if (soundEnabled) {
        registerFirstGesture();
      } else {
        suspendAudio();
      }
    };
  }

  // Fullscreen capability detection (no fake button on unsupported platforms)
  const docEl = document.documentElement;
  const canFullscreen = Boolean(
    (docEl && typeof docEl.requestFullscreen === 'function' && document.fullscreenEnabled !== false) ||
    (docEl && typeof docEl.webkitRequestFullscreen === 'function')
  );
  if (fullscreenBtn) {
    fullscreenBtn.toggleAttribute('hidden', !canFullscreen);
    if (canFullscreen) {
      fullscreenBtn.onclick = async () => {
        try {
          const active = document.fullscreenElement || document.webkitFullscreenElement;
          if (active) {
            if (typeof document.exitFullscreen === 'function') await document.exitFullscreen();
            else if (typeof document.webkitExitFullscreen === 'function') document.webkitExitFullscreen();
          } else if (typeof docEl.requestFullscreen === 'function') {
            await docEl.requestFullscreen();
          } else if (typeof docEl.webkitRequestFullscreen === 'function') {
            docEl.webkitRequestFullscreen();
          }
        } catch {}
        syncToggleLabels();
      };
      document.addEventListener('fullscreenchange', syncToggleLabels);
      document.addEventListener('webkitfullscreenchange', syncToggleLabels);
    }
  }

  if (shareBtn) {
    shareBtn.onclick = async () => {
      const t = currentMessages();
      const url = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
      const title = document.title;
      const summary = url ? `${title} — ${url}` : title;
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share(url ? { title, text: title, url } : { title, text: title });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(summary);
          showToast(t.shareCopied);
          return;
        } catch {}
      }
      try {
        const area = document.createElement('textarea');
        area.value = summary;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        const host = (dialog && dialog.open) ? dialog : document.body;
        host.append(area);
        area.focus({ preventScroll: true });
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        if (dialog && dialog.open) shareBtn.focus({ preventScroll: true });
        showToast(ok ? t.shareCopied : t.shareFailed);
      } catch {
        showToast(t.shareFailed);
      }
    };
  }

  // Capture Tab to wake #chrome immediately for keyboard navigation (R243)
  window.addEventListener('keydown', e => {
    if (backdrop && backdrop.isFraming()) return;
    if (e.key === 'Tab') {
      setImmersive(false);
      clearTimeout(immersiveTimer);
    }
  }, true);

  window.addEventListener('keydown', e => {
    if (backdrop && backdrop.isFraming()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    const inDialog = Boolean(dialog && dialog.open);
    if (e.key === 'Escape') {
      wakeChrome();
      return;
    }
    if (e.key === '?' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
      e.preventDefault();
      if (inDialog) dialog.close();
      else if (dialog) {
        wakeChrome();
        dialog.showModal();
      }
      return;
    }
    if (inDialog || tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || tag === 'a' || tag === 'summary') {
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      registerFirstGesture();
      if (sim.state.atRest) {
        setPerpetualMode(true, true);
      } else {
        sim.restSticks();
        try { localStorage.setItem(drivePrefKey, '0'); } catch {}
        syncToggleLabels();
        stopLoop();
        renderFrame();
        suspendAudio();
        releaseWakeLock();
        showToast(currentMessages().restedToast);
      }
    } else if (e.key === 'n' || e.key === 'N' || e.key === 'ArrowRight') {
      e.preventDefault();
      registerFirstGesture();
      sim.nudge(1);
      ensureLoop();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      registerFirstGesture();
      sim.nudge(-1);
      ensureLoop();
    } else if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      registerFirstGesture();
      setPerpetualMode(!sim.state.perpetual, true);
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      if (soundBtn) soundBtn.click();
    }
  });

  // Strict hardware release on visibilitychange & pagehide (R194)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (sim.state.grabbed) sim.endGrab(0);
      stopLoop();
      suspendAudio();
      releaseWakeLock();
    } else {
      resizeStage();
      renderFrame();
      if (!sim.state.atRest || sim.state.perpetual) {
        ensureLoop();
        ensureAudio();
        syncWakeLock();
      }
    }
  });

  window.addEventListener('pagehide', () => {
    stopLoop();
    closeAudio();
    releaseWakeLock();
  });

  window.addEventListener('resize', () => {
    resizeStage();
    renderFrame();
  });

  // Reload guard while user is actively holding a stick or adjusting backdrop framing
  globalThis.webAppCanReload = () => sim.state.grabbed === 0 && !(backdrop && backdrop.isFraming());

  // Boot
  translate();
  initRenderer();
  resizeStage();
  renderFrame();
  if (!sim.state.atRest) {
    ensureLoop();
    scheduleImmersive(3800);
  }
})();
