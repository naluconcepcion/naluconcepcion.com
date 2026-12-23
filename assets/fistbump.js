/* fist bump ! — each press sends out an ascii turtle, snail or spaceman (taking turns, shuffled),
   and the characters themselves do the moving: everything is redrawn as text ~15 times a second.
   only one at a time; presses while one is out are ignored.

     turtle    walks in from the right edge through an ascii puddle (which sits in the margin and
               never covers a playlist), up to a cover in the far-right column; bonks it, nibbles
               bites out of its edge, has a little moment, then walks back out; the bites heal
     snail     crawls along the top edge of the playlists, leaving a trail of slime that dries up
     spaceman  floats down onto an ascii moon holding an american flag (ascii, waving); drives the
               pole into the ground, which cracks; lets go, raises both arms, jumps (moon gravity),
               lands, and the whole scene bursts into red, white and blue stars
     garden    (phones, instead of the three above) ascii sparkles arc out of the button, fall to the
               bottom of the screen and grow into ascii flowers, pink and blue, with green stems

   three layers: the ground (puddle, slime), the drawing itself (black & grey ascii), and the
   bits in the air (bubbles, dust, crumbs, a heart).

   the drawings live in /assets/bumps/<name>.html (edit the characters there);
   colours are in style.css: --bump-* for the drawings, --fx-* for everything else. */
