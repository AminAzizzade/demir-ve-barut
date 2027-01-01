export type CityArchStyle = 'osmanli' | 'bati' | 'kuzey';

const NORTH_NATIONS = new Set(['sweden', 'russia', 'prussia', 'denmark', 'norway']);
const OTTOMAN_NATIONS = new Set(['ottoman']);

/**
 * Ülke ve çekirdek kültür bilgisine göre şehir mimari stilini belirler.
 */
export function getCityArchStyle(nationId: string, coreNationId?: string): CityArchStyle {
  const key = coreNationId || nationId;
  if (OTTOMAN_NATIONS.has(key) || nationId === 'ottoman') return 'osmanli';
  if (NORTH_NATIONS.has(key) || NORTH_NATIONS.has(nationId)) return 'kuzey';
  return 'bati';
}

/**
 * Seviye 1–7 şehir çizimi (Osmanlı / Batı Avrupa / Kuzey Avrupa + açık gri beton döşeme + liman).
 * Haritada terrain=false iken de sivri uçlu altıgene açık gri beton döşenir.
 * Seviye VII yalnızca görseldir; başkent statüsü vermez.
 */
export function drawCity(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  level: number,
  style: CityArchStyle = 'osmanli',
  port = false,
  time = 0,
  terrain = true
): void {
  const L = Math.max(1, Math.min(7, Math.round(level)));
  const east = style === 'osmanli';
  const north = style === 'kuzey';
  const small = r < 62;
  const pi = Math.PI;
  const t = time / 1000;
  const ink = '#433a34';
  const gold = '#f9c65d';
  const red = east ? '#bf3132' : north ? '#1f6097' : '#27598a';
  const roof = east
    ? ['#f08751', '#b04530', '#7e3629']
    : north
      ? ['#7298ad', '#3d5b76', '#253849']
      : ['#d26240', '#973f34', '#692f2b'];
  const tile = ['#6ac6bc', '#277e80', '#194a5a'];
  const stone = L > 5 ? ['#fff0c8', '#ccab81', '#8d6b56'] : ['#ebd8ad', '#b49c80', '#806954'];

  c.save();
  c.translate(cx, cy);
  c.scale(r / 150, r / 150);
  c.lineJoin = 'round';
  c.lineCap = 'round';

  let seed = 51;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const path = (a: number[]) => {
    c.beginPath();
    for (let i = 0; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]);
  };
  const line = (a: number[], color: string | CanvasGradient, w = 1) => {
    path(a);
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke();
  };
  const poly = (a: number[], color: string | CanvasGradient, edge = '', w = 0.8) => {
    path(a);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = w;
      c.stroke();
    }
  };
  const oval = (x: number, y: number, w: number, h: number, f: string | CanvasGradient) => {
    c.fillStyle = f;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, 2 * pi);
    c.fill();
  };
  const box = (x: number, y: number, w: number, h: number, f: string | CanvasGradient) => {
    c.fillStyle = f;
    c.fillRect(x, y, w, h);
  };
  const grad = (x: number, y: number, a: number, b: number, ...cols: string[]) => {
    const g = c.createLinearGradient(x, y, a, b);
    cols.forEach((v, i) => g.addColorStop(i / (cols.length - 1), v));
    return g;
  };
  const shadow = (x: number, y: number, w: number) => oval(x + w * 0.24, y, w, w * 0.26, '#2a271d47');
  const local = (x: number, y: number, k: number, fn: () => void) => {
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    fn();
    c.restore();
  };

  const hex = [-150, 0, -75, -75, 75, -75, 150, 0, 75, 75, -75, 75];
  const base = terrain ? hex : [0, -164, 142, -82, 142, 82, 0, 164, -142, 82, -142, -82];

  if (terrain) {
    oval(4, 20, 145, 81, '#0003');
    poly([-150, 0, 0, 54, 150, 0, 150, 10, 75, 88, -75, 88, -150, 10], port ? '#25485b' : '#777e84', '#172d31', 2);
    poly([-150, 0, -75, 75, -75, 87, -150, 10], '#9da2a6');
    poly([75, 75, 150, 0, 150, 10, 75, 87], port ? '#1d4654' : '#505961');
  }
  {
    const concrete = grad(-50, -76, 65, 85, '#eeeeeb', '#c7cace', '#abb1b7');
    poly(base, concrete, '#46525c', terrain ? 2 : 6);
    c.save();
    path(base);
    c.closePath();
    c.clip();
    const span = small ? 45 : 23;
    const depth = span * (terrain ? 0.5 : 0.75);
    let grain = 153;
    const noise = () => {
      grain = (grain * 16807) % 2147483647;
      return grain / 2147483647;
    };
    for (let j = -Math.ceil((terrain ? 76 : 165) / depth); j * depth <= (terrain ? 76 : 165); j++) {
      for (let i = -Math.ceil(155 / span) - 1; i * span < 150; i++) {
        const x = i * span + (j % 2 ? span * 0.5 : 0);
        const y = j * depth;
        box(x, y, span, depth, noise() < 0.5 ? '#ffffff16' : '#4655660b');
        line([x, y + depth, x, y, x + span, y], '#61697350', small ? 1.6 : 0.58);
        if (!small) line([x + 0.6, y + depth, x + 0.6, y + 0.6, x + span, y + 0.6], '#ffffff7a', 0.52);
      }
    }
    for (let j = 0; j < (small ? 30 : 620); j++) {
      const x = random() * 300 - 150;
      const y = random() * 150 - 75;
      oval(x, y, random() * 1.04 + 0.28, 0.18 + random() * 0.39, j % 2 ? '#ffffff66' : '#505c693c');
    }
    c.strokeStyle = '#f7f8f5';
    c.lineWidth = small ? 9 : 3;
    path(base);
    c.closePath();
    c.stroke();
    c.save();
    c.scale(0.96, 0.96);
    line([...base, ...base.slice(0, 2)], '#626e798a', small ? 2 : 0.85);
    c.restore();
    if (terrain && !north && L < 5) {
      for (const u of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const x = u * (62 + 9 * i);
          const y = 42 - 4 * i;
          poly([x, y, x + u * 7, y - 3, x + u * 22, y + 8, x + u * 15, y + 12], i === 1 ? '#b4b34f' : '#d8af4f', '#edda75');
          for (let z = 2; z < 7; z += 2) line([x + u * z, y - z * 0.4, x + u * (z + 15), y + 11 - z * 0.4], '#a2723c', 0.7);
        }
      }
    }
    const road = (a: number[], w: number) => {
      line(a, '#525b66a3', w + 2);
      line(a, '#a2a7ad', w);
      line(a, '#c3c6c8', w * 0.5);
    };
    road([-144, -14, -57, 3, -8, 9, 94, -4, 135, -24], 6);
    road([-12, terrain ? 86 : 165, 0, 59, 0, 17, -30, -18, 0, terrain ? -83 : -165], L > 4 ? 12 : 7);
    if (L > 2) oval(0, 3, 42 + L * 7, 19 + L * 5, '#9199a251');
    if (port) {
      const coast = [-120, 49, -52, 60, -21, 59, 19, 52, 58, 42, 100, 11, 101, -25, 128, -40];
      poly([...coast, 183, 0, 165, 180, -160, 180, -160, 50], grad(10, 40, 84, 84, '#52bbba', '#287fa0', '#15516a'));
      line(coast, '#d7edcf', 2);
      for (let i = 0; i < 65; i++) {
        const x = random() * 200 - 75;
        const y = 73 - random() * Math.max(5, x * 0.28);
        line([x, y, x + 4, y - 0.2], '#f1ffff80', 0.86);
      }
    }
    c.restore();
  }

  function tree(x: number, y: number, h: number, pine = false) {
    shadow(x, y, 4);
    box(x - 1, y - h * 0.5, 2, h * 0.5, '#67412a');
    if (pine) {
      poly([x, y - h, x - 4, y - 3, x + 4, y - 3], '#214a39');
      poly([x, y - h, x - 4, y - 3, x, y - 4], '#527945');
      if (north) poly([x, y - h, x - 3, y - h * 0.56, x, y - h * 0.65, x + 3, y - h * 0.56], '#fffef4');
    } else {
      oval(x, y - h * 0.58, h * 0.4, h * 0.51, '#315437');
      oval(x - 1, y - h * 0.68, h * 0.34, h * 0.39, '#608139');
      oval(x - h * 0.14, y - h * 0.83, h * 0.2, h * 0.19, '#99ac47');
    }
  }

  for (let j = 0; j < 32; j += small ? 3 : 1) {
    const a = (j * 2 * pi) / 32;
    const x = Math.cos(a) * 119;
    const y = Math.sin(a) * 58 - 6;
    if (Math.abs(x) < 18 || (port && (x > 91 || y > 40))) continue;
    tree(x, y, 9 + random() * 14, j % 3 === 0 || north);
  }

  function flag(x: number, y: number, h = 16) {
    line([x, y, x, y - h], ink, 1.15);
    oval(x, y - h - 1, 1.25, 1.25, gold);
    const f = Math.sin(t * 2.8 + x) * 1.2;
    poly([x, y - h, x + 7, y - h + 1, x + 15, y - h - 1 + f, x + 14, y - h + 7 + f, x + 7, y - h + 9, x, y - h + 7], red, ink, 0.36);
    if (east) {
      oval(x + 5, y - h + 4, 2.5, 2.5, '#fff9d9');
      oval(x + 6, y - h + 3.6, 2, 2, red);
      oval(x + 9, y - h + 4, 0.68, 0.68, '#fff');
    } else if (north) {
      line([x + 1, y - h + 4, x + 14, y - h + 3 + f], gold, 1.5);
      line([x + 5, y - h + 1, x + 5, y - h + 8], gold, 1.5);
    } else {
      box(x + 5, y - h + 1, 4, 7, '#fff3d8');
      poly([x + 9, y - h + 1, x + 15, y - h - 1 + f, x + 14, y - h + 7 + f, x + 9, y - h + 8], '#ca4136');
    }
  }

  function arch(x: number, y: number, w: number, h: number, col: string) {
    box(x - w / 2, y - h + w * 0.5, w, h - w * 0.5, col);
    oval(x, y - h + w * 0.5, w / 2, w * 0.49, col);
  }

  function house(x: number, y: number, k: number, type = 0) {
    local(x, y, k, () => {
      const h = type ? 19 : 13;
      const cr = type === 2 ? tile : roof;
      shadow(0, 0, 16);
      poly([-13, -h, 5, 3 - h, 5, 2, -13, -1], '#ffe5b3', ink);
      poly([5, 3 - h, 13, -h - 1, 13, -2, 5, 2], '#b27f59', ink);
      if (type) line([-13, -11, 5, -8, 13, -12], '#96653f', 1.5);
      box(7, -h - 8, 3, 8, '#9c543a');
      poly([-16, -h, -8, -h - 10, 11, -h - 7, 5, 4 - h], cr[0], ink);
      poly([5, 4 - h, 11, -h - 7, 16, -h - 2], cr[2], ink);
      poly([-16, -h, -5, -h - 7, 11, -h - 7, 5, 4 - h], cr[1]);
      line([-8, -h - 10, 11, -h - 7], cr[0], 1.6);
      arch(-3, 0.5, 4, 8, '#593c2b');
      box(-10, -9, 3, 3.7, '#36505a');
      box(1, -7, 2.5, 3.2, '#56382e');
      if (type) for (let i = -10; i < 3; i += 5) box(i, -h + 3 + (i + 10) * 0.14, 2.6, 4, '#325266');
      box(8, -9, 2.6, 4, '#4b3430');
    });
  }

  function dome(x: number, y: number, dr: number, royal = false) {
    const colors = royal ? ['#fff4ab', '#efb739', '#ae601f', '#643c29'] : ['#a9ede0', '#50b3a6', '#287480', '#163c50'];
    const shade = grad(x - dr, y, x + dr, y, ...colors);
    c.beginPath();
    c.moveTo(x - dr, y);
    c.bezierCurveTo(x - dr, y - dr * 0.68, x - dr * 0.36, y - dr * 0.88, x, y - dr * 1.08);
    c.bezierCurveTo(x + dr * 0.36, y - dr * 0.88, x + dr, y - dr * 0.68, x + dr, y);
    c.quadraticCurveTo(x, y + dr * 0.26, x - dr, y);
    c.fillStyle = shade;
    c.fill();
    c.strokeStyle = ink;
    c.lineWidth = 0.86;
    c.stroke();
    for (const a of [-0.68, -0.33, 0.33, 0.68]) {
      c.beginPath();
      c.moveTo(x, y - dr * 1.04);
      c.quadraticCurveTo(x + a * dr, y - dr * 0.67, x + a * dr, y + 1);
      c.strokeStyle = '#fff2bc66';
      c.lineWidth = 0.69;
      c.stroke();
    }
    line([x - dr, y, x, y + dr * 0.12, x + dr, y], gold, 1.6);
    line([x, y - dr, x, y - dr * 1.08 - 5], '#875122', 1.6);
    oval(x, y - dr * 1.08 - 4, 1.35, 1.5, gold);
  }

  function spire(x: number, y: number, h: number, slim = false) {
    const w = slim ? 3.5 : 6;
    shadow(x, y, w * 1.45);
    box(x - w, y - h, w * 2, h, grad(x - w, y, x + w, y, '#fff4d4', '#e3c48b', '#87715c'));
    for (let i = 0; i < (L > 5 ? 2 : 1); i++) {
      const yy = y - h + 7 + i * 13;
      box(x - w - 1.7, yy, w * 2 + 3.4, 3, '#947054');
      box(x - w - 2, yy, w * 2 + 4, 1.4, '#fff0be');
    }
    poly([x - w - 1, y - h, x, y - h - 15, x + w + 1, y - h], north ? '#294060' : '#174453', ink);
    poly([x - w - 1, y - h, x, y - h - 15, x, y - h], '#55a6a4');
    oval(x, y - h - 15, 1.2, 1.5, gold);
    arch(x, y - h + 6, 2, 5, '#244047');
  }

  function hall(x: number, y: number, k: number, royal = false) {
    local(x, y, k, () => {
      shadow(2, 0, 31);
      poly([-24, -31, 17, -31, 17, 1, -24, 1], stone[0], ink);
      poly([17, -31, 25, -36, 25, -4, 17, 1], stone[1], ink);
      box(-25, -33, 43, 4, stone[2]);
      box(-25, -21, 43, 2, stone[1]);
      for (let j = -20; j < 17; j += 7) {
        arch(j, -23, 3.2, 5, '#214857');
        arch(j, -3, 4.4, 12, '#52402d');
      }
      if (east) {
        dome(-2, -33, 21, royal);
        for (const side of [-1, 1]) {
          const xx = side * 22 - 2;
          box(xx - 8, -14, 16, 15, stone[0]);
          dome(xx, -14, 8);
          for (let j = -5; j < 7; j += 5) arch(xx + j, -1, 2.3, 8, '#3c5354');
        }
      } else {
        const rg = north ? roof : tile;
        poly([-28, -31, -15, -47, 17, -47, 28, -34, 18, -31], rg[1], ink);
        poly([-28, -31, -15, -47, 4, -47, -8, -31], rg[0], ink);
        box(-9, -53, 15, 30, stone[0]);
        arch(-1.5, -40, 6, 11, ink);
        poly([-12, -52, -2, -65, 9, -52], rg[2], ink);
        poly([-12, -52, -2, -65, -3, -52], rg[0]);
        if (royal) line([-10, -51, 8, -51], gold, 3);
        flag(-2, -65, 9);
      }
      box(-11, -19, 19, 20, stone[1]);
      arch(-1.5, 1, 12, 17, ink);
      arch(-1.5, 1, 9, 14, '#845033');
      poly([-14, -18, -2, -26, 11, -18], royal ? gold : tile[1], ink);
      box(-14, -18, 25, 1.4, gold);
      if (east && royal) {
        line([-2, -59, -2, -66], gold, 1.4);
        oval(-2, -66, 4, 4, gold);
        oval(-0.7, -67, 3.4, 3.4, '#215b63');
      }
    });
  }

  function mill(x: number, y: number) {
    local(x, y, 1, () => {
      poly([-9, 0, -5, -26, 6, -26, 9, 0], stone[0], ink);
      poly([-8, -25, 0, -36, 8, -25], roof[1], ink);
      arch(0, 0, 5, 9, ink);
      c.translate(-1, -21);
      c.rotate(t * 0.53 + 0.33);
      for (let i = 0; i < 4; i++) {
        c.rotate(pi / 2);
        box(-1, -15, 1.6, 15, ink);
        box(-4, -15, 3.3, 11, '#fff1bb');
        line([-4, -14, -4, -4], '#79583f', 0.7);
      }
      oval(0, 0, 2, 2, '#b06731');
    });
  }

  function wall(x1: number, y1: number, x2: number, y2: number, h: number) {
    poly([x1, y1, x2, y2, x2, y2 - h, x1, y1 - h], x2 > x1 && y2 > y1 ? stone[0] : stone[1], ink);
    line([x1, y1 - 2, x2, y2 - 2], stone[2], 3);
    line([x1, y1 - h, x2, y2 - h], '#fff1bf', 2);
    const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8);
    for (let j = 0; j < n; j++) {
      const x = x1 + ((x2 - x1) * j) / n;
      const y = y1 + ((y2 - y1) * j) / n;
      box(x - 2, y - h - 4, 4, 4, stone[0]);
      if (j % 2) box(x, y - h + 4, 1.6, 4, '#64523e');
    }
  }

  function tower(x: number, y: number, h: number, cap = false) {
    const w = h > 29 ? 9 : 7;
    shadow(x, y, w + 2);
    box(x - w, y - h, w * 2, h, grad(x - w, y, x + w, y, stone[1], stone[0], stone[1], stone[2]));
    oval(x, y, w, 2, stone[1]);
    arch(x, y - h + 13, 2.4, 6, ink);
    box(x - w - 1, y - h, w * 2 + 2, 4, stone[2]);
    box(x - w - 2, y - h, w * 2 + 4, 2, stone[0]);
    if (cap) {
      poly([x - w - 2, y - h, x, y - h - 15, x + w + 2, y - h], tile[2], ink);
      poly([x - w - 2, y - h, x, y - h - 15, x, y - h], tile[0]);
      oval(x, y - h - 15, 1.45, 1.45, gold);
    } else {
      for (let i = -1; i <= 1; i++) box(x + i * w - 2.1, y - h - 4, 4.2, 5, stone[0]);
    }
  }

  if (!east) {
    const snow = '#fffcf0';
    const chalk = '#ffe8b9';
    const dark = '#202e3c';
    const brass = '#e5aa42';
    const brick = '#a23e2b';
    const pine = '#266454';
    const copper = ['#89c6b1', '#388577', '#174b51'];
    const slate = ['#759cba', '#395976', '#1f324c'];
    const cut = (x: number, y: number, w: number, h: number, color: string | CanvasGradient) => {
      box(x - 0.5, y - 0.5, w + 1, h + 1, ink);
      box(x, y, w, h, color);
    };

    function glass(x: number, y: number, w = 3, h = 5) {
      if (small) {
        box(x, y, w, h, dark);
        return;
      }
      cut(x, y, w, h, grad(x, y, x, y + h, '#1a3241', '#5e8893'));
      line([x + w / 2, y, x + w / 2, y + h], chalk, 0.48);
      line([x, y + h * 0.43, x + w, y + h * 0.43], chalk, 0.45);
      box(x - 0.6, y + h, w + 1.2, 0.76, snow);
    }

    function clock(x: number, y: number, a: number) {
      oval(x, y, a + 1, a + 1, dark);
      oval(x, y, a, a, brass);
      oval(x, y, a * 0.82, a * 0.82, '#fff1c8');
      if (!small) {
        for (let j = 0; j < 12; j++) oval(x + Math.sin((j * pi) / 6) * a * 0.68, y + Math.cos((j * pi) / 6) * a * 0.68, 0.32, 0.32, dark);
      }
      line([x - a * 0.4, y - a * 0.3, x, y, x + a * 0.47, y - a * 0.42], dark, 1.12);
    }

    function turret(x: number, y: number, h: number, w: number, tip: number, metal = false) {
      const m = metal ? copper : slate;
      const top = y - h;
      shadow(x, y, w + 3);
      box(
        x - w,
        y - h,
        w * 2,
        h,
        grad(
          x - w,
          0,
          x + w,
          0,
          north ? '#73382d' : '#c49969',
          north ? '#d37248' : snow,
          north ? '#b24432' : '#efcc92',
          north ? '#562e2a' : '#946c4f'
        )
      );
      oval(x, y, w, 2, north ? '#8a4032' : '#c39c69');
      for (let i = 0; i < Math.floor(h / 13); i++) {
        arch(x - 0.5, top + 11 + i * 12, w * 0.42, 6.2, dark);
        if (!small) box(x - 1, top + 6 + i * 12, 0.6, 3.4, '#afc5cb');
      }
      box(x - w - 1, top, w * 2 + 2, 3, ink);
      box(x - w - 1, top, w * 2 + 2, 1.4, chalk);
      poly([x - w - 2, top, x, top - tip, x + w + 2, top], m[2], ink);
      poly([x - w - 2, top, x, top - tip, x + 2, top], m[1]);
      poly([x - w - 1, top, x, top - tip, x - 3, top], m[0]);
      if (north) line([x - w - 2, top, x, top - tip], snow, 1.4);
      line([x, top - tip, x, top - tip - 4], ink, 1);
      oval(x, top - tip - 3, 1.45, 1.45, gold);
    }

    function cottage(x: number, y: number, k: number, j: number, floors = 1) {
      local(x, y, k, () => {
        const h = 11 * floors + 4;
        const rise = north ? 14 : 9;
        const front = north ? [brick, '#e4ac48', '#b74b2b', '#57848a'][j % 4] : ['#ffe4ac', '#f4c78b', '#ffeacc', '#ebc89b'][j % 4];
        const edge = north ? snow : '#70422e';
        shadow(0, 0, 14);
        poly([-11, -h, 6, -h, 6, 1, -11, 1], front, ink);
        poly([6, -h, 14, -h - 5, 14, -4, 6, 1], north ? '#723d31' : '#ac7852', ink);
        poly([-11, -h, -2, -h - rise, 6, -h], front, ink);
        poly([-2, -h - rise, 7, -h - rise - 4, 16, -h - 5, 6, -h], north ? '#64758a' : roof[(j % 2) + 1], ink);
        box(7, -h - rise - 5, 3, 8, north ? '#8c3725' : '#8d5443');
        box(6, -h - rise - 6, 5, 2, edge);
        line([-12, -h, -2, -h - rise, 7, -h], edge, 1.8);
        if (north) {
          line([-2, -h - rise, 7, -h - rise - 4, 16, -h - 5], snow, 2.4);
          line([7, -h, 16, -h - 5], snow, 1.5);
        } else {
          line([-10, -h, -2, -h - 1, -2, -h - rise], edge, 1.15);
          line([-10, -h - 1, 6, -h - 1], edge, 1.4);
        }
        for (let f = 0; f < floors; f++) {
          const yy = -h + f * 11;
          line([-10, yy, 5, yy], edge, 1.1);
          glass(-9, yy + 2, 3.3, 5.2);
          glass(1, yy + 2, 3.3, 5.2);
          if (!north && floors > 1) line([-5, yy, -1, yy + 10, -5, yy + 10, 0, yy], edge, 0.92);
          box(9, yy, 2.3, 4.7, dark);
        }
        arch(-2, 1, 4.6, 9, '#573627');
        oval(-2, -h - 4, 1.6, 1.6, dark);
        if (north) line([-11, 1, -11, -h, 6, -h, 6, 1], snow, 0.88);
      });
    }

    function booth(x: number, y: number, color: string) {
      shadow(x, y, 10);
      box(x - 8, y - 12, 16, 12, '#77492f');
      box(x - 7, y - 8, 14, 5, '#352920');
      for (let j = 0; j < 5; j++) {
        const xx = x - 10 + j * 4;
        poly([xx + 2, y - 14, xx + 6, y - 14, xx + 4, y - 8, xx, y - 8], j % 2 ? snow : color);
        oval(xx + 2, y - 8, 2, 1.8, j % 2 ? snow : color);
        oval(xx + 2, y - 3, 1.3, 1.1, j % 2 ? '#9ab344' : '#ee9e42');
      }
    }

    function chateau(x: number, y: number, w: number, h: number, prestige: boolean) {
      const b = x - w / 2;
      const top = y - h;
      const m = prestige ? slate : roof;
      shadow(x, y, w * 0.58);
      cut(b, top, w, h, '#f4cb8c');
      poly([b + w, top, b + w + 7, top - 4, b + w + 7, y - 4, b + w, y], '#b18a63', ink);
      for (let i = 0; i < w - 4; i += 10) {
        box(b + i, top, 2.6, h, '#fff0ce');
        for (let j = 0; j < h - 8; j += 11) glass(b + i + 4, top + 4 + j, 3.8, 6);
      }
      for (let j = 0; j < h; j += 11) box(b - 1, top + j, w + 2, 1.6, stone[0]);
      poly([b - 3, top, b + 4, top - 14, b + w - 4, top - 14, b + w + 7, top - 4, b + w + 2, top], m[2], ink);
      poly([b - 3, top, b + 4, top - 14, b + w - 6, top - 14, b + w + 1, top], m[1]);
      line([b + 4, top - 14, b + w - 5, top - 14], m[0], 1.7);
      for (let xx = b + 7; xx < b + w - 3; xx += 11) {
        box(xx - 2, top - 7, 4.8, 6, chalk);
        box(xx - 0.9, top - 6, 2.6, 4, dark);
        poly([xx - 3, top - 7, xx, top - 10, xx + 4, top - 7], m[0], ink, 0.5);
      }
      if (prestige) line([b - 2, top, b + w, top], gold, 1.4);
    }

    function northernHall(x: number, y: number, k: number, royal: boolean) {
      local(x, y, k, () => {
        shadow(0, 0, 46);
        for (const side of [-1, 1]) {
          const a = side * 26;
          cut(a - 14, -34, 28, 34, brick);
          poly([a - 17, -34, a - 9, -49, a + 9, -49, a + 16, -34], copper[1], ink);
          line([a - 17, -34, a - 9, -49, a + 9, -49], snow, 1.7);
          for (let j = 0; j < 4; j++) {
            glass(a - 11 + j * 6, -29, 3, 7);
            arch(a - 9.5 + j * 6, -2, 4.5, 13, dark);
          }
          box(a - 14, -18, 28, 2, '#f5d199');
          if (royal) turret(side * 38, 1, 48, 6, 23, true);
        }
        cut(-14, -50, 28, 51, '#ad422d');
        for (let j = 0; j < 5; j++) {
          const w = 14 - j * 2.6;
          box(-w, -54 - 4 * j, w * 2, 5, '#ac432b');
          box(-w - 0.4, -54 - 4 * j, w * 2 + 0.8, 1.1, snow);
        }
        for (const a of [-11, 11]) box(a - 1, -48, 2, 49, chalk);
        arch(0, 1, 14, 23, '#fce5ae');
        arch(0, 1, 10, 21, '#3c3030');
        clock(0, -38, 7);
        box(-9, -26, 18, 1.5, gold);
        for (const a of [-5, 0, 5]) arch(a, -49, 2.6, 6, dark);
        if (royal) {
          box(-6, -78, 12, 18, '#195149');
          box(-8, -78, 16, 2, gold);
          for (const a of [-4, 0, 4]) arch(a, -66, 2, 7, '#071f29');
          poly([-9, -78, -5, -84, 0, -107, 5, -84, 9, -78], copper[2], ink);
          poly([-9, -78, 0, -107, 0, -78], copper[0]);
          oval(0, -89, 3.6, 3.1, brass);
          flag(0, -106, 10);
        } else {
          flag(0, -69, 13);
        }
      });
    }

    function westernHall() {
      const crown = L === 7;
      for (const side of [-1, 1]) {
        chateau(side * 43, -5, 38, crown ? 35 : 26, true);
        turret(side * 64, -3, crown ? 53 : 35, 8, crown ? 25 : 19);
        if (crown) flag(side * 64, -84, 13);
      }
      chateau(0, 3, 55, crown ? 53 : 42, true);
      if (crown) {
        box(-17, -76, 34, 17, '#edbb7d');
        for (let x = -13; x <= 13; x += 6.5) arch(x, -63, 3, 9, dark);
        dome(0, -76, 18, true);
        box(-4, -102, 8, 8, slate[1]);
        dome(0, -102, 5, true);
        for (const a of [-1, 1]) turret(27 * a, 5, 60, 6, 23);
      } else {
        turret(0, -33, 36, 9, 20);
        clock(0, -53, 5.5);
      }
      const h = crown ? 41 : 33;
      cut(-17, -h, 34, h + 5, '#ffedc7');
      arch(0, 4, 11, 21, '#674734');
      for (const a of [-14, -9, 9, 14]) {
        box(a - 1.7, -h, 3.5, h + 4, '#be955f');
        box(a - 1.6, -h, 2.2, h + 4, snow);
        box(a - 2.4, 1, 5, 3, '#ebcd96');
      }
      poly([-21, -h, 0, -h - 13, 21, -h], chalk, ink);
      line([-21, -h, 0, -h - 13, 21, -h], brass, 2);
      clock(0, -h + 7, 5.2);
      box(-19, 4, 38, 2, stone[1]);
      box(-21, 6, 42, 2, chalk);
    }

    function fountain(x: number, y: number) {
      oval(x, y, 14, 5, stone[2]);
      oval(x, y - 2, 14, 5, snow);
      oval(x, y - 2, 11, 3.6, '#458e9c');
      box(x - 1, y - 11, 2, 9, '#edcb8d');
      oval(x, y - 10, 6, 2, '#f6e4b8');
      oval(x, y - 11, 5, 1.5, '#6ebecd');
      oval(x, y - 15, 2, 2, gold);
      for (const side of [-1, 1]) {
        for (let j = 0; j < 5; j++) {
          const u = (t * 0.9 + 0.2 * j) % 1;
          oval(x + side * (4 + 4 * u), y - 11 + u * u * 9, 0.55, 0.88, '#d5ffff');
        }
      }
    }

    if (north && terrain) {
      const bank = [-122, 26, -65, 43, -21, 51, 44, 41, 91, 22, 133, -16];
      line(bank, '#43646a', 13);
      line(bank, '#478ba1', 10);
      line(
        bank.map((v, i) => (i % 2 ? v - 4 : v)),
        '#e9faff',
        1.6
      );
      for (let i = 0; i < 16; i++) {
        line([-91 + i * 11, 38 + Math.cos(i * 0.33 - 2.2) * 11, -87 + i * 11, 38 + Math.cos(i * 0.33 - 2.2) * 11], '#b7e1e477', 0.84);
      }
      for (let j = 0; j < 9; j++) line([-9, 39 + 2.6 * j, 10, 39 + 2.6 * j], j % 2 ? '#794e34' : '#b98053', 2.8);
      for (const a of [-10, 10]) {
        line([a, 36, a, 59], '#603d2f', 2.4);
        for (let j = 0; j < 4; j++) oval(a, 36 + j * 7, 1.4, 1.3, snow);
      }
    }
    if (L >= 4) {
      wall(-94, 0, -59, -35, 14);
      wall(-59, -35, 59, -35, 14);
      wall(59, -35, 94, 0, 14);
      for (const a of [-1, 1]) turret(a * 59, -35, L >= 6 ? 27 : 20, 6, north ? 23 : 14, north);
    }
    if (L > 1) {
      for (let j = 0; j < (small ? 2 : Math.min(11, L * 2 - 1)); j++) {
        const x = (j % 2 ? 1 : -1) * (18 + Math.floor(j / 2) * 12);
        cottage(x, -23 + Math.abs(x) * 0.17, 0.66 + random() * 0.24, j, L > 3 ? 2 : 1);
      }
    }
    if (L === 1) {
      cottage(-31, 2, 0.87, 1);
      cottage(0, 5, 1.2, 0);
      cottage(31, 13, 0.89, 2);
      tree(-19, 14, 18, north);
      tree(19, 6, 17, north);
      if (north) {
        for (let i = 0; i < 4; i++) oval(-28 + i * 4, 19, 3, 2, '#8c522d');
      } else {
        for (let i = 0; i < 3; i++) {
          oval(-51 + i * 6, 18, 4, 4, '#e9b752');
          oval(-51 + i * 6, 16, 3, 2, '#f9cf7d');
        }
      }
    }
    if (L === 2 || L === 3) {
      if (north) {
        cottage(-41, 0, 1.1, 2, 2);
        cottage(-64, 7, 0.94, 1);
        turret(29, -5, L === 3 ? 39 : 26, 6, 17, true);
      } else {
        mill(-59, -1);
        cottage(50, 5, 0.88, 0);
        cottage(-36, 4, 0.84, 2);
      }
      if (L === 2) {
        cottage(1, 5, 1.12, 1, 2);
        flag(3, -39, 13);
      } else if (north) {
        northernHall(0, 6, 0.63, false);
      } else {
        chateau(1, 2, 51, 24, false);
        turret(0, 0, 50, 9, 11);
        clock(0, -39, 6);
        flag(0, -63, 11);
      }
    }
    if (L === 4) {
      if (north) {
        northernHall(0, 1, 0.77, false);
        turret(-45, 1, 31, 7, 22, true);
      } else {
        chateau(0, 1, 53, 38, false);
        for (const a of [-1, 1]) turret(a * 23, 1, 51, 9, 21);
        flag(-23, -73, 15);
        arch(0, 1, 14, 22, dark);
      }
    }
    if (L === 5) {
      if (north) {
        northernHall(0, 2, 1, false);
        turret(43, -7, 38, 8, 26, true);
      } else {
        chateau(0, -4, 79, 31, false);
        for (const a of [-1, 1]) {
          turret(a * 20, 2, 57, 9, 34);
          box(a * 20 - 4, -51, 8, 12, slate[2]);
          arch(a * 20, -39, 3, 10, gold);
        }
        cut(-13, -42, 26, 45, chalk);
        poly([-14, -42, 0, -56, 14, -42], slate[1], ink);
        oval(0, -30, 9, 9, ink);
        oval(0, -30, 7, 7, '#3c7087');
        for (let i = 0; i < 8; i++) line([0, -30, 7 * Math.cos((i * pi) / 4), -30 + 7 * Math.sin((i * pi) / 4)], gold, 0.7);
        arch(0, 3, 12, 20, dark);
      }
    }
    if (L >= 6) {
      if (north) {
        for (const side of [-1, 1]) {
          turret(side * 56, -4, L === 7 ? 53 : 38, 9, 28, true);
          cottage(side * 45, 0, 0.89, 1, 3);
        }
        northernHall(0, 3, L === 7 ? 1 : 0.85, true);
      } else {
        westernHall();
      }
    }
    if (L >= 3) {
      for (const a of [-1, 1]) {
        cottage(a * (L > 5 ? 76 : 58), 15, 0.8, a < 0 ? 2 : 1, L >= 4 ? 2 : 1);
        if (L >= 4) cottage(a * 39, 21, 0.75, a < 0 ? 1 : 3, 2);
      }
    }
    if (L === 2 || L === 3) {
      booth(-24, 23, brick);
      booth(24, 23, pine);
      if (!north) fountain(0, 29);
    }
    if (L >= 4) {
      if (L >= 5 && !north) fountain(0, 24);
      for (const a of [-1, 1]) {
        if (north) cottage(a * 22, 24, 0.71, a < 0 ? 1 : 2, 2);
        else if (L === 7) {
          for (let j = 0; j < 3; j++) tree(a * (18 + 6 * j), 17 + j * 2, 13, true);
        } else booth(a * 22, 23, a < 0 ? pine : brick);
      }
      const y = north ? 38 : 54;
      const h = L > 5 ? 16 : 12;
      wall(-94, 1, -58, y - 11, h);
      wall(-58, y - 11, 0, y, h);
      wall(0, y, 58, y - 11, h);
      wall(58, y - 11, 94, 1, h);
      for (const a of [-1, 1]) {
        turret(a * 94, 0, h + 10, 7, 14, north);
        turret(a * 58, y - 11, h + 6, 6, 11, north);
        if (L >= 6) flag(a * 94, -h - 26, 13);
      }
      cut(-16, y - h - 6, 32, h + 7, north ? brick : chalk);
      arch(0, y + 1, 17, h + 3, dark);
      arch(0, y + 1, 13, h + 1, '#744127');
      box(-17, y - h - 7, 34, 2, brass);
      for (const a of [-1, 1]) turret(a * 14, y, h + 6, 5, 11, north);
      if (L === 7) flag(-14, y - h - 18, 14);
    }
    if (port) {
      local(103, 15, 0.83, () => {
        oval(0, 1, 9, 3, '#645343');
        poly([-6, 0, -4, -29, 4, -29, 6, 0], snow, ink);
        box(-5, -17, 10, 6, brick);
        box(-6, -32, 12, 5, dark);
        box(-3, -32, 6, 4, gold);
        poly([-7, -32, 0, -39, 7, -32], brick, ink);
        oval(0, -30, 2 + Math.sin(t * 3), 1.6, '#fff8c8');
      });
    }
  } else {
    const count = small ? Math.min(4, L) : [0, 0, 2, 4, 7, 10, 13, 16][L];
    if (L >= 4) {
      wall(-94, 2, -53, -33, 15);
      wall(-53, -33, 54, -33, 15);
      wall(54, -33, 94, 2, 15);
      for (const x of [-54, 54]) tower(x, -33, 25, L >= 6);
    }
    for (let i = 0; i < (small && L < 3 ? 0 : count); i++) {
      const x = (i % 2 ? 1 : -1) * (23 + (i % 6) * 9 + random() * 13);
      const y = -30 + Math.floor(i / 6) * 15;
      house(x, y, 0.68 + random() * 0.24, i % 3 === 0 ? 1 : 0);
    }
    if (L < 4) {
      house(-24, 0, 1.06);
      house(7, 8, 1.22, L > 1 ? 1 : 0);
      house(36, -6, 0.82);
      if (L === 1) {
        tree(-10, -7, 24);
        tree(29, 12, 17);
        flag(9, -22, 12);
      }
      if (L >= 2) {
        mill(-53, -8);
        house(56, 14, 0.85);
        house(-31, 22, 0.89);
        flag(5, -31, 14);
      }
      if (L === 3) {
        tower(22, -7, 49, true);
        flag(22, -71, 13);
        house(-66, 13, 0.87, 1);
        house(66, -9, 0.9, 1);
      }
    } else if (L === 4) {
      house(-36, -2, 1.2, 1);
      house(42, -2, 1.19, 1);
      tower(-10, 0, 57);
      tower(12, 2, 46, true);
      flag(-10, -62, 18);
    } else {
      if (L >= 6) {
        for (const a of [-1, 1]) {
          hall(a * 47, 1, 0.61);
          spire(a * 64, -6, L === 7 ? 73 : 57, east);
        }
      }
      if (L === 7) {
        spire(-33, -19, 89, east);
        spire(33, -19, 89, east);
      }
      hall(0, 1, L === 5 ? 0.91 : L === 6 ? 1.23 : east ? 1.52 : 1.43, L === 7);
      if (L === 5) flag(-23, -29, 19);
    }
    if (L >= 3 && (!small || L === 3)) {
      for (const a of [-1, 1]) {
        house(a * 48, 19, 0.84, L > 4 ? 1 : 0);
        house(a * 23, 26, 0.76, L > 4 ? 2 : 0);
        if (L > 4) {
          house(a * 70, 12, 0.8, 1);
          tree(a * 38, 26, 23, true);
        }
      }
    }
    if (L >= 4) {
      const h = L === 4 ? 11 : L === 5 ? 14 : 18;
      wall(-94, 2, -56, 39, h);
      wall(-56, 39, 0, 49, h);
      wall(0, 49, 56, 39, h);
      wall(56, 39, 94, 2, h);
      for (const a of [-1, 1]) {
        tower(a * 94, 2, h + 10, L > 5);
        tower(a * 56, 39, h + 9, L === 7);
        if (L > 5) flag(a * 94, -40, 15);
      }
      box(-16, 45 - h, 32, h + 6, stone[0]);
      arch(0, 52, 19, h + 4, stone[2]);
      arch(0, 52, 14, h + 1, '#3d3029');
      tower(-15, 50, h + 9, L >= 6);
      tower(15, 50, h + 9, L >= 6);
      if (L > 4) {
        poly([-12, 46 - h, 0, 38 - h, 12, 46 - h], tile[1], ink);
        oval(0, 43 - h, 2.2, 2.2, gold);
      }
    }
    if (L > 1 && L < 4) {
      for (const a of [-1, 1]) {
        box(a * 21 - 9, 24, 18, 10, '#a77340');
        for (let j = 0; j < 5; j++) box(a * 21 - 10 + j * 4, 20, 4, 7, j % 2 ? '#ffe8be' : '#c44030');
      }
    }
  }

  if (port) {
    line([28, 46, 60, 66, 86, 50], '#593923', 8);
    line([28, 45, 60, 65, 86, 49], '#bc8346', 6);
    for (let i = 0; i < 5; i++) box(33 + i * 6, 45 + i * 3.8, 2, 6, '#553725');
    for (let i = 0; i < (L >= 5 ? 2 : 1); i++) {
      local(34 + i * 55, 66 - i * 30, 1, () => {
        poly([-14, -4, 15, -6, 10, 0, -9, 1], '#542e20', ink);
        line([0, -5, 0, -26], ink, 1.6);
        poly([1, -24, 12, -9, 1, -8], '#fff0c8', ink);
        poly([-2, -21, -12, -8, -2, -7], '#edca89', ink);
      });
    }
  }
  c.restore();
}

