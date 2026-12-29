import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { createSwingingSticksPhysics } = createRequire(import.meta.url)('../app.js');

function assertFiniteState(sim, label) {
  const s = sim.state;
  for (const key of ['th1', 'th2', 'w1', 'w2', 'alpha1', 'alpha2', 'coilPulse']) {
    assert.ok(Number.isFinite(s[key]), `${label}: state.${key} must be finite, got ${s[key]}`);
  }
  const kin = sim.computeKinematics();
  for (const [k, v] of Object.entries(kin)) {
    assert.ok(Number.isFinite(v), `${label}: kinematics.${k} must be finite, got ${v}`);
  }
  // Verify physical clearance above matte black base top plane (Y = 0.0)
  assert.ok(kin.t1TailY >= 0.05, `${label}: Stick 1 tail must clear base top Y=0, got ${kin.t1TailY}`);
  assert.ok(kin.t2LongY >= 0.08, `${label}: Stick 2 long tip must clear base top Y=0, got ${kin.t2LongY}`);
  assert.ok(kin.t2ShortY >= 0.08, `${label}: Stick 2 short tip must clear base top Y=0, got ${kin.t2ShortY}`);
}

// (a) Undamped, no electromagnetic drive: 20s RK4 energy conservation < 0.2%
{
  const sim = createSwingingSticksPhysics();
  sim.setState({ th1: -1.008, th2: 0.795, w1: 1.82, w2: -6.15, perpetual: false, undamped: true });
  const e0 = sim.computeEnergy();
  assert.ok(e0 > 1.0, 'Initial test energy must be non-trivial');
  sim.stepExact(20.0, 1 / 240);
  const e20 = sim.computeEnergy();
  const relErrPct = (Math.abs(e20 - e0) / e0) * 100;
  assertFiniteState(sim, 'undamped-20s');
  assert.ok(relErrPct < 0.2, `Expected 20s undamped RK4 energy drift < 0.2%, got ${relErrPct.toExponential(4)}%`);
  console.log(`PASS (a) Undamped 20s RK4 energy conservation: drift = ${relErrPct.toExponential(3)}% (< 0.2%)`);
}

// (b) Pure inertia mode: monotonic energy decay & convergence toward rest
{
  const sim = createSwingingSticksPhysics();
  sim.setState({ th1: -1.008, th2: 0.795, w1: 1.82, w2: -6.15, perpetual: false, undamped: false });
  let prevE = sim.computeEnergy();
  for (let sec = 1; sec <= 240; sec++) {
    for (let f = 0; f < 60; f++) sim.step(1 / 60);
    const curE = sim.computeEnergy();
    assert.ok(curE <= prevE + 1e-7, `Pure inertia energy increased at ${sec}s: ${prevE} -> ${curE}`);
    prevE = curE;
    if (sim.state.atRest) break;
  }
  assertFiniteState(sim, 'pure-inertia');
  assert.ok(prevE < 0.005, `Expected pure inertia to decay near zero energy, got ${prevE}`);
  // Verify low-energy state snaps cleanly to exact rest
  sim.setState({ th1: 0.003, th2: -0.003, w1: 0.002, w2: -0.002, perpetual: false, atRest: false });
  for (let i = 0; i < 180; i++) sim.step(1 / 60);
  assert.equal(sim.state.atRest, true, 'Expected low-amplitude pure inertia state to settle atRest === true');
  assert.equal(sim.computeEnergy(), 0, 'Expected exact 0 energy once settled atRest');
  console.log(`PASS (b) Pure inertia monotonic decay & auto-rest verified (E_240s = ${prevE.toFixed(6)})`);
}

// (c) Perpetual electromagnetic drive mode: 120s stable cruising energy band (active flips, zero runaway)
{
  const sim = createSwingingSticksPhysics();
  sim.setState({ th1: -1.008, th2: 0.795, w1: 1.82, w2: -6.15, perpetual: true, undamped: false });
  let minCruiseE = Infinity;
  let maxCruiseE = -Infinity;
  let maxSpin2 = 0;
  for (let sec = 1; sec <= 120; sec++) {
    for (let f = 0; f < 60; f++) {
      sim.step(1 / 60);
      const e = sim.computeEnergy();
      if (sec >= 8) {
        minCruiseE = Math.min(minCruiseE, e);
        maxCruiseE = Math.max(maxCruiseE, e);
      }
      maxSpin2 = Math.max(maxSpin2, Math.abs(sim.state.th2));
    }
    assertFiniteState(sim, `perpetual-${sec}s`);
  }
  assert.ok(minCruiseE >= 1.15, `Perpetual cruise energy dropped too low: ${minCruiseE}`);
  assert.ok(maxCruiseE <= 2.65, `Perpetual cruise energy exceeded safe ceiling: ${maxCruiseE}`);
  assert.ok(maxSpin2 > Math.PI * 4, `Expected Stick 2 to perform full 360-degree chaotic loops, max |th2| = ${maxSpin2}`);

  // Also verify high-energy fling bleeds back down safely into the cruising corridor
  sim.setState({ th1: 2.2, th2: -1.4, w1: 8.5, w2: -18.0, perpetual: true });
  for (let i = 0; i < 40 * 60; i++) sim.step(1 / 60);
  const recoveredE = sim.computeEnergy();
  assert.ok(recoveredE >= 1.15 && recoveredE <= 2.65, `Expected post-fling energy to return to cruise band, got ${recoveredE}`);
  console.log(`PASS (c) Perpetual 120s cruise band stable: E in [${minCruiseE.toFixed(3)}, ${maxCruiseE.toFixed(3)}], post-fling E = ${recoveredE.toFixed(3)}`);
}

// (d) 50 rounds of random stick grabs, flings & background time-jump anomalies: zero NaN / Infinity
{
  const sim = createSwingingSticksPhysics();
  let seed = 20261229;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let round = 0; round < 50; round++) {
    const which = rand() < 0.5 ? 1 : 2;
    const startAng = (rand() * 2 - 1) * Math.PI;
    sim.beginGrab(which, startAng);
    for (let m = 0; m < 12; m++) {
      const target = startAng + (rand() * 2 - 1) * 1.8;
      sim.moveGrab(target, 0.008 + rand() * 0.03);
      sim.step(1 / 60);
      assertFiniteState(sim, `grab-round-${round}-step-${m}`);
    }
    sim.endGrab((rand() * 2 - 1) * 25);
    // Simulate normal frames + sudden background tab time jumps / malformed dt
    sim.step(1 / 60);
    sim.step(4.5 + rand() * 10);
    sim.step(0);
    sim.step(-0.5);
    sim.step(Number.NaN);
    sim.step(Number.POSITIVE_INFINITY);
    for (let k = 0; k < 20; k++) sim.step(1 / 60);
    assertFiniteState(sim, `post-grab-round-${round}`);
  }
  console.log('PASS (d) 50 rounds of random grabs, extreme flings & background time jumps: 0 NaN/Infinity, 100% base clearance');
}
