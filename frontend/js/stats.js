/*
 * Mnjenje – statistički modul
 * Pouzdanost (Cronbach α, CR, AVE), path model (OLS na kompozitnim skorovima),
 * bootstrap indirektnih efekata i Necessary Condition Analysis (CE-FDH, CR-FDH).
 * Radi i u browseru (window.Stats) i u Node.js (module.exports).
 */
(function (root) {
  "use strict";

  // ---------- pomoćne funkcije ----------
  function mean(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : NaN; }
  function variance(a) {
    const m = mean(a); let s = 0;
    for (let i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
    return a.length > 1 ? s / (a.length - 1) : NaN;
  }
  function sd(a) { return Math.sqrt(variance(a)); }
  function corr(a, b) {
    const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < a.length; i++) { const da = a[i] - ma, db = b[i] - mb; sab += da * db; saa += da * da; sbb += db * db; }
    return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
  }
  function zscore(a) { const m = mean(a), s = sd(a) || 1; return a.map(v => (v - m) / s); }

  // Deterministički generator slučajnih brojeva (mulberry32) – ponovljivi rezultati
  function rng(seed) {
    let t = seed >>> 0;
    return function () {
      t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- distribucije ----------
  function logGamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp);
    let ser = 1.000000000190015; for (let j = 0; j < 6; j++) ser += c[j] / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  function betacf(a, b, x) {
    const MAXIT = 200, EPS = 3e-14, FPMIN = 1e-300;
    let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }
  function ibeta(x, a, b) { // regularizovana nepotpuna beta funkcija
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  // dvostrana p-vrednost Studentove t raspodele
  function tTestP(t, df) { if (!isFinite(t)) return 0; return ibeta(df / (df + t * t), df / 2, 0.5); }

  // ---------- linearna algebra ----------
  function solve(A, b) { // Gaussova eliminacija sa pivotiranjem; vraća null ako je matrica singularna
    const n = A.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  function invert(A) {
    const n = A.length, out = [];
    for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; const col = solve(A, e); if (!col) return null; out.push(col); }
    return A.map((_, i) => out.map(col => col[i]));
  }

  // OLS: y ~ X (X bez kolone konstante). Vraća koeficijente, SE, t, p, R².
  function ols(y, Xcols) {
    const n = y.length, k = Xcols.length + 1;
    const X = []; for (let i = 0; i < n; i++) { const row = [1]; for (const c of Xcols) row.push(c[i]); X.push(row); }
    const XtX = Array.from({ length: k }, () => new Array(k).fill(0)), Xty = new Array(k).fill(0);
    for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) { Xty[a] += X[i][a] * y[i]; for (let b = 0; b < k; b++) XtX[a][b] += X[i][a] * X[i][b]; }
    const inv = invert(XtX); if (!inv) return null;
    const beta = inv.map(r => r.reduce((s, v, j) => s + v * Xty[j], 0));
    let sse = 0; const my = mean(y); let sst = 0;
    for (let i = 0; i < n; i++) { let f = 0; for (let a = 0; a < k; a++) f += X[i][a] * beta[a]; sse += (y[i] - f) ** 2; sst += (y[i] - my) ** 2; }
    const df = n - k, s2 = sse / df;
    const se = inv.map((r, i) => Math.sqrt(Math.max(r[i] * s2, 0)));
    const t = beta.map((b, i) => se[i] ? b / se[i] : NaN);
    const p = t.map(v => tTestP(v, df));
    return { beta, se, t, p, r2: sst ? 1 - sse / sst : NaN, df, n };
  }

  // ---------- pouzdanost i konvergentna validnost ----------
  function cronbachAlpha(items) { // items: niz kolona (svaka kolona = odgovori na jednu stavku)
    const k = items.length; if (k < 2) return NaN;
    const n = items[0].length, totals = new Array(n).fill(0);
    let sumVar = 0; for (const it of items) { sumVar += variance(it); for (let i = 0; i < n; i++) totals[i] += it[i]; }
    const vt = variance(totals); return vt ? (k / (k - 1)) * (1 - sumVar / vt) : NaN;
  }
  function correlationMatrix(cols) { return cols.map(a => cols.map(b => corr(a, b))); }
  // prva glavna komponenta (power iteration) -> standardizovana opterećenja
  function firstComponentLoadings(cols) {
    const R = correlationMatrix(cols), k = R.length; let v = new Array(k).fill(1 / Math.sqrt(k)), lambda = 0;
    for (let it = 0; it < 500; it++) {
      const w = R.map(r => r.reduce((s, x, j) => s + x * v[j], 0));
      const norm = Math.sqrt(w.reduce((s, x) => s + x * x, 0)); if (!norm) break;
      const nv = w.map(x => x / norm); const diff = nv.reduce((s, x, j) => s + Math.abs(x - v[j]), 0);
      v = nv; lambda = norm; if (diff < 1e-12) break;
    }
    const sign = v.reduce((s, x) => s + x, 0) < 0 ? -1 : 1;
    return { loadings: v.map(x => sign * x * Math.sqrt(lambda)), eigenvalue: lambda, varianceExplained: lambda / k };
  }
  function reliability(cols) {
    const { loadings, varianceExplained } = firstComponentLoadings(cols);
    const sl = loadings.reduce((s, x) => s + x, 0), se = loadings.reduce((s, x) => s + (1 - x * x), 0);
    return {
      alpha: cronbachAlpha(cols), cr: (sl * sl) / (sl * sl + se),
      ave: loadings.reduce((s, x) => s + x * x, 0) / loadings.length,
      loadings, varianceExplained, k: cols.length
    };
  }

  // ---------- path model ----------
  // data: {VAR: [..]}, paths: [{from, to, label}]
  function fitPathModel(data, paths) {
    const outcomes = [...new Set(paths.map(p => p.to))], z = {};
    for (const v of Object.keys(data)) z[v] = zscore(data[v]);
    const equations = {}, coefs = [];
    for (const o of outcomes) {
      const preds = paths.filter(p => p.to === o).map(p => p.from);
      const std = ols(z[o], preds.map(p => z[p])), raw = ols(data[o], preds.map(p => data[p]));
      if (!std || !raw) { equations[o] = { error: "Singularna matrica – proverite da li prediktori imaju varijansu." }; continue; }
      equations[o] = { predictors: preds, r2: std.r2, n: std.n };
      preds.forEach((p, i) => {
        const path = paths.find(x => x.from === p && x.to === o);
        coefs.push({ from: p, to: o, label: path.label || "", beta: std.beta[i + 1], b: raw.beta[i + 1], se: raw.se[i + 1], t: raw.t[i + 1], p: raw.p[i + 1] });
      });
    }
    return { equations, coefs };
  }
  // Sve putanje od X do Y (preko medijatora) i zbir proizvoda koeficijenata
  function enumeratePaths(paths, from, to, visited) {
    visited = visited || new Set([from]); const out = [];
    for (const p of paths.filter(e => e.from === from)) {
      if (p.to === to) out.push([p]);
      else if (!visited.has(p.to)) { const nv = new Set(visited); nv.add(p.to); for (const rest of enumeratePaths(paths, p.to, to, nv)) out.push([p].concat(rest)); }
    }
    return out;
  }
  function indirectFromCoefs(coefs, paths, from, to) {
    const map = {}; for (const c of coefs) map[c.from + "→" + c.to] = c.beta;
    let tot = 0; for (const chain of enumeratePaths(paths, from, to)) { if (chain.length < 2) continue; tot += chain.reduce((s, e) => s * (map[e.from + "→" + e.to] || 0), 1); }
    return tot;
  }
  function indirectViaMediator(coefs, paths, from, mediator, to) {
    const map = {}; for (const c of coefs) map[c.from + "→" + c.to] = c.beta;
    let tot = 0;
    for (const chain of enumeratePaths(paths, from, to)) {
      if (chain.length < 2 || !chain.slice(0, -1).some(e => e.to === mediator)) continue;
      tot += chain.reduce((s, e) => s * (map[e.from + "→" + e.to] || 0), 1);
    }
    return tot;
  }
  // Bootstrap (percentilni 95% CI) za indirektne efekte svih egzogenih promenljivih na sve ishode
  function bootstrapIndirect(data, paths, opts) {
    opts = opts || {}; const B = opts.B || 1000, rand = rng(opts.seed || 12345);
    const vars = Object.keys(data), n = data[vars[0]].length;
    const outcomes = [...new Set(paths.map(p => p.to))];
    const sources = [...new Set(paths.map(p => p.from))];
    const pairs = [];
    for (const s of sources) for (const o of outcomes) if (s !== o && enumeratePaths(paths, s, o).some(c => c.length > 1)) pairs.push([s, o]);
    const base = fitPathModel(data, paths);
    const est = pairs.map(([s, o]) => indirectFromCoefs(base.coefs, paths, s, o));
    const draws = pairs.map(() => []);
    for (let b = 0; b < B; b++) {
      const idx = new Array(n); for (let i = 0; i < n; i++) idx[i] = Math.floor(rand() * n);
      const d = {}; for (const v of vars) { const col = data[v], nc = new Array(n); for (let i = 0; i < n; i++) nc[i] = col[idx[i]]; d[v] = nc; }
      const fit = fitPathModel(d, paths); if (fit.coefs.length !== base.coefs.length) continue;
      pairs.forEach(([s, o], i) => draws[i].push(indirectFromCoefs(fit.coefs, paths, s, o)));
    }
    return pairs.map(([s, o], i) => {
      const arr = draws[i].slice().sort((a, b) => a - b), q = p => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(p * arr.length)))];
      const lo = q(0.025), hi = q(0.975);
      return { from: s, to: o, effect: est[i], ciLow: lo, ciHigh: hi, significant: lo > 0 || hi < 0, B: arr.length };
    });
  }

  // ---------- Necessary Condition Analysis ----------
  // CE-FDH: stepenasta plafon-linija kroz gornje leve tačke; d = površina plafon-zone / površina opsega
  function ncaPrepare(x, y) {
    const idx = x.map((_, i) => i).sort((a, b) => x[a] - x[b] || y[b] - y[a]);
    return { xs: idx.map(i => x[i]), ys: idx.map(i => y[i]) };
  }
  function ceFdhCeiling(xs, ys) { // vraća stepenice [{x, c}] – c je plafon za x >= tog x
    const steps = []; let run = -Infinity, i = 0, n = xs.length;
    while (i < n) {
      const xv = xs[i]; let mx = -Infinity;
      while (i < n && xs[i] === xv) { if (ys[i] > mx) mx = ys[i]; i++; }
      if (mx > run) { run = mx; steps.push({ x: xv, c: run }); }
    }
    return steps;
  }
  function ceFdhD(xs, ys, scope) {
    const { xmin, xmax, ymin, ymax } = scope, area = (xmax - xmin) * (ymax - ymin); if (!area) return 0;
    const steps = ceFdhCeiling(xs, ys); let zone = 0;
    for (let s = 0; s < steps.length; s++) {
      const x0 = steps[s].x, x1 = s + 1 < steps.length ? steps[s + 1].x : xmax;
      zone += (x1 - x0) * (ymax - steps[s].c);
    }
    return zone / area;
  }
  function crFdh(xs, ys, scope) {
    const steps = ceFdhCeiling(xs, ys), { xmin, xmax, ymin, ymax } = scope, area = (xmax - xmin) * (ymax - ymin);
    if (steps.length < 2 || !area) return { d: ceFdhD(xs, ys, scope), slope: 0, intercept: steps.length ? steps[0].c : ymax };
    const px = steps.map(s => s.x), py = steps.map(s => s.c), mx = mean(px), my = mean(py);
    let sxy = 0, sxx = 0; for (let i = 0; i < px.length; i++) { sxy += (px[i] - mx) * (py[i] - my); sxx += (px[i] - mx) ** 2; }
    const slope = sxx ? sxy / sxx : 0, intercept = my - slope * mx;
    // numerička integracija površine iznad prave (odsečene na opseg)
    const N = 2000; let zone = 0;
    for (let i = 0; i < N; i++) {
      const xv = xmin + (i + 0.5) * (xmax - xmin) / N, c = Math.min(ymax, Math.max(ymin, intercept + slope * xv));
      zone += (ymax - c) * (xmax - xmin) / N;
    }
    return { d: zone / area, slope, intercept };
  }
  function ncaPermutationP(x, y, dObs, nPerm, seed) {
    const rand = rng(seed || 777), n = x.length, xi = x.map((_, i) => i).sort((a, b) => x[a] - x[b]);
    const xs = xi.map(i => x[i]), yv = y.slice();
    const scope = { xmin: xs[0], xmax: xs[n - 1], ymin: Math.min(...y), ymax: Math.max(...y) };
    let count = 0;
    for (let p = 0; p < nPerm; p++) {
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = yv[i]; yv[i] = yv[j]; yv[j] = t; }
      // za jednake x-vrednosti CE-FDH uzima maksimum, pa redosled unutar grupe nije bitan
      if (ceFdhD(xs, yv, scope) >= dObs - 1e-12) count++;
    }
    return (count + 1) / (nPerm + 1);
  }
  function bottleneck(xs, ys, scope, levels) {
    const steps = ceFdhCeiling(xs, ys);
    return levels.map(L => {
      const yTarget = scope.ymin + L / 100 * (scope.ymax - scope.ymin);
      const st = steps.find(s => s.c >= yTarget - 1e-12);
      if (!st) return { level: L, required: null, label: "NA" };
      const req = (st.x - scope.xmin) / ((scope.xmax - scope.xmin) || 1) * 100;
      return { level: L, required: req, label: req <= 0.0001 ? "NN" : req.toFixed(1) };
    });
  }
  function nca(x, y, opts) {
    opts = opts || {}; const { xs, ys } = ncaPrepare(x, y);
    const scope = { xmin: xs[0], xmax: xs[xs.length - 1], ymin: Math.min(...y), ymax: Math.max(...y) };
    const d = ceFdhD(xs, ys, scope), cr = crFdh(xs, ys, scope);
    const p = opts.permutations === 0 ? null : ncaPermutationP(x, y, d, opts.permutations || 1000, opts.seed);
    return {
      d, dCR: cr.d, p, crLine: { slope: cr.slope, intercept: cr.intercept }, scope,
      ceiling: ceFdhCeiling(xs, ys), bottleneck: bottleneck(xs, ys, scope, opts.levels || [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]),
      sizeLabel: d < 0.1 ? "mali" : d < 0.3 ? "srednji" : d < 0.5 ? "veliki" : "vrlo veliki",
      necessary: d >= 0.1 && p !== null && p < 0.05
    };
  }


  // ---------- poređenje grupa ----------
  function normCdf(z) { // standardna normalna raspodela (erf, Abramowitz-Stegun 7.1.26)
    const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
    const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
  }
  function welch(a, b) { // Velčov t-test za razliku aritmetičkih sredina
    const va = variance(a) / a.length, vb = variance(b) / b.length, se = Math.sqrt(va + vb), diff = mean(a) - mean(b);
    const t = se > 0 ? diff / se : 0, df = (va + vb) ** 2 / ((va * va) / (a.length - 1) + (vb * vb) / (b.length - 1));
    return { diff, t, df, p: se > 0 ? tTestP(t, df) : 1 };
  }
  function coefDiff(b1, se1, b2, se2) { // z-test razlike koeficijenata iz dve nezavisne grupe
    const se = Math.sqrt(se1 * se1 + se2 * se2), z = se > 0 ? (b1 - b2) / se : 0;
    return { z, p: 2 * (1 - normCdf(Math.abs(z))) };
  }

  // ---------- deskriptiva ----------
  function describe(a) {
    const s = a.slice().sort((x, y) => x - y), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    return { n: a.length, mean: mean(a), sd: sd(a), min: s[0], max: s[s.length - 1], median: q(0.5) };
  }

  const Stats = { mean, variance, sd, corr, zscore, rng, tTestP, ibeta, solve, invert, ols, cronbachAlpha, firstComponentLoadings, reliability, fitPathModel, enumeratePaths, indirectFromCoefs, indirectViaMediator, bootstrapIndirect, ceFdhCeiling, ceFdhD, crFdh, nca, ncaPermutationP, describe, correlationMatrix, normCdf, welch, coefDiff };
  if (typeof module !== "undefined" && module.exports) module.exports = Stats; else root.Stats = Stats;
})(typeof window !== "undefined" ? window : globalThis);
