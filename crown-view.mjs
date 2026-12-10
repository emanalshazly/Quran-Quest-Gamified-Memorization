const WIDTH = 1000;
const HEIGHT = 520;
const EDGE_INSET = 13;
const MAX_GEMS = 100_000;
const GEM_COLORS = ['#665875', '#806547', '#ffd985', '#8ee9d7'];

const crownBody = [
  [82, 116], [251, 214], [295, 121], [421, 206], [500, 43],
  [579, 206], [705, 121], [749, 214], [918, 116], [828, 407], [172, 407],
];
const emptyLayout = Object.freeze([]);
let layoutTotal;
let layout = emptyLayout;
let spacing = 0;

function insideCrown(x, y) {
  let inside = false;
  for (let i = 0, previous = crownBody.length - 1; i < crownBody.length; previous = i++) {
    const [ax, ay] = crownBody[previous];
    const [bx, by] = crownBody[i];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) {
      inside = !inside;
    }

    const dx = bx - ax;
    const dy = by - ay;
    const fraction = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
    const nearest = Math.max(0, Math.min(1, fraction));
    if ((x - ax - nearest * dx) ** 2 + (y - ay - nearest * dy) ** 2 < EDGE_INSET ** 2) {
      return false;
    }
  }
  return inside;
}

function buildGrid(distance) {
  const rowHeight = Math.sqrt(3) * distance / 2;
  const points = [];
  let row = 0;
  for (let y = 393; y >= 56; y -= rowHeight) {
    const offset = row % 2 * distance / 2;
    for (let x = 904 - offset; x >= 96; x -= distance) {
      if (insideCrown(x, y)) {
        points.push({ x: x / WIDTH, y: y / HEIGHT });
      }
    }
    row += 1;
  }
  return points;
}

/** Stable, inset positions in Quran order, starting at the base from right to left. */
export function getCrownLayout(total) {
  if (!Number.isSafeInteger(total) || total < 1 || total > MAX_GEMS) return emptyLayout;
  if (layoutTotal === total) return layout;

  let distance = Math.sqrt(225_000 / total);
  let grid = buildGrid(distance);
  while (grid.length < total) {
    distance *= 0.93;
    grid = buildGrid(distance);
  }

  // Select at regular intervals to keep the whole shape populated at any count.
  layout = Object.freeze(Array.from({ length: total }, (_, index) => (
    Object.freeze(grid[Math.floor((index + 0.5) * grid.length / total)])
  )));
  layoutTotal = total;
  spacing = distance;
  return layout;
}

function polygon(ctx, vertices) {
  ctx.beginPath();
  ctx.moveTo(...vertices[0]);
  for (const vertex of vertices.slice(1)) ctx.lineTo(...vertex);
  ctx.closePath();
}

function gradient(ctx, x1, y1, x2, y2, stops) {
  const paint = ctx.createLinearGradient(x1, y1, x2, y2);
  for (const [offset, color] of stops) paint.addColorStop(offset, color);
  return paint;
}

function diamond(ctx, x, y, radius) {
  const halfWidth = radius * 0.83;
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x + halfWidth, y);
  ctx.lineTo(x, y + radius);
  ctx.lineTo(x - halfWidth, y);
  ctx.closePath();
}

function drawFrame(ctx) {
  const glow = ctx.createRadialGradient(500, 348, 155, 500, 348, 480);
  glow.addColorStop(0, '#db9e5154');
  glow.addColorStop(1, '#db9e5100');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  polygon(ctx, crownBody);
  ctx.fillStyle = gradient(ctx, 310, 50, 695, 430, [
    [0, '#514477'], [0.51, '#392d59'], [1, '#2b2344'],
  ]);
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#89542c';
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = gradient(ctx, 120, 66, 888, 365, [
    [0, '#c8863f'], [0.31, '#ffe4a5'], [0.66, '#f4c375'], [1, '#b6773d'],
  ]);
  ctx.lineWidth = 6;
  ctx.stroke();

  const band = [[162, 401], [838, 401], [824, 446], [802, 459], [198, 459], [176, 446]];
  polygon(ctx, band);
  ctx.fillStyle = gradient(ctx, 0, 401, 0, 459, [
    [0, '#fcd99a'], [0.23, '#bd8244'], [0.57, '#976036'], [0.8, '#d6a368'], [1, '#f5cea1'],
  ]);
  ctx.fill();
  ctx.strokeStyle = '#91592f';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(188, 426);
  ctx.lineTo(812, 426);
  ctx.strokeStyle = '#f5ce8a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(209, 441);
  ctx.lineTo(791, 441);
  ctx.strokeStyle = '#e1b784';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawGems(ctx, points, filled, latest) {
  const radius = Math.min(spacing * 0.31, 7);
  const groups = GEM_COLORS.map(() => []);
  points.forEach((point, index) => {
    const color = filled?.has(index) ? (index % 7 < 2 ? 3 : 2) : (index % 6 === 0 ? 1 : 0);
    groups[color].push(point);
  });
  groups.forEach((group, index) => {
    if (group.length === 0) return;
    ctx.beginPath();
    for (const { x, y } of group) diamond(ctx, x * WIDTH, y * HEIGHT, radius);
    ctx.fillStyle = GEM_COLORS[index];
    ctx.fill();
  });

  if (Number.isInteger(latest) && points[latest] && filled?.has(latest)) {
    const x = points[latest].x * WIDTH;
    const y = points[latest].y * HEIGHT;
    const halo = ctx.createRadialGradient(x, y, 2, x, y, 24);
    halo.addColorStop(0, '#fff6bd');
    halo.addColorStop(0.37, '#ffce7399');
    halo.addColorStop(1, '#ffcf7300');
    ctx.fillStyle = halo;
    ctx.fillRect(x - 24, y - 24, 48, 48);
    ctx.beginPath();
    diamond(ctx, x, y, Math.max(6, radius * 2.3));
    ctx.fillStyle = '#fff3ba';
    ctx.fill();
    ctx.strokeStyle = '#72e9d4';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
}

/** Draw a static crown from zero-based verse indices. Call again after a resize. */
export function renderCrown(canvas, { total, filled = new Set(), latest = null } = {}) {
  if (typeof canvas?.getContext !== 'function') return;
  const width = canvas.clientWidth ?? canvas.width;
  const height = canvas.clientHeight ?? canvas.height;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const deviceRatio = canvas.ownerDocument?.defaultView?.devicePixelRatio;
  const dpr = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  const pixelWidth = Math.max(1, Math.round(width * dpr));
  const pixelHeight = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  const dots = getCrownLayout(total);
  const scale = Math.min(pixelWidth / WIDTH, pixelHeight / HEIGHT);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, pixelWidth, pixelHeight);
  ctx.setTransform(scale, 0, 0, scale, (pixelWidth - WIDTH * scale) / 2, (pixelHeight - HEIGHT * scale) / 2);
  drawFrame(ctx);
  if (dots.length) drawGems(ctx, dots, typeof filled?.has === 'function' ? filled : null, latest);
  ctx.restore();
}