interface CachedCityEntry {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
  w: number;
  h: number;
}

const mapCityCache = new Map<string, CachedCityEntry>();
const MAX_CACHE_ENTRIES = 260;

/**
 * Harita üzerindeki küçük şehir çizimlerini seviye, stil, liman ve ölçeğe göre önbelleğe alır
 * (haritada terrain=false; sivri uçlu beton altıgen doğrudan drawCity içinde çizilir).
 */
export function drawCachedMapCity(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  level: number,
  style: CityArchStyle,
  port: boolean
): void {
  const L = Math.max(1, Math.min(7, Math.round(level)));
  const qr = Math.max(10, Math.round(r));

  if (typeof document === 'undefined') {
    drawCity(ctx, cx, cy, r, L, style, port, 0, false);
    return;
  }

  const key = `${L}|${style}|${port ? 1 : 0}|${qr}`;
  let entry = mapCityCache.get(key);
  if (!entry) {
    if (mapCityCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = mapCityCache.keys().next().value;
      if (oldest !== undefined) mapCityCache.delete(oldest);
    }
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const padX = Math.ceil(qr * 1.15);
    const padTop = Math.ceil(qr * 1.2);
    const padBottom = Math.ceil(qr * 1.2);
    const w = padX * 2;
    const h = padTop + padBottom;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(w * dpr));
    canvas.height = Math.max(1, Math.ceil(h * dpr));
    const off = canvas.getContext('2d');
    if (off) {
      off.scale(dpr, dpr);
      drawCity(off, padX, padTop, qr, L, style, port, 0, false);
    }
    entry = { canvas, anchorX: padX, anchorY: padTop, w, h };
    mapCityCache.set(key, entry);
  }

  const scaleRatio = r / qr;
  ctx.drawImage(
    entry.canvas,
    cx - entry.anchorX * scaleRatio,
    cy - entry.anchorY * scaleRatio,
    entry.w * scaleRatio,
    entry.h * scaleRatio
  );
}