(() => {
  const KINDS = ["turtle", "snail", "spaceman"];
  const FACING = { turtle: -1 };       // drawings that face left; everything else faces right
  const AREA = 135 * 135;              // every drawing gets about this much screen area (px²)…
  const AREA_SCALE = { snail: 0.55 };  // …give or take
  const MAX_W = 200, MAX_H = 170;
  const TURTLE_W = 95;                 // px: the turtle is drawn with the snail's characters, this wide
  const CHAR_W = 0.6;                  // courier's advance per em
  const ASPECT = 1 / CHAR_W;           // a row is this many columns tall
  const FPS = 15;
  const MIRROR = { "(": ")", ")": "(", "/": "\\", "\\": "/", "<": ">", ">": "<", "[": "]", "]": "[", "{": "}", "}": "{", "d": "b", "b": "d", "p": "q", "q": "p" };
  const ESC = { "<": "&lt;", ">": "&gt;", "&": "&amp;" };

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const easeOut = (p) => 1 - (1 - p) ** 3;
  const easeInOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);

  /* ---------- whose turn: shuffled, so each comes round equally often ---------- */

  let queue = [], lastKind = null;
  function nextKind() {
    if (!queue.length) {
      queue = KINDS.slice().sort(() => Math.random() - 0.5);
      if (queue[0] === lastKind) queue.push(queue.shift());
    }
    return (lastKind = queue.shift());
  }

  /* ---------- drawings ---------- */

  const mirrorRows = (rows) => rows.map((r) => r.slice().reverse().map((x) => ({ ...x, c: MIRROR[x.c] || x.c })));

  // .bump-art <pre> -> sprite: rows of cells {c, k}, normalised to face right
  function toSprite(pre, name) {
    let rows = [[]];
    const walk = (node, cls) => {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) {
          for (const c of n.data) c === "\n" ? rows.push([]) : rows.at(-1).push({ c, k: c === " " ? null : cls || "ink" });
        } else if (n.nodeType === 1) walk(n, n.className || cls);
      }
    };
    walk(pre, null);
    rows = rows.filter((r) => r.some((x) => x.c !== " "));
    const w = Math.max(...rows.map((r) => r.length));
    rows = rows.map((r) => r.concat(Array.from({ length: w - r.length }, () => ({ c: " ", k: null }))));
    if (FACING[name] === -1) rows = mirrorRows(rows);
    return { rows, w, h: rows.length };
  }

  // every character becomes a k×k block: a bigger drawing, same size characters
  const upsample = (spr, k) => (k === 1 ? spr : {
    rows: spr.rows.flatMap((r) => Array.from({ length: k }, () => r.flatMap((c) => Array(k).fill(c)))),
    w: spr.w * k, h: spr.h * k,
  });

  const cache = {};
  const load = (name) => cache[name] ||= fetch(`/assets/bumps/${name}.html`)
    .then((r) => r.text())
    .then((t) => toSprite(new DOMParser().parseFromString(t, "text/html").querySelector(".bump-art"), name));
  const preload = () => KINDS.forEach(load);
  if ("requestIdleCallback" in window) requestIdleCallback(preload); else setTimeout(preload, 1500);

  /* ---------- a grid of characters, drawn as text ---------- */
  // fx grids wrap every character in its own <i> so glyphs of any width stay on the grid,
  // and can be scaled / rotated (--s, --r) without nudging their neighbours

  function Grid(W, H, flip, fx, ox = 0, oy = 0) {   // ox, oy: where the grid starts, for shows that draw in page coordinates
    const c = new Array(W * H), k = new Array(W * H), st = new Array(W * H);
    return {
      W, H,
      clear() { c.fill(" "); k.fill(null); st.fill(null); },
      put(x, y, ch, cls, style) {
        x = Math.round(x - ox); y = Math.round(y - oy);
        if (ch === " " || x < 0 || y < 0 || x >= W || y >= H) return;
        if (flip) { x = W - 1 - x; ch = MIRROR[ch] || ch; }
        const i = y * W + x;
        c[i] = ch; k[i] = cls; st[i] = style;
      },
      html() {
        const out = [];
        for (let y = 0; y < H; y++) {
          let end = W - 1;
          while (end >= 0 && c[y * W + end] === " ") end--;
          let line = "";
          if (fx) {
            for (let x = 0; x <= end; x++) {
              const i = y * W + x;
              line += c[i] === " " ? " " : `<i class="${k[i]}"${st[i] ? ` style="${st[i]}"` : ""}>${ESC[c[i]] || c[i]}</i>`;
            }
          } else {
            let cur = null, buf = "";
            for (let x = 0; x <= end; x++) {
              const i = y * W + x, ch = c[i], cls = ch === " " ? cur : k[i];
              if (cls !== cur && buf) { line += cur ? `<span class="${cur}">${buf}</span>` : buf; buf = ""; }
              cur = cls; buf += ESC[ch] || ch;
            }
            if (buf) line += cur ? `<span class="${cur}">${buf}</span>` : buf;
          }
          out.push(line);
        }
        return out.join("\n");
      },
    };
  }

  /* ---------- bits in the air: short-lived glyphs that move and change as they age ---------- */
  // p.seq is a list of {c, k, s} stages the particle passes through over its life; p.px is its size in px

  function Particles(fs) {
    let ps = [];
    return {
      add(p) { ps.push({ vx: 0, vy: 0, g: 0, sway: 0, swayF: 6, ph: 0, px: fs, ...p }); },
      draw(g, t) {
        if (ps.length > 600) ps = ps.filter((p) => t - p.born < p.life);
        for (const p of ps) {
          const a = t - p.born;
          if (a < 0 || a >= p.life) continue;
          const st = p.seq[Math.min(p.seq.length - 1, Math.floor((a / p.life) * p.seq.length))];
          const x = p.x + p.vx * a + (p.sway ? Math.sin(a * p.swayF + p.ph) * p.sway : 0);
          const y = p.y + p.vy * a + 0.5 * p.g * a * a;
          const s = ((st.s || 1) * p.px) / fs;
          g.put(x, y, st.c, st.k || p.k, s !== 1 ? `--s:${s.toFixed(2)}` : null);
        }
      },
    };
  }

  const drawSprite = (g, rows, x, y, move) => rows.forEach((row, r) => row.forEach((cell, c) => {
    if (cell.c === " ") return;
    const [dx, dy] = move ? move(r, c) : [0, 0];
    g.put(x + c + dx, y + r + dy, cell.c, cell.k);
  }));

  /* the turtle's shell, as hexagons in greens. the shell is the dome over its back in the drawing (in the
     drawing as it's stored, facing left: rows 0-5 from column 8 back, plus the rim along row 6). it's
     filled in solid, then split into hexagons, like scutes: each a shade of green, with dark # seams */
  const SHELL_GLYPHS = ["@", "8", "%", "&", "S", "0", "@"];
  function hexShell(spr, base, K, cw, rh) {
    const inShell = (r, c) => (r <= 4 && c >= 8 && c <= 23) || (r === 5 && c >= 8 && c <= 20) || (r === 6 && c >= 9 && c <= 20);
    // each row of the shell is filled solid between its first and last character
    const span = base.rows.map((row, r) => {
      let a = -1, b = -1;
      row.forEach((cell, cr) => { const c = base.w - 1 - cr; if (cell.c !== " " && inShell(r, c)) { if (a < 0) a = cr; b = cr; } });
      return [a, b];
    });
    const HEX = Math.max(11, spr.w * cw * 0.2), dy = HEX * 0.866, SEAM = 1.6 * Math.max(cw, rh * 0.75);
    const hash = (i, j) => ((Math.imul(i + 31, 2654435761) ^ Math.imul(j + 17, 40503)) >>> 0) / 4294967296;
    const rows = spr.rows.map((row, R) => row.map((cell, C) => {
      const r = Math.floor(R / K), cr = Math.floor(C / K), [a, b] = span[r] || [-1, -1];
      if (a < 0 || cr < a || cr > b) return cell;
      // the nearest two hexagon centres: close to both = on a seam
      const x = (C + 0.5) * cw, y = (R + 0.5) * rh;
      let d1 = Infinity, d2 = Infinity, id = null;
      const j0 = Math.round(y / dy);
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const off = j & 1 ? HEX / 2 : 0, i0 = Math.round((x - off) / HEX);
        for (let i = i0 - 1; i <= i0 + 1; i++) {
          const d = Math.hypot(x - (i * HEX + off), y - j * dy);
          if (d < d1) { d2 = d1; d1 = d; id = [i, j]; } else if (d < d2) d2 = d;
        }
      }
      if (d2 - d1 < SEAM) return { c: "#", k: "shell-seam" };
      const h = hash(id[0], id[1]);
      const c = SHELL_GLYPHS[Math.floor(hash(R, C) * SHELL_GLYPHS.length)];
      return { c, k: `shell-${1 + Math.floor(h * 4)}` };
    }));
    return { ...spr, rows };
  }

  /* ---------- the turtle: in from the side, through a puddle, to a cover -> bonk, nibble -> back out ---------- */

  function turtle(base, { fs }) {
    const cw = fs * CHAR_W, rh = fs;
    const K = Math.max(1, Math.round(TURTLE_W / (base.w * cw)));
    const spr = hexShell(upsample(base, K), base, K, cw, rh);
    const right = spr.rows, left = mirrorRows(spr.rows);
    // the mouth: the average row of the frontmost characters
    let sum = 0, n = 0;
    right.forEach((row, r) => row.forEach((cell, c) => { if (cell.c !== " " && c >= spr.w * 0.85) { sum += r; n++; } }));
    const mouth = n ? sum / n : spr.h / 2;
    const legs = 5 * K;                                // the drawing's rows 5+ are its legs
    const tw = spr.w * cw, th = spr.h * rh;           // its size in px

    // one cover in the far-right column, fully on screen if possible
    const rectOf = (el) => el.getBoundingClientRect();
    const covers = [...document.querySelectorAll(".covers .cover")];
    const edge = Math.max(...covers.map((c) => rectOf(c).right));
    const column = covers.filter((c) => rectOf(c).right > edge - 2);
    const cover = pick(column.filter((c) => rectOf(c).top >= 0 && rectOf(c).bottom <= innerHeight))
      || column.find((c) => rectOf(c).bottom > 20 && rectOf(c).top < innerHeight - 20) || null;
    const box = cover ? rectOf(cover) : { right: innerWidth - tw - 20, top: innerHeight * 0.4, width: 100, height: 100 };
    const biteY = box.height * rand(0.38, 0.58);      // where on the cover's edge it eats, in cover px
    const R = Math.max(5, box.width * 0.065);          // bite radius, px

    // where it stops: facing left, its legs in the puddle and clear of the cover. only its head goes
    // over the edge: it stretches its neck out and bobs up and down to take bites at different heights
    let legC = spr.w, headC = spr.w;
    left.forEach((row, r) => row.forEach((cell, c) => {
      if (cell.c === " ") return;
      if (r >= legs) legC = Math.min(legC, c); else headC = Math.min(headC, c);
    }));
    const restLeft = box.right + 10 + (K - legC) * cw;          // the drawing's left edge (px) once it stops
    const restNose = restLeft + headC * cw;
    const endX = restLeft + tw / 2;                             // its middle, for walking
    const endY = box.top + biteY - mouth * rh + th;             // its feet
    const startX = innerWidth + tw / 2 + 6;                     // just off the right edge
    const T_IN = clamp((startX - endX) / 60, 2, 4.5), T_BUMP = 0.55, T_NIBBLE = 2.8, T_MOMENT = 0.8, T_OUT = T_IN * 0.8;
    const t1 = T_IN, t2 = t1 + T_BUMP, t3 = t2 + T_NIBBLE, t4 = t3 + T_MOMENT, dur = t4 + T_OUT;
    const CHOMP = 0.35, BITES = Math.floor(T_NIBBLE / CHOMP);
    const HEAD_W = Math.round(spr.w * 0.15), FRONT_W = Math.max(HEAD_W + 2, Math.round(spr.w * 0.38));
    const touch = restNose - box.right + 1;                     // how far the neck has to reach to touch the cover
    // the bites: up and down the edge, each a little deeper
    const OFFS = [0, -1, 1, -0.5, 0.6, -1.2, 0.3, 1.1];
    const plan = Array.from({ length: BITES }, (_, k) => ({
      x: box.width + R * 0.3 - k * R * 0.22, y: biteY + OFFS[k % OFFS.length] * R * 1.1, r: R * rand(0.85, 1.1),
    }));
    const reachFor = (b) => ({ ext: restNose - (box.left + b.x - b.r * 0.5), dy: b.y - biteY });   // nose into the hollow

    /* the puddle: its own grid of bigger characters, three rows, starting just right of the cover
       (never over it) and running off the edge of the screen. ripples drift across it, and every
       footstep sends out a ring. */
    const PF = clamp(Math.round(th * 0.2), 9, 13), pw = PF * CHAR_W;
    const px0 = box.right + 6, pcols = Math.ceil((innerWidth - px0) / pw) + 3;
    const py0 = endY - 1.5 * PF;                       // row 1 (the water) is centred on its feet
    const puddle = Grid(pcols, 3, false, true);
    const rings = [];                                  // {c, born}: ripples spreading from a footstep

    // its stage: just the strip of screen it uses (everything below is in page coordinates)
    const ox = clamp(box.right - 3 * R - 40, 0, innerWidth), oy = clamp(endY - th - 60, 0, innerHeight);
    const W = Math.ceil((innerWidth - ox) / cw) + 1, H = Math.ceil((innerHeight - oy) / rh) + 1;

    const fx = new Particles(fs);
    const bites = [];
    let bumped = false, lastBite = -1, lastStep = -1, hearted = false, nextBubble = 0.6, puddleEl = null;
    const paintBites = (list) => {
      if (!cover) return;
      const m = list.map((b) => `radial-gradient(circle ${b.r}px at ${b.x}px ${b.y}px, transparent 97%, #000 100%)`).join(", ");
      cover.style.webkitMaskImage = cover.style.maskImage = m || "";
      cover.style.webkitMaskComposite = list.length ? "source-in" : "";
      cover.style.maskComposite = list.length ? "intersect" : "";
    };

    // the puddle seen a little from above: a rounded end by the cover, an uneven rim, water that ripples
    const ph = (c, salt) => ((Math.imul(c + 7, 2654435761) ^ Math.imul(salt, 40503)) >>> 0) / 4294967296;
    const drawPuddle = (t) => {
      puddle.clear();
      const last = pcols - 1, drift = Math.floor(t * 4);
      for (let c = 0; c <= last; c++) {
        // the rim, near side and far side
        if (c >= 2) puddle.put(c, 0, c === 2 ? "." : ph(c, 1) < 0.25 ? "~" : ph(c, 1) < 0.35 ? "." : "-", "fx-puddle-edge");
        if (c >= 1) puddle.put(c, 2, c === 1 ? "'" : ph(c, 2) < 0.3 ? "_" : ph(c, 2) < 0.4 ? "." : "-", "fx-puddle-edge");
        if (c === 0) { puddle.put(0, 1, "(", "fx-puddle-edge"); continue; }
        // the water: ripples drifting away from the cover
        const w = (c - drift + 600) % 5;
        if (c > 1) puddle.put(c, 1, w === 0 || w === 1 ? "~" : w === 3 ? "-" : " ", "fx-puddle");
      }
      for (const ring of rings) {                      // ( ) spreading out from a step, fading to ~
        const a = t - ring.born;
        if (a > 0.8) continue;
        const d = 1 + Math.floor(a * 9), ch = a < 0.5;
        if (ring.c - d >= 2) puddle.put(ring.c - d, 1, ch ? "(" : "~", "fx-puddle");
        if (ring.c + d <= last) puddle.put(ring.c + d, 1, ch ? ")" : "~", "fx-puddle");
      }
      puddleEl.innerHTML = puddle.html();
    };

    // facing left, with its neck stretched `ext` px towards the cover and its head bobbed `dy` px.
    // the head keeps its shape, the neck between head and shell stretches, the legs never move
    const drawLeft = (g, xPx, yPx, extPx, dyPx, move) => {
      const x0 = xPx / cw, y0 = yPx / rh, e = Math.max(0, Math.round(extPx / cw)), dy = dyPx / rh;
      const neck = FRONT_W - HEAD_W, span = Math.max(1, neck - 1 + e);
      left.forEach((row, r) => {
        if (r >= legs) {
          row.forEach((cell, c) => { if (cell.c !== " ") g.put(x0 + c + (move ? move(r, c)[0] : 0), y0 + r, cell.c, cell.k); });
          return;
        }
        for (let c = FRONT_W; c < spr.w; c++) if (row[c].c !== " ") g.put(x0 + c, y0 + r, row[c].c, row[c].k);
        for (let c = 0; c < HEAD_W; c++) if (row[c].c !== " ") g.put(x0 + c - e, y0 + r + Math.round(dy), row[c].c, row[c].k);
        for (let d = 0; d <= span; d++) {
          const cell = row[HEAD_W + Math.round((d * (neck - 1)) / span)];
          if (cell.c !== " ") g.put(x0 + HEAD_W - e + d, y0 + r + Math.round(dy * (1 - d / span)), cell.c, cell.k);
        }
      });
    };

    // a calm walk: front and back legs swing in turn
    const gait = (facingLeft, t) => {
      const swing = Math.sin(2 * Math.PI * 1.6 * t);
      const step = Math.abs(swing) > 0.35 ? Math.sign(swing) * K : 0;
      return (r, c) => {
        if (r < legs || !step) return [0, 0];
        const front = facingLeft ? c < spr.w * 0.45 : c > spr.w * 0.55;
        const back = facingLeft ? c > spr.w * 0.55 : c < spr.w * 0.45;
        return [front ? step : back ? -step : 0, 0];
      };
    };
    const splash = (t, cx, fy) => {                    // each footstep: a ring in the puddle, a few drops
      const s = Math.floor(t * 3.2);
      if (s === lastStep) return;
      lastStep = s;
      const footX = cx + (s % 2 ? -0.3 : 0.3) * tw;
      if (footX > px0) rings.push({ c: Math.round((footX - px0) / pw), born: t });
      for (let i = 0; i < 3; i++) {
        fx.add({ x: footX / cw + rand(-2, 2), y: fy / rh - 1, vx: rand(-6, 6), vy: -rand(8, 14), g: 50, born: t, life: rand(0.35, 0.55), seq: [{ c: "o" }, { c: "." }, { c: "." }], k: "fx-blue", px: 6 });
      }
    };
    const bubbles = (t, cx, fy, facingLeft) => {
      if (t < nextBubble) return;
      nextBubble = t + rand(0.35, 0.7);
      const hx = (cx + (facingLeft ? -0.5 : 0.5) * tw) / cw, hy = (fy - th) / rh + mouth - rand(3, 8);
      fx.add({ x: hx + rand(-2, 2), y: hy, vy: -rand(10, 16), sway: rand(1.5, 3), swayF: rand(5, 8), ph: rand(0, 6), born: t, life: rand(0.9, 1.4), seq: [{ c: "." }, { c: "o" }, { c: "o" }, { c: "O" }, { c: "O" }, { c: "o" }, { c: "." }], k: "fx-blue", px: rand(7, 10) });
    };

    return {
      W, H, dur, left: ox, top: oy, ox: ox / cw, oy: oy / rh,
      decorate(stage) {
        puddleEl = document.createElement("pre");
        puddleEl.className = "bump-art bump-puddle";
        puddleEl.style.fontSize = `${PF}px`;
        puddleEl.style.left = `${px0 - ox}px`;
        puddleEl.style.top = `${py0 - oy}px`;
        stage.prepend(puddleEl);
      },
      still(g) { drawLeft(g, restLeft, endY - th, 0, 0); drawPuddle(0); },
      frame({ art, air }, t) {
        let cx, facingLeft = true, move = null, ext = 0, dy = 0;
        const fy = endY, mouthY = (fy - th) / rh + mouth;

        if (t < t1) {                                   // walks in from the edge, through the puddle
          cx = startX + (endX - startX) * (1 - (1 - t / T_IN) ** 2);
          move = gait(true, t);
          splash(t, cx, fy);
          bubbles(t, cx, fy, true);
        } else if (t < t2) {                            // bonk: its head darts out, the cover jolts, back again
          const p = (t - t1) / T_BUMP;
          cx = endX;
          ext = (p < 0.3 ? p / 0.3 : 1 - easeOut((p - 0.3) / 0.7) * 0.6) * (touch + 3);
          if (!bumped && p >= 0.3) {
            bumped = true;
            cover?.classList.add("bump-hit");
            cover?.addEventListener("animationend", () => cover.classList.remove("bump-hit"), { once: true });
            for (let i = 0; i < 6; i++) {
              fx.add({ x: box.right / cw, y: mouthY, vx: rand(-6, 10), vy: -rand(2, 8), g: 30, born: t, life: rand(0.4, 0.7), seq: [{ c: "'" }, { c: "." }], k: "fx-dust", px: 6 });
            }
          }
        } else if (t < t3) {                            // nibbles: reach, bite, pull back a little, reach somewhere else
          cx = endX;
          const k = Math.min(Math.floor((t - t2) / CHOMP), BITES - 1), u = ((t - t2) % CHOMP) / CHOMP;
          const prev = k ? reachFor(plan[k - 1]) : { ext: touch * 0.6, dy: 0 }, aim = reachFor(plan[k]);
          const rest = touch * 0.6;
          if (u < 0.45) { const q = easeInOut(u / 0.45); ext = rest + (aim.ext - rest) * q; dy = prev.dy + (aim.dy - prev.dy) * q; }
          else { const q = easeOut((u - 0.45) / 0.55); ext = aim.ext + (rest - aim.ext) * q; dy = aim.dy; }
          if (u >= 0.45 && k > lastBite) {
            lastBite = k;
            bites.push(plan[k]);
            paintBites(bites);
            for (let i = 0; i < 4; i++) {
              fx.add({ x: (box.left + plan[k].x) / cw + rand(0, 4), y: (box.top + plan[k].y) / rh + rand(-2, 2), vx: rand(-4, 10), vy: -rand(0, 6), g: 60, born: t, life: rand(0.5, 0.9), seq: [{ c: "'" }, { c: "," }, { c: "." }], k: "fx-dust", px: 6 });
            }
          }
        } else if (t < t4) {                            // a little moment: head back in, a heart floats up
          cx = endX;
          const q = easeOut(clamp((t - t3) / 0.4, 0, 1)), last = reachFor(plan[BITES - 1]);
          ext = (touch * 0.6) * (1 - q); dy = last.dy * (1 - q);
          if (!hearted) {
            hearted = true;
            fx.add({ x: restNose / cw + 2, y: (fy - th) / rh - 2, vy: -10, sway: 2, swayF: 5, born: t, life: 1.4, seq: [{ c: "♥", s: 0.8 }, { c: "♥", s: 1.1 }, { c: "♥", s: 1.3 }, { c: "♥", s: 1.3 }, { c: "♡", s: 1.4 }], k: "fx-pink", px: 9 });
          }
        } else {                                        // turns round and walks back out the way it came; bites heal
          const p = (t - t4) / T_OUT;
          cx = endX + (startX - endX) * p * p;
          facingLeft = false;
          move = gait(false, t);
          splash(t, cx, fy);
          paintBites(bites.slice(0, Math.round(bites.length * (1 - clamp(p * 1.6, 0, 1)))));
        }
        drawPuddle(t);
        if (facingLeft) drawLeft(art, cx - tw / 2, fy - th, ext, dy, move);
        else drawSprite(art, right, (cx - tw / 2) / cw, (fy - th) / rh, move);
        fx.draw(air, t);
      },
      end() { paintBites([]); },
    };
  }

  /* ---------- the snail: along the top of the playlists, leaving slime ---------- */

  // the snail is drawn on a slant (its foot runs down to the right). find that slant from the lowest
  // character in each column, then turn the whole drawing so the foot lies flat. the characters stay
  // upright; each cell of the turned drawing takes the nearest cell of the original
  function levelFoot(spr) {
    const low = [];
    spr.rows.forEach((row, r) => row.forEach((cell, c) => { if (cell.c !== " ") low[c] = r; }));
    // a straight line through the foot: the bottoms of the columns from 5% to 70% of the way along
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let c = Math.round(spr.w * 0.05); c <= spr.w * 0.7; c++) {
      if (low[c] === undefined) continue;
      const x = c * CHAR_W, y = low[c];
      n++; sx += x; sy += y; sxx += x * x; sxy += x * y;
    }
    const m = n > 1 ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : 0, b = n ? (sy - m * sx) / n : spr.h - 1;
    const th = Math.atan(m), cos = Math.cos(th), sin = Math.sin(th);
    // turned by -th: (x, y) -> (x cos + y sin, -x sin + y cos), in em
    const to = (x, y) => [x * cos + y * sin, -x * sin + y * cos];
    const corners = [[0, 0], [(spr.w - 1) * CHAR_W, 0], [0, spr.h - 1], [(spr.w - 1) * CHAR_W, spr.h - 1]].map(([x, y]) => to(x, y));
    const minX = Math.min(...corners.map((p) => p[0])), maxX = Math.max(...corners.map((p) => p[0]));
    const minY = Math.min(...corners.map((p) => p[1])), maxY = Math.max(...corners.map((p) => p[1]));
    const W = Math.ceil((maxX - minX) / CHAR_W) + 1, H = Math.ceil(maxY - minY) + 1;
    const blank = { c: " ", k: null };
    let rows = Array.from({ length: H }, (_, R) => Array.from({ length: W }, (_, C) => {
      const X = minX + C * CHAR_W, Y = minY + R;
      const x = X * cos - Y * sin, y = X * sin + Y * cos;            // back to the original
      const c = Math.round(x / CHAR_W), r = Math.round(y);
      return r >= 0 && r < spr.h && c >= 0 && c < spr.w ? spr.rows[r][c] : blank;
    }));
    // where the foot ends up: the line's height, now level (+0.5: the bottom of its characters)
    let foot = to(0, b)[1] - minY + 0.5;
    // trim empty edges
    const used = (row) => row.some((x) => x.c !== " ");
    const top = rows.findIndex(used);
    rows = rows.slice(top, rows.length - [...rows].reverse().findIndex(used));
    foot -= top;
    const cols = rows[0].map((_, c) => rows.some((row) => row[c].c !== " "));
    const c0 = cols.indexOf(true), c1 = cols.lastIndexOf(true);
    rows = rows.map((row) => row.slice(c0, c1 + 1));
    return { rows, w: c1 - c0 + 1, h: rows.length, foot };
  }


  /* the snail's shell in browns and beiges: a spiral of bands winding in to the middle of the shell.
     the shell is everything behind the head and above the foot (the bottom few rows) */
  function snailShell(spr, neck) {
    const bottom = spr.foot - 5;
    let n = 0, sx = 0, sy = 0;
    const isShell = (r, c) => r < bottom && c < neck && spr.rows[r][c].c !== " ";
    spr.rows.forEach((row, r) => row.forEach((_, c) => { if (isShell(r, c)) { n++; sx += c * CHAR_W; sy += r; } }));
    const cx = sx / n, cy = sy / n, PITCH = spr.h * 0.16;   // em between turns of the spiral
    // filled in solid, row by row, so the colour carries; the bands draw the spiral
    const span = spr.rows.map((row, r) => {
      let a = -1, z = -1;
      row.forEach((_, c) => { if (isShell(r, c)) { if (a < 0) a = c; z = c; } });
      return [a, z];
    });
    // ...but only gaps inside the shell's oval, so its outline stays round
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    spr.rows.forEach((row, r) => row.forEach((_, c) => { if (isShell(r, c)) { x0 = Math.min(x0, c * CHAR_W); x1 = Math.max(x1, c * CHAR_W); y0 = Math.min(y0, r); y1 = Math.max(y1, r); } }));
    const ex = (x0 + x1) / 2, ey = (y0 + y1) / 2, rx = (x1 - x0) / 2 + 0.6, ry = (y1 - y0) / 2 + 0.6;
    const inOval = (r, c) => ((c * CHAR_W - ex) / rx) ** 2 + ((r - ey) / ry) ** 2 <= 1;
    spr.rows = spr.rows.map((row, r) => row.map((cell, c) => {
      const fill = r < bottom && span[r][0] >= 0 && c >= span[r][0] && c <= span[r][1] && inOval(r, c);
      if (!isShell(r, c) && !fill) return cell;
      const x = c * CHAR_W - cx, y = r - cy, rad = Math.hypot(x, y);
      const band = (rad / PITCH + Math.atan2(y, x) / (2 * Math.PI) + 4) % 1;
      // a dark line between bands, then two browns and two beiges
      const k = band < 0.12 ? "snail-1" : band < 0.38 ? "snail-2" : band < 0.5 ? "snail-3" : band < 0.82 ? "snail-4" : "snail-3";
      // dense characters so the colour shows at this size
      return { c: DENSE[Math.floor(((Math.imul(r + 3, 2654435761) ^ Math.imul(c + 5, 40503)) >>> 0) / 4294967296 * DENSE.length)], k };
    }));
  }
  const DENSE = ["@", "8", "%", "&", "#", "0", "S"];

  function snail(drawn, { cw, rh, fs }) {
    const spr = levelFoot(drawn);
    const S = Math.max(4, Math.round(spr.w * 0.3)), period = 0.95;
    // it crawls along the top edge of the covers, starting just past the heading over them
    const list = document.querySelector(".covers");
    const box = list ? list.getBoundingClientRect() : { left: innerWidth * 0.4, right: innerWidth * 0.9, top: innerHeight * 0.2 };
    let from = box.left;
    const head = list?.previousElementSibling;
    if (head) {
      const rg = document.createRange(); rg.selectNodeContents(head);
      const tr = rg.getBoundingClientRect();
      if (tr.bottom > box.top - spr.h * rh) from = Math.max(from, tr.right + 14);
    }
    const room = box.right - from - spr.w * cw;
    const cycles = clamp(Math.floor(Math.min(room, 300) / (S * cw)), 2, 8), dur = period * cycles + 0.8;

    // in page cells: the drawing's top-left (before it moves), its foot just above the covers
    const x0 = from / cw, y0 = (box.top - 4) / rh - spr.foot;
    const ox = Math.floor(x0) - 2, oy = Math.floor(y0) - 2;
    const W = spr.w + S * (cycles + 1) + 6, H = spr.h + 5;

    // where the head starts: the shell is tall, the head and neck out front are low. walking in from
    // the front, the head is every column whose top is in the lower half; nothing of the shell is above it
    const tops = Array.from({ length: spr.w }, (_, c) => spr.rows.findIndex((row) => row[c].c !== " "));
    let neck = spr.w - 1;
    while (neck > spr.w * 0.5 && (tops[neck - 1] < 0 || tops[neck - 1] >= spr.foot * 0.5)) neck--;
    const headW = spr.w - neck;
    snailShell(spr, neck);
    // only the head reaches: its columns stretch out and draw back; the shell and body just glide
    const pose = (g, tail, e) => {
      const span = headW - 1 + Math.round(e);
      spr.rows.forEach((row, r) => {
        for (let c = 0; c < neck; c++) if (row[c].c !== " ") g.put(x0 + tail + c, y0 + r, row[c].c, row[c].k);
        for (let d = 0; d <= span; d++) {
          const cell = row[neck + Math.round((d * (headW - 1)) / Math.max(1, span))];
          if (cell.c !== " ") g.put(x0 + tail + neck + d, y0 + r, cell.c, cell.k);
        }
      });
    };

    // slime: a wobbly, uneven smear along the top edge of the covers (never onto them), drying to dots, then gone
    const SLIME_PX = 7, gap = Math.max(1, Math.round((SLIME_PX * 0.7) / cw));
    const sStyle = `--s:${(SLIME_PX / fs).toFixed(2)}`;
    const row0 = (box.top - 4) / rh - 0.5;               // centred a few px above the covers
    const up = Math.max(1, Math.round((SLIME_PX * 0.6) / rh));
    const GOO = ["o", "O", "0", "~", "-", "=", "o", "%", "@", "(", ")", "~"];
    const hash = (j, salt) => ((Math.imul(j + 1, 2654435761) ^ Math.imul(salt, 40503)) >>> 0) / 4294967296;
    const born = [];
    const slime = (g, t, tail) => {
      for (let j = 0; j * gap <= tail + 1; j++) {
        if (born[j] === undefined) born[j] = t;
        const a = t - born[j];
        if (a > 5) continue;
        const dry = a > 3.4, x = x0 + j * gap;
        const y = row0 - (hash(j, 1) < 0.25 ? up * 0.5 : 0);                // the smear wanders a little
        g.put(x, y, dry ? "." : GOO[Math.floor(hash(j, 2) * GOO.length)], "fx-slime", sStyle);
        if (hash(j, 3) < 0.45) g.put(x + gap * 0.5, row0 - up, dry ? "." : GOO[Math.floor(hash(j, 5) * GOO.length)], "fx-slime", sStyle);   // thicker in places
      }
    };

    return {
      W, H, dur, left: ox * cw, top: oy * rh, ox, oy,
      still(g) { pose(g, S * 2, 0); },
      frame({ art, ground }, t) {
        // a steady glide: the shell and body move at an even pace (easing in and out at the ends),
        // while the head alone stretches out and draws back in a slow pulse
        const T = period * cycles, u = clamp(t / T, 0, 1);
        const glide = cycles * S * (u < 0.08 ? (u * u) / 0.16 / 0.92 : u > 0.92 ? 1 - ((1 - u) * (1 - u)) / 0.16 / 0.92 : (u - 0.04) / 0.92);
        const e = t < T ? headW * 0.4 * (1 - Math.cos((2 * Math.PI * t) / period)) / 2 : 0;
        const tail = glide;
        slime(ground, t, tail);
        pose(art, tail, e);
      },
    };
  }

    // the flag, in ascii: 13 stripes of red and white #, a blue canton of # with white * stars.
  // drawn on its own fine grid; each column rides a wave that grows towards the free end
  const FLAG_COLS = 40, FLAG_ROWS = 13, CANTON_COLS = 16, CANTON_ROWS = 7, FLAG_PAD = 2;
  function drawFlag(g, t) {
    for (let c = 0; c < FLAG_COLS; c++) {
      const dy = Math.round(1.2 * Math.sin(2 * Math.PI * 1.1 * t - c * 0.2) * (c / FLAG_COLS));
      for (let r = 0; r < FLAG_ROWS; r++) {
        let ch = "#", k = r % 2 ? "flag-white" : "flag-red";
        if (r < CANTON_ROWS && c < CANTON_COLS) {
          const star = c > 0 && c < CANTON_COLS - 1 && (r % 2 === 0 ? c % 3 === 1 : c % 3 === 2 && r < CANTON_ROWS - 1);
          ch = star ? "*" : "#"; k = star ? "flag-star" : "flag-blue";
        }
        g.put(c, r + FLAG_PAD + dy, ch, k);
      }
    }
  }

  /* poses for the spaceman drawing (as it's stored in /assets/bumps/spaceman.html). his right arm is
     up, holding the flag: the cells right of a diagonal from his shoulder (row 20) up to his hand
     (row 12). lowering it brings the hand straight down and bends the forearm, so the arm swings
     towards level. his left arm hangs down his left side (rows 22-33, columns 0-12); to raise it,
     that's swapped for his right arm, mirrored onto his left shoulder (so the two match), which
     swings up from his side */
  const ARM_TOP = 12, ARM_BOT = 20, GRIP = 14, WAIST = 33;
  function spacemanPoser(spr) {
    const isArm = (r, c) => r >= ARM_TOP && r <= ARM_BOT && c > 33 + (ARM_BOT - r);
    const isLeftArm = (r, c) => r >= 22 && r <= 33 && c <= 12;
    const lowered = (r, k) => (r <= GRIP ? r + k : r + (k * (ARM_BOT - r)) / (ARM_BOT - GRIP));
    const legH = spr.h - 1 - WAIST;
    // his left arm, raised: his right arm, mirrored onto his left shoulder
    const arm = [];
    spr.rows.forEach((row, r) => row.forEach((cell, c) => { if (cell.c !== " " && isArm(r, c)) arm.push({ r, c, cell }); }));
    const base = arm.filter((a) => a.r >= ARM_BOT - 1);
    const rsx = base.reduce((s, a) => s + a.c, 0) / base.length;     // right shoulder, column
    const LS = { c: 7, r: 24 };                                      // left shoulder: at his side, clear of the helmet
    const DROP = LS.r - ARM_BOT;
    const left = arm.map((a) => ({ x: (LS.c + (rsx - a.c)) * CHAR_W, y: a.r + DROP, cell: { c: MIRROR[a.cell.c] || a.cell.c, k: a.cell.k } }));
    const px = LS.c * CHAR_W, py = LS.r - 0.5;
    const pose = (g, x0, y0, { k = 0, lift = null, crouch = 0 } = {}) => {
      const put = (x, y, cell) => {
        if (crouch) y = y <= WAIST ? y + crouch : WAIST + crouch + ((y - WAIST) * (legH - crouch)) / legH;
        g.put(x0 + x, y0 + y, cell.c, cell.k);
      };
      // lift: 0 hanging down, 1 raised; it swings up about his shoulder, angled out a little more than
      // the right so it clears his helmet. drawn first, behind the helmet
      if (lift !== null) {
        const a = -0.3 - (1 - lift) * 1.6, cos = Math.cos(a), sin = Math.sin(a);
        for (const p of left) {
          const dx = p.x - px, dy = p.y - py;
          put(Math.round((px + dx * cos - dy * sin) / CHAR_W), py + dx * sin + dy * cos, p.cell);
        }
      }
      spr.rows.forEach((row, r) => row.forEach((cell, c) => {
        if (cell.c === " " || (lift !== null && isLeftArm(r, c))) return;
        put(c, isArm(r, c) && k ? lowered(r, k) : r, cell);
      }));
    };
    return { pose };
  }

  /* ---------- the spaceman: floats down onto the moon, plants the flag, jumps for joy, bursts into stars ---------- */

  const STARS = ["star-red", "star-white", "star-blue"];
  function spaceman(spr, { cw, rh, fs, r }) {
    const W = Math.round(spr.w * 2.6), H = Math.round(spr.h * 2.2);
    const X = Math.round((W - spr.w) / 2), Y = H - spr.h;
    const { pose } = spacemanPoser(spr);
    // the story, in seconds
    const T_LAND = 1.25;                              // boots touch; the pole is still off the ground
    const T_STAB = 1.5, T_STABBED = 1.72;             // he drives it in
    const T_LETGO = 2.0, T_ARMS = 2.4;                // lets go; both arms go up
    const T_CROUCH = 2.5, T_JUMP = 2.68;              // bends his knees; jumps
    const T_AIR = 1.5, T_DOWN = T_JUMP + T_AIR;      // up, and back down onto the moon
    const T_SETTLE = 0.3, T_BURST = T_DOWN + T_SETTLE + 0.15;   // knees give as he lands; then stars
    const dur = T_BURST + 1.9;
    const KMAX = 5, CROUCH = 2;
    const JUMP = spr.h * 0.75;                        // rows high; moon gravity, so it's slow and floaty
    const G = (8 * JUMP) / (T_AIR * T_AIR), V = (4 * JUMP) / T_AIR;
    const fx = new Particles(fs);
    let landed = false, burst = false, hit = false, stabbed = false, tookOff = false, backDown = false;
    const Wpx = W * cw;

    // his raised hand: the rightmost character in the top half of the drawing
    let hr = 0, hc = 0;
    spr.rows.forEach((row, rr) => { if (rr <= spr.h * 0.5) row.forEach((cell, c) => { if (cell.c !== " " && c >= hc) { hc = c; hr = rr; } }); });
    // the pole: in his hand, sticking up above it, its tip a little off the ground when he lands
    const UP = Math.round(spr.h * 0.3), GAP = 1.5;
    const y0 = Math.max(0, UP - hr + 2);               // starts high enough that the flag is in view
    const POLE_PX = Math.max(7, fs * 2);              // a sturdier | than the drawing's own
    const poleLines = Math.max(4, Math.round(((UP + spr.h - hr - GAP) * rh) / POLE_PX)), poleRows = (poleLines * POLE_PX) / rh;
    const poleAt = (x, y, drop = 0) => ({ col: x + hc + 1, top: y + hr - UP + drop });
    const planted = poleAt(X, Y);
    const tipGap = H - (planted.top + poleRows);       // rows between its tip and the ground as he lands
    const DEEP = KMAX;                                // how far his hand (and the pole) comes down
    // the way down: floating, slowing, but still moving when his boots touch (so the landing lands)
    const fall = (t) => {
      const u = clamp(t / T_LAND, 0, 1), p = 0.55 * easeOut(u) + 0.45 * u;
      return { x: X + 2 * Math.sin(2 * Math.PI * 0.7 * t) * (1 - p), y: y0 + (Y - y0) * p };
    };
    const FLAG_PX = Math.max(1.8, (spr.h * rh * 0.18) / FLAG_ROWS);
    const flagGrid = Grid(FLAG_COLS, FLAG_ROWS + FLAG_PAD * 2, false, false);

    /* the moon: grey regolith on its own grid of bigger characters, under his boots. a curved horizon
       of _ - . with craters, dusty texture below that thins out towards the edges. cracks open where
       the pole goes in */
    const MF = clamp(Math.round(fs * 2), 8, 11), mw = MF * CHAR_W, MROWS = 3;
    const mcols = Math.ceil(Wpx / mw);
    const moon = Grid(mcols, MROWS, false, false);
    const mh = (c, salt) => ((Math.imul(c + 13, 2654435761) ^ Math.imul(salt, 40503)) >>> 0) / 4294967296;
    const poleCol = Math.round(((planted.col + 0.5) * cw) / mw);
    const craters = [];
    for (let c = 3; c < mcols - 4; c++) if (mh(c, 9) < 0.08 && Math.abs(c - poleCol) > 4 && !craters.some((k) => Math.abs(k - c) < 10)) craters.push(c);
    const drawMoon = () => {
      moon.clear();
      const mid = (mcols - 1) / 2;
      for (let c = 0; c < mcols; c++) {
        const e = Math.abs(c - mid) / mid;           // 0 in the middle, 1 at the ends
        // the horizon
        if (e < 0.97) moon.put(c, 0, e > 0.9 ? "." : mh(c, 1) < 0.12 ? "-" : mh(c, 1) < 0.18 ? "." : "_", "fx-moon");
        // dust underneath, thinner towards the ends and further down
        if (e < 0.85 && mh(c, 2) < 0.45 - e * 0.35) moon.put(c, 1, mh(c, 3) < 0.5 ? "." : mh(c, 3) < 0.75 ? ":" : "'", "fx-moon-dust");
        if (e < 0.6 && mh(c, 4) < 0.25 - e * 0.3) moon.put(c, 2, mh(c, 5) < 0.6 ? "." : "'", "fx-moon-dust");
      }
      for (const c of craters) {                     // a crater: a dip in the horizon, its rim, its floor
        moon.put(c - 2, 0, "-", "fx-moon"); moon.put(c - 1, 0, "(", "fx-moon"); moon.put(c, 0, "_", "fx-moon"); moon.put(c + 1, 0, ")", "fx-moon"); moon.put(c + 2, 0, "-", "fx-moon");
        moon.put(c - 1, 1, " "); moon.put(c, 1, "o", "fx-moon-dust"); moon.put(c + 1, 1, " ");
      }
      if (hit) {                                     // where the pole went in: the ground splits
        moon.put(poleCol - 1, 0, "\\", "fx-moon"); moon.put(poleCol + 1, 0, "/", "fx-moon");
        moon.put(poleCol - 1, 1, "/", "fx-moon"); moon.put(poleCol + 1, 1, "\\", "fx-moon");
        moon.put(poleCol - 2, 0, "^", "fx-moon"); moon.put(poleCol + 2, 0, "^", "fx-moon");
        moon.put(poleCol - 2, 1, "/", "fx-moon"); moon.put(poleCol + 2, 1, "\\", "fx-moon");
        moon.put(poleCol - 3, 2, "/", "fx-moon"); moon.put(poleCol + 3, 2, "\\", "fx-moon");
      }
      if (hit) moon.put(poleCol, 1, "|", "fx-pole");  // a glimpse of the pole, down in its hole
      moonEl.innerHTML = moon.html();
    };

    /* he, the pole and the flag are drawn every screen refresh once he's down (before that he's slid
       between 15-a-second frames), so his hand and the pole move together. the pole sits in a box
       that ends at the surface, so whatever has gone into the ground is cut off */
    let flagEl = null, moonEl = null, poleEl = null, artEl = null, drawnAt = { x: X, y: Y };
    const manGrid = Grid(W, H, false, false);
    let manKey = "", dirty = true;
    // his pose at time t
    const stance = (t) => {
      let k = 0, lift = null, crouch = 0;
      if (t >= T_STAB && t < T_LETGO) k = KMAX * clamp((t - T_STAB) / (T_STABBED - T_STAB), 0, 1) ** 2;   // speeding up, hard stop
      if (t >= T_LETGO) {
        const u = easeInOut(clamp((t - T_LETGO) / (T_ARMS - T_LETGO), 0, 1));
        k = KMAX * (1 - u);
        lift = u;
      }
      if (t >= T_CROUCH && t < T_JUMP + 0.1) crouch = t < T_JUMP ? CROUCH * easeOut((t - T_CROUCH) / (T_JUMP - T_CROUCH)) : CROUCH * (1 - (t - T_JUMP) / 0.1);
      if (t >= T_DOWN && t < T_DOWN + T_SETTLE) crouch = CROUCH * Math.sin((Math.PI * (t - T_DOWN)) / T_SETTLE);   // landing again
      return { k, lift, crouch };
    };
    // how high he is off the ground, rows
    const height = (t) => (t < T_JUMP ? 0 : Math.max(0, V * (t - T_JUMP) - (G * (t - T_JUMP) ** 2) / 2));
    const placePole = (col, topRows) => {
      if (!poleEl) return;
      const top = topRows * rh;
      poleEl.style.transform = `translate(${((col + 0.5) * cw - POLE_PX * 0.3).toFixed(2)}px, ${(top - POLE_PX).toFixed(2)}px)`;
      flagEl.style.transform = `translate(${((col + 0.7) * cw).toFixed(2)}px, ${(top - FLAG_PAD * FLAG_PX).toFixed(2)}px)`;
    };
    const wave = (t) => { flagGrid.clear(); drawFlag(flagGrid, t); flagEl.innerHTML = flagGrid.html(); };
    // moon dust: slow, floaty arcs that take their time coming down
    const puff = (t, x, n, spread) => {
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1;
        fx.add({ x: x + side * rand(0, spread), y: H - 1, vx: side * rand(3, 11), vy: -rand(4, 11), g: 9, born: t, life: rand(1.1, 1.9), seq: [{ c: "o" }, { c: "." }, { c: "." }, { c: "'" }, { c: "." }], k: "fx-dust" });
      }
    };
    const MOON_TOP = H * rh - 0.9 * MF;              // its _ line right under his boots

    // stars: from a point, flying out from the middle of the scene, slow and floaty
    const MIDX = W / 2, MIDY = H * 0.55, REACH = Math.hypot(W / 2, (H / 2) * ASPECT);
    const star = (t, x, y, k) => {
      // from the middle of the scene outwards; the ground's stars spray up off the surface instead
      const dx = x - MIDX, dy = y >= H - 1 ? -Math.abs(x - MIDX) * rand(0.4, 1.2) - 4 : (y - MIDY) * ASPECT, d = Math.hypot(dx, dy) || 1;
      const speed = rand(60, 140) * (0.5 + d / REACH);
      fx.add({
        x, y, vx: (dx / d) * speed + rand(-3, 3), vy: ((dy / d) * speed) / ASPECT - rand(1, 5), g: 6,
        born: t, life: rand(1.1, 1.8), px: rand(5, 10),
        seq: [{ c: "★", s: 1.2 }, { c: "★" }, { c: "*" }, { c: "+", s: 0.8 }, { c: ".", s: 0.8 }], k,
      });
    };
    const anyStar = () => STARS[Math.floor(rand(0, 3))];
    // the whole scene, once he's back down: him, the flag, the pole and the moon
    const burstAll = (t) => {
      const up = height(T_BURST);
      let i = 0;
      spr.rows.forEach((row, rr) => row.forEach((cell, c) => {
        if (cell.c !== " " && i++ % 3 === 0) star(t, X + c, Y - up + rr, anyStar());
      }));
      // the flag: its own colours. its cells are on a finer grid, so every fourth one
      const poleTop = planted.top + DEEP, fx0 = (planted.col + 0.7) * cw, fy0 = poleTop * rh - FLAG_PAD * FLAG_PX;
      const STAR_OF = { "flag-red": "star-red", "flag-white": "star-white", "flag-blue": "star-blue", "flag-star": "star-white" };
      let j = 0;
      drawFlag({ put: (c, r2, ch, k) => { if (j++ % 4 === 0) star(t, (fx0 + c * FLAG_PX * CHAR_W) / cw, (fy0 + r2 * FLAG_PX) / rh, STAR_OF[k] || anyStar()); } }, t);
      // the pole, above the ground
      for (let n = 0; n <= poleLines; n++) {
        const y = poleTop + (n - 0.5) * (POLE_PX / rh);
        if (y < H) star(t, planted.col + 0.5, y, anyStar());
      }
      // the moon
      moonEl.textContent.split("\n").forEach((line, rr) => [...line].forEach((ch, c) => {
        if (ch.trim()) star(t, (c * mw) / cw, (MOON_TOP + (rr + 0.5) * MF) / rh, anyStar());
      }));
      for (const el of [moonEl, poleEl, flagEl]) el.style.visibility = "hidden";
    };
    const GRID_H = Math.ceil((MOON_TOP + MROWS * MF) / rh) + 2;   // room below the surface for the moon's stars

    return {
      W, H: GRID_H, dur,
      left: clamp(r.left + r.width / 2 - Wpx / 2, 4, Math.max(4, innerWidth - Wpx - 4)),
      top: r.top - 4 - (MOON_TOP + MROWS * MF),
      decorate(stage) {
        moonEl = document.createElement("pre");
        moonEl.className = "bump-art bump-moon";
        Object.assign(moonEl.style, { fontSize: `${MF}px`, top: `${MOON_TOP}px` });
        stage.prepend(moonEl);
        drawMoon();
        const poleBox = document.createElement("div");
        Object.assign(poleBox.style, { position: "absolute", left: 0, top: 0, width: `${Wpx}px`, height: `${(H * rh).toFixed(2)}px`, overflow: "hidden" });
        poleEl = document.createElement("pre");
        poleEl.className = "bump-art bump-pole fx-pole";
        poleEl.style.fontSize = `${POLE_PX}px`;
        poleEl.textContent = "o\n" + "|\n".repeat(poleLines);
        poleBox.append(poleEl);
        artEl = stage.querySelector(".bump-sprite");
        stage.insertBefore(poleBox, artEl);
        flagEl = document.createElement("pre");
        flagEl.className = "bump-art bump-flag";
        flagEl.style.fontSize = `${FLAG_PX.toFixed(2)}px`;
        stage.append(flagEl);
        wave(0);
        const a = fall(0), p = poleAt(a.x, a.y); placePole(p.col, p.top);
      },
      still(g) { hit = true; drawMoon(); pose(g, X, Y); wave(0); placePole(planted.col, planted.top + DEEP); },
      // every screen refresh
      smooth(t) {
        if (t < T_LAND) {
          const { x, y } = fall(t), dx = (x - drawnAt.x) * cw, dy = (y - drawnAt.y) * rh;
          artEl.style.transform = dx || dy ? `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)` : "";
          const p = poleAt(x, y); placePole(p.col, p.top);
          return;
        }
        const st = stance(t);
        // the pole goes where his hand goes until he lets go; then it stays
        const drop = t < T_LETGO ? st.k : DEEP;
        placePole(planted.col, planted.top + drop);
        if (!hit && drop >= tipGap) { hit = true; drawMoon(); puff(t, planted.col, 6, 1); }
        if (!stabbed && t >= T_STABBED) { stabbed = true; puff(t, planted.col, 10, 2); }
        if (!tookOff && t >= T_JUMP) { tookOff = true; puff(t, X + spr.w / 2, 14, spr.w * 0.3); }
        if (!backDown && t >= T_DOWN) { backDown = true; puff(t, X + spr.w / 2, 14, spr.w * 0.35); }
        if (t >= T_BURST) { if (burst) artEl.innerHTML = ""; return; }
        artEl.style.transform = `translateY(${(-height(t) * rh).toFixed(2)}px)`;
        const key = `${st.k.toFixed(1)},${st.lift === null ? "-" : st.lift.toFixed(2)},${st.crouch.toFixed(1)}`;
        if (key !== manKey || dirty) {
          manKey = key; dirty = false;
          manGrid.clear(); pose(manGrid, X, Y, st); artEl.innerHTML = manGrid.html();
        }
      },
      frame({ art, air }, t) {
        if (!burst) wave(t);
        if (t < T_LAND) {                   // floats down, swaying, flag in hand
          const at = fall(t), x = Math.round(at.x), y = Math.round(at.y);
          pose(art, x, y);
          drawnAt = { x, y };
          return;
        }
        if (!landed) {                      // boots touch down: moon dust drifts up
          landed = true;
          puff(t, X + spr.w / 2, 12, spr.w * 0.35);
        }
        dirty = true;                       // he's drawn in smooth(); this frame's art layer is empty
        if (t >= T_BURST && !burst) {       // back on the moon: everything bursts into red, white and blue stars
          burst = true;
          burstAll(t);
        }
        fx.draw(air, t);
      },
    };
  }

  /* ---------- on phones: a handful of sparkles, which fall to the bottom of the screen and grow into flowers ---------- */

  const GARDEN_FS = 14;
  // ascii blooms, a few rows each, centred on the stem; "o" and "@" are the middle (in the other colour)
  const BLOOMS = [
    ["\\|/", "-o-", "/|\\"],     // daisy
    [".-.", "(o)", "'-'"],         // round
    ["(@)"],                       // bud
    [" * ", "*o*", " * "],         // star
    ["\\_/", "(@)"],               // tulip
  ];
  const TWINKLE = ["*", "+", "x", "+"];
  function garden(_, { cw, rh, r }) {
    const W = Math.ceil(innerWidth / cw), H = Math.floor(innerHeight / rh);
    const top = innerHeight - H * rh;               // the bottom row sits on the bottom of the screen
    const x0 = (r.left + r.width / 2) / cw, y0 = (r.top + r.height / 2 - top) / rh;
    const ground = H - 1, G = 34;                   // rows/s²
    // where they land: spread across the screen, a little uneven, in no particular order
    const n = clamp(Math.round(W / 6), 6, 12), gap = (W - 4) / n;       // blooms are 3 wide
    const spots = Array.from({ length: n }, (_, i) => 2 + gap * (i + 0.5) + rand(-gap * 0.25, gap * 0.25)).sort(() => rand(-1, 1));
    const seeds = spots.map((x, i) => {
      const launch = i * 0.06 + rand(0, 0.12), T = rand(0.9, 1.4);
      return {
        x, launch, T, lands: launch + T,
        vx: (x - x0) / T, vy: (ground - y0 - 0.5 * G * T * T) / T,
        k: i % 2 ? "fl-blue" : "fl-pink", mid: i % 2 ? "fl-pink" : "fl-blue", bloom: pick(BLOOMS), stem: Math.random() < 0.5 ? 1 : 2,
        leaf: pick([-1, 1, 0]), grass: Math.random() < 0.6,
      };
    });
    const dur = Math.max(...seeds.map((s) => s.lands)) + 2.2;

    // a flower, `a` seconds after its sparkle lands: a flash, then the stem, a leaf, the bloom opening
    const flower = (g, s, a, big = true) => {
      const x = Math.round(s.x);
      if (a < 0.15 && big) g.put(x, ground, "*", s.k, `--s:${(1.6 - a * 4).toFixed(2)}`);
      const h = Math.min(s.stem, Math.ceil(s.stem * clamp((a - 0.1) / 0.3, 0, 1)));
      for (let i = 0; i < h; i++) g.put(x, ground - i, "|", "fl-green");
      if (a > 0.3 && s.leaf) g.put(x + s.leaf, ground, s.leaf < 0 ? "\\" : "/", "fl-green");
      if (a > 0.3 && s.grass) { g.put(x - 2, ground, "w", "fl-green", "--s:.8"); g.put(x + 2, ground, ",", "fl-green"); }
      if (a > 0.35) {                               // the bloom opens: its characters grow from small to full size
        const open = big ? 0.3 + 0.7 * easeOut(clamp((a - 0.35) / 0.35, 0, 1)) : 1;
        const rows = s.bloom, top = ground - s.stem - (rows.length - 1);
        rows.forEach((row, i) => [...row].forEach((ch, j) => {
          if (ch === " ") return;
          g.put(x - 1 + j, top + i, ch, ch === "o" || ch === "@" ? s.mid : s.k, `--s:${open.toFixed(2)}`);
        }));
      }
    };

    return {
      W, H, dur, left: 0, top,
      still(g) { for (const s of seeds) flower(g, s, 2, false); },
      frame({ ground: soil, air }, t) {
        for (const s of seeds) {
          if (t < s.launch) continue;
          if (t < s.lands) {                        // in the air: a twinkling arc, a faint dot behind it
            const a = t - s.launch, x = x0 + s.vx * a, y = y0 + s.vy * a + 0.5 * G * a * a;
            const tw = Math.floor(t * 10 + s.x) % TWINKLE.length;
            air.put(x, y, TWINKLE[tw], s.k, `--s:${(1.2 + 0.3 * Math.sin(t * 14 + s.x)).toFixed(2)}`);
            const b = Math.max(0, a - 0.07);
            air.put(x0 + s.vx * b, y0 + s.vy * b + 0.5 * G * b * b, ".", s.k);
          } else flower(soil, s, t - s.lands);
        }
      },
    };
  }

  const SHOWS = { turtle, snail, spaceman, garden };

  /* ---------- running a bump (one at a time) ---------- */

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const phone = matchMedia("(max-width: 52rem)");          // the same breakpoint as the layout
  let busy = false;

  async function bump(button) {
    if (busy) return;
    busy = true;
    try { await run(button); } catch (e) { busy = false; throw e; }
  }

  // character size for a drawing, so it gets about its share of screen area
  const sizeFor = (spr, kind) => Math.min(
    Math.sqrt((AREA * (AREA_SCALE[kind] || 1)) / (spr.w * CHAR_W * spr.h)),
    MAX_W / (spr.w * CHAR_W), MAX_H / spr.h);

  async function run(button) {
    const kind = phone.matches ? "garden" : nextKind();
    const spr = kind === "garden" ? null : await load(kind);
    // the turtle borrows the snail's character size
    const fs = kind === "garden" ? GARDEN_FS : kind === "turtle" ? sizeFor(await load("snail"), "snail") : sizeFor(spr, kind);
    const cw = fs * CHAR_W, rh = fs;

    const r = button.getBoundingClientRect();
    const side = r.left + r.width / 2 < innerWidth / 2 ? 1 : -1;     // which half of the screen we're on
    const show = SHOWS[kind](spr, { cw, rh, fs, r, side });

    const stage = document.createElement("div");
    stage.className = "bump-stage";
    stage.setAttribute("aria-hidden", "true");
    stage.style.fontSize = `${fs.toFixed(2)}px`;
    stage.style.left = `${show.left}px`;
    stage.style.top = `${show.top}px`;
    const layer = (name) => { const p = document.createElement("pre"); p.className = `bump-art bump-${name}`; stage.append(p); return p; };
    const groundEl = layer("ground"), artEl = layer("sprite"), airEl = layer("fx");
    show.decorate?.(stage);
    document.body.append(stage);

    const flip = !!show.flip;
    const o = [show.ox || 0, show.oy || 0];
    const layers = { ground: Grid(show.W, show.H, flip, true, ...o), art: Grid(show.W, show.H, flip, false, ...o), air: Grid(show.W, show.H, flip, true, ...o) };
    const finish = () => { stage.remove(); show.end?.(); busy = false; };

    if (calm.matches) {                    // reduced motion: one quiet pose, then fade
      layers.art.clear(); show.still(layers.art); artEl.innerHTML = layers.art.html();
      stage.classList.add("bump-still");
      stage.addEventListener("animationend", finish);
      return;
    }

    const start = performance.now();
    let last = -1;
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      const f = Math.floor(t * FPS);
      if (t >= show.dur) { finish(); return; }
      if (f !== last) {
        last = f;
        Object.values(layers).forEach((g) => g.clear());
        show.frame(layers, f / FPS, f);
        groundEl.innerHTML = layers.ground.html(); artEl.innerHTML = layers.art.html(); airEl.innerHTML = layers.air.html();
        if (f === 0) requestAnimationFrame(() => stage.classList.add("on"));
        if (t > show.dur - 0.4) stage.classList.remove("on");
      }
      show.smooth?.(t);
      requestAnimationFrame(tick);
    };
    tick();
  }

  document.querySelectorAll(".fistbump").forEach((b) => b.addEventListener("click", () => bump(b)));
})();
