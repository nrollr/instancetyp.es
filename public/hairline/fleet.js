/**
 * Fleet: EC2 as a relay. The hub plate in the middle is EC2; four branches of
 * thin tiles run out from it along the floor, one per instance category
 * (General Purpose, Compute, Memory, Accelerated), joined by dashed links. At
 * the end of each branch up to three leaves fan out, in fixed slots: today's
 * flagship families of that category. The pointer picks the nearest leaf; the path from the hub to
 * it lights hop by hop: each link turns solid as a line grows along it, and
 * each tile on the path rises, a short delay per hop. The leaf takes the
 * bright edge, which at rest sits on the hub's rim. The slider is the delay
 * per hop, in ms.
 *
 * The pattern: discrete items (Relay). Tweens, a stagger by hop count, and a
 * sticky hit test on the leaves' rest positions, so a risen tile cannot flip
 * the choice.
 */
// Scoped, so its names stay off the host page's globals (a page script shares them).
const mount = (() => {
const {
  Cam, fit, facing, hull, lerp, open, poly, proj, ringAt, rrect, run, seg,
  tdone, tset, tval, tween, disposer, mk, pointer, put, register, solid,
} = HL;

// Branches, one per category: [short name, three leaf slots of [family, debut year] or null for an empty slot]. A host page may pass its own.
const DATA = globalThis.HAIRLINE_FLEET || [
  ["General", [null, ["t8i", 2026], ["mac-m3ultra", 2026]]],
  ["Compute", [["c9g", 2026], ["c8i", 2025], null]],
  ["Memory", [["r9g", 2026], null, ["u7i-6tb", 2024]]],
  ["Accelerated", [["p6-b300", 2025], ["g7", 2026], ["trn2", 2024]]],
];

const T = 3, HT = 7, RISE = 10, TS = 9, HS = 18, A = 46, B = 84, FORK = 29;
const AXES = [[-1, 0], [0, -1], [1, 0], [0, 1]];

/** A plate whose lid is drawn whole: the silhouette carries the lid's front edge, the crease is a lip all round. */
const slab = (P, front, ring, inner, z0, z1) => ({
  sil: poly(hull(ringAt(P, ring, z1).concat(ringAt(P, ring, z0)))) + open(ringAt(P, run(ring, front), z1)),
  crease: inner ? poly(ringAt(P, inner, z1)) : "",
});
/** A square tile's footprint round c, half-size s, and its lip d inside. */
const tile = (c, s, r, d) => [rrect(c[0] - s, c[1] - s, c[0] + s, c[1] + s, r, 8), rrect(c[0] - s + d, c[1] - s + d, c[0] + s - d, c[1] + s - d, Math.max(0.3, r - d), 8)];

/** The tiles: world centre, parent index (-1 is the hub), depth, and a leaf's read-out. */
function tree() {
  const nodes = [];
  DATA.slice(0, 4).forEach(([cat, fams], k) => {
    const d = AXES[k], at = (s, o) => [d[0] * s - d[1] * o, d[1] * s + d[0] * o];
    const i = nodes.length;
    nodes.push({ c: at(A, 0), par: -1, dep: 1 });
    fams.slice(0, 3).forEach((leaf, j) => {
      if (!leaf) return; // empty slot: the other leaves keep their place
      const [f, y] = leaf;
      nodes.push({ c: at(B, (j - 1) * FORK), par: i, dep: 2, tag: `${f} · ${y}` });
    });
  });
  return nodes;
}

function mountFleet({ stage, svg, read }, value) {
  const bag = disposer();
  let step = value;
  const nodes = tree(), leaves = nodes.filter((n) => n.tag);

  const C = Cam(45, 0.5, 1.75);
  const pts = [[-HS, -HS, 0], [HS, HS, 0], [-HS, HS, 0], [HS, -HS, 0]];
  for (const n of nodes) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pts.push([n.c[0] + sx * TS, n.c[1] + sy * TS, T + RISE]);
  fit(C, pts, 200, 166);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg);

  // Links, painted before the plates they join: a dashed run, and over it the solid line that grows.
  for (const n of nodes) {
    const from = n.par < 0 ? [0, 0] : nodes[n.par].c;
    const dx = n.c[0] - from[0], dy = n.c[1] - from[1], len = Math.hypot(dx, dy), o0 = n.par < 0 ? HS : 0;
    n.a = P(from[0] + (dx / len) * o0, from[1] + (dy / len) * o0, 0); n.b = P(n.c[0], n.c[1], 0);
    let dd = "";
    const L = Math.hypot(n.b[0] - n.a[0], n.b[1] - n.a[1]), k = Math.max(2, Math.round(L / 9));
    for (let j = 0; j < k; j++) dd += seg([lerp(n.a[0], n.b[0], (j + 0.1) / k), lerp(n.a[1], n.b[1], (j + 0.1) / k)], [lerp(n.a[0], n.b[0], (j + 0.6) / k), lerp(n.a[1], n.b[1], (j + 0.6) / k)]);
    mk("path", { d: dd, class: "nf" }, g);
  }
  for (const n of nodes) {
    n.link = mk("path", { class: "nf sil" }, g);
    n.l = tween(0); n.z = tween(0); n.h = tween(0); n.ld = NaN; n.zd = NaN; n.hd = false;
  }

  // The hub, EC2: a thick plate with a recessed square set in its top.
  const [hr, hi] = tile([0, 0], HS, 7, 1.3);
  put(solid(g), slab(P, front, hr, hi, 0, HT));
  const rim = mk("path", { d: poly(ringAt(P, tile([0, 0], HS - 2.8, 4.5, 0)[0], HT)), class: "nf hi" }, g);
  const rimW = tween(1); let rimD = true;
  mk("path", { d: poly(ringAt(P, tile([0, 0], HS - 3.8, 3.6, 0)[0], HT)), class: "nf lo" }, g);

  // The tiles, back to front by x + y.
  for (const n of nodes.slice().sort((p, q) => p.c[0] + p.c[1] - q.c[0] - q.c[1])) {
    [n.ring, n.inner] = tile(n.c, TS, 3.6, 1);
    n.el = solid(g);
  }

  const Bk = register(stage, (_dt, now) => {
    let moving = false;
    for (const n of nodes) {
      const l = tval(n.l, now), z = tval(n.z, now);
      if (l !== n.ld) {
        n.ld = l;
        n.link.setAttribute("d", l > 0.002 ? seg(n.a, [lerp(n.a[0], n.b[0], l), lerp(n.a[1], n.b[1], l)]) : "");
      }
      if (z !== n.zd) {
        n.zd = z;
        put(n.el, slab(P, front, n.ring, n.inner, z * RISE, z * RISE + T));
      }
      if (n.tag) { const h = tval(n.h, now) > 0.5; if (h !== n.hd) { n.hd = h; n.el.sil.classList.toggle("hi", h); } }
      if (!tdone(n.l, now) || !tdone(n.z, now) || !tdone(n.h, now)) moving = true;
    }
    const rw = tval(rimW, now) > 0.5;
    if (rw !== rimD) { rimD = rw; rim.classList.toggle("hi", rw); }
    if (!tdone(rimW, now)) moving = true;
    return moving;
  });
  bag.add(Bk.unregister);

  // Hit test on the leaves' rest positions, in screen space. Sticky: the leaf in hand is kept until another is clearly nearer.
  const spot = leaves.map((n) => P(n.c[0], n.c[1], T));
  const CAP = 60, STICK = 10;
  const dist = (i, [x, y]) => Math.hypot(spot[i][0] - x, spot[i][1] - y);
  let act = -1;
  function hit(p) {
    let best = -1, bd = CAP;
    spot.forEach((_, i) => { const d = dist(i, p); if (d < bd) { bd = d; best = i; } });
    if (act >= 0 && best !== act && dist(act, p) < CAP && dist(act, p) - bd < STICK) return act;
    return best;
  }

  // What rises is quick; what falls back is longer and softer.
  const UP = 700, DOWN = 1500;
  const go = (tw, to, now, delay, dur) => { if (tw.to === to) return; tset(tw, to, now, delay); tw.dur = dur; };
  const lit = new Set(), parentOf = (n) => (n.par < 0 ? null : nodes[n.par]);
  /** Lights the path to leaf a (-1: none). What leaves the path goes first, leaf to hub; what joins it follows, hub to leaf. */
  function setActive(a) {
    if (a === act) return;
    const now = performance.now(), want = new Set(), out = step * 1.5;
    for (let n = a < 0 ? null : leaves[a]; n; n = parentOf(n)) want.add(n);
    const off = [...lit].filter((n) => !want.has(n)), top = off.reduce((m, n) => Math.max(m, n.dep), 0);
    const wait = off.length ? (off.length - 1) * out * 0.65 + step * 0.5 : 0;
    for (const n of nodes) {
      const on = want.has(n), was = lit.has(n);
      if (on === was) continue;
      if (on) { go(n.l, 1, now, wait + (n.dep - 1) * step, UP); go(n.z, 1, now, wait + n.dep * step, UP); }
      else { go(n.z, 0, now, (top - n.dep) * out, DOWN); go(n.l, 0, now, (top - n.dep) * out + out * 0.5, DOWN); }
      if (n.tag) {
        if (on) go(n.h, 1, now, wait + n.dep * step, 40);
        else go(n.h, 0, now, a < 0 ? 0 : Math.max(0, wait + 2 * step - 60), 40);
      }
    }
    lit.clear(); want.forEach((n) => lit.add(n));
    go(rimW, a < 0 ? 1 : 0, now, a < 0 ? (off.length - 1) * out * 0.5 + 120 : 0, 40);
    act = a;
    read.textContent = a < 0 ? "rest" : leaves[a].tag;
    Bk.wake();
  }

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(-1) }));
  bag.add(() => svg.replaceChildren());

  return { set: (v) => { step = v; }, destroy: bag.dispose };
}
return mountFleet;
})();

hairline({
  name: "fleet",
  means: "EC2 as a relay: the hub is EC2, four branches are its categories, and each leaf is a flagship instance family.",
  rules: [1, 2, 4, 8],
  range: [60, 110, 180],
  tour: [[60, 147], [304, 129], [268, 251], null],
  mount,
});
