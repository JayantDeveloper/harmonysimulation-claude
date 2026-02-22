// Lightweight harmony scorer and greedy optimizer for the R3F scene.
// Uses preset footprint sizes aligned with our asset variants.

const DEG2RAD = Math.PI / 180;

const PRESETS = {
    seat: {
        office: { w: 0.6, d: 0.6 },
        accent: { w: 0.6, d: 0.65 },
        dining: { w: 0.48, d: 0.52 },
        stool: { w: 0.4, d: 0.4 },
        bench: { w: 1.1, d: 0.42 },
        ottoman: { w: 0.6, d: 0.6 },
    },
    sofa: {
        loveseat: { w: 1.6, d: 0.9 },
        sofa3: { w: 2.1, d: 0.95 },
        sectionalL: { w: 2.6, d: 2.0 },
        futon: { w: 1.9, d: 0.9 },
    },
    bed: {
        twin: { w: 0.99, d: 1.9 },
        full: { w: 1.37, d: 1.9 },
        queen: { w: 1.52, d: 2.03 },
        king: { w: 1.93, d: 2.03 },
        daybed: { w: 0.99, d: 2.0 },
        loft: { w: 0.99, d: 1.9 },
        bunk: { w: 0.99, d: 1.9 },
        mattress_floor: { w: 1.52, d: 2.03 },
    },
    table: {
        desk: { w: 1.4, d: 0.7 },
        nightstand: { w: 0.55, d: 0.45 },
        vanity: { w: 1.0, d: 0.45 },
        coffee: { w: 1.0, d: 0.6 },
        side: { w: 0.5, d: 0.5 },
        dining: { w: 1.6, d: 0.9 },
        console: { w: 1.2, d: 0.35 },
        high: { w: 0.7, d: 0.7 },
    },
    storageunit: {
        dresser_low: { w: 1.2, d: 0.45 },
        dresser_tall: { w: 1.0, d: 0.5 },
        wardrobe: { w: 1.4, d: 0.6 },
        closet_rack: { w: 1.2, d: 0.45 },
        hamper: { w: 0.45, d: 0.45 },
        bookshelf: { w: 0.9, d: 0.35 },
        cube: { w: 0.8, d: 0.35 },
        cabinet: { w: 1.0, d: 0.45 },
        sideboard: { w: 1.5, d: 0.45 },
        shoe_rack: { w: 0.8, d: 0.35 },
    },
    pillar: {
        pillar: { w: 0.35, d: 0.35 },
    },
    unknownobstacle: {
        default: { w: 0.6, d: 0.6 },
    },
};

function dimsFor(item) {
    const t = item.type?.toLowerCase?.() || "unknownobstacle";
    const v = item.variant || "default";
    const family = PRESETS[t] || PRESETS.unknownobstacle;
    const dims = family[v] || family.default || { w: 0.6, d: 0.6 };
    const yaw = ((item.yaw_deg || 0) % 360 + 360) % 360;
    // If yaw is 90/270, swap to approximate rotated footprint
    if (Math.abs(((yaw + 45) % 180) - 90) < 1e-3) {
        return { w: dims.d, d: dims.w };
    }
    return dims;
}

function rectFromItem(item) {
    const dims = dimsFor(item);
    const yaw = ((item.yaw_deg || 0) % 360 + 360) % 360;
    return {
        cx: item.pos?.x || 0,
        cz: item.pos?.z || 0,
        w: dims.w,
        d: dims.d,
        yaw,
    };
}

function pointRectDist(px, pz, rect) {
    // Rotate point into rect local frame (assuming yaw multiples of 90)
    const rad = rect.yaw * DEG2RAD;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = px - rect.cx;
    const dz = pz - rect.cz;
    const lx = dx * cos + dz * sin;
    const lz = -dx * sin + dz * cos;
    const ax = Math.abs(lx) - rect.w / 2;
    const az = Math.abs(lz) - rect.d / 2;
    const ox = Math.max(ax, 0);
    const oz = Math.max(az, 0);
    if (ax <= 0 && az <= 0) return 0;
    return Math.hypot(ox, oz);
}

function rectArea(rect) {
    return rect.w * rect.d;
}

function rectIntersectionArea(a, b) {
    // Use axis-aligned approximation from swapped dims (valid for 0/90/180/270).
    const ax1 = a.cx - a.w / 2;
    const ax2 = a.cx + a.w / 2;
    const az1 = a.cz - a.d / 2;
    const az2 = a.cz + a.d / 2;
    const bx1 = b.cx - b.w / 2;
    const bx2 = b.cx + b.w / 2;
    const bz1 = b.cz - b.d / 2;
    const bz2 = b.cz + b.d / 2;
    const ix = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
    const iz = Math.max(0, Math.min(az2, bz2) - Math.max(az1, bz1));
    return ix * iz;
}

function clearance(a, b) {
    const dx = Math.abs(a.cx - b.cx) - (a.w + b.w) / 2;
    const dz = Math.abs(a.cz - b.cz) - (a.d + b.d) / 2;
    const cx = Math.max(0, dx);
    const cz = Math.max(0, dz);
    return Math.hypot(cx, cz);
}

function insideRoom(rect, room) {
    const x1 = rect.cx - rect.w / 2;
    const x2 = rect.cx + rect.w / 2;
    const z1 = rect.cz - rect.d / 2;
    const z2 = rect.cz + rect.d / 2;
    const ox = Math.max(0, -x1) + Math.max(0, x2 - room.w);
    const oz = Math.max(0, -z1) + Math.max(0, z2 - room.d);
    if (ox === 0 && oz === 0) return 0;
    // area outside approximation (over-estimate): overlap with outside box
    const overX = Math.max(0, -x1) + Math.max(0, x2 - room.w);
    const overZ = Math.max(0, -z1) + Math.max(0, z2 - room.d);
    return overX * rect.d + overZ * rect.w;
}

function unionArea(rects, room, step = 0.1) {
    let count = 0;
    let hit = 0;
    for (let x = step / 2; x <= room.w; x += step) {
        for (let z = step / 2; z <= room.d; z += step) {
            count++;
            for (const r of rects) {
                if (pointRectDist(x, z, r) === 0) {
                    hit++;
                    break;
                }
            }
        }
    }
    const cellArea = step * step;
    return hit * cellArea;
}

function clearScore(rects, room, step = 0.25) {
    const r = 0.3;
    const tau = 0.15;
    let sum = 0;
    let n = 0;
    for (let x = step / 2; x <= room.w; x += step) {
        for (let z = step / 2; z <= room.d; z += step) {
            n++;
            let dmin = Infinity;
            for (const rct of rects) {
                const d = pointRectDist(x, z, rct);
                if (d < dmin) dmin = d;
                if (dmin === 0) break;
            }
            const s = 1 / (1 + Math.exp(-(dmin - r) / tau));
            sum += s;
        }
    }
    return n ? sum / n : 1;
}

function buildGrid(room, rects, step = 0.25) {
    const cols = Math.ceil(room.w / step);
    const rows = Math.ceil(room.d / step);
    const grid = Array.from({ length: rows }, () => Array(cols).fill(0));
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const x = c * step + step / 2;
            const z = r * step + step / 2;
            for (const rect of rects) {
                if (pointRectDist(x, z, rect) === 0) {
                    grid[r][c] = 1; // blocked
                    break;
                }
            }
        }
    }
    return { grid, rows, cols, step };
}

function inBounds(r, c, rows, cols) {
    return r >= 0 && c >= 0 && r < rows && c < cols;
}

function shortestPath(gridObj, start, goal) {
    const { grid, rows, cols, step } = gridObj;
    const sr = Math.max(0, Math.min(rows - 1, Math.floor(start.z / step)));
    const sc = Math.max(0, Math.min(cols - 1, Math.floor(start.x / step)));
    const gr = Math.max(0, Math.min(rows - 1, Math.floor(goal.z / step)));
    const gc = Math.max(0, Math.min(cols - 1, Math.floor(goal.x / step)));
    if (grid[sr][sc] === 1 || grid[gr][gc] === 1) return null;
    const q = [[sr, sc]];
    const prev = Array.from({ length: rows }, () => Array(cols).fill(null));
    const deltas = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ];
    grid[sr][sc] = 2; // visited
    while (q.length) {
        const [r, c] = q.shift();
        if (r === gr && c === gc) break;
        for (const [dr, dc] of deltas) {
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc, rows, cols)) continue;
            if (grid[nr][nc] !== 0) continue;
            grid[nr][nc] = 2;
            prev[nr][nc] = [r, c];
            q.push([nr, nc]);
        }
    }
    if (!prev[gr][gc]) return null;
    const path = [];
    let cur = [gr, gc];
    while (cur) {
        const [r, c] = cur;
        path.push({ x: c * step + step / 2, z: r * step + step / 2 });
        cur = prev[r][c];
    }
    path.reverse();
    return path;
}

function pathMetrics(path, rects) {
    if (!path) return { length: Infinity, minClear: 0 };
    let length = 0;
    let minClear = Infinity;
    for (let i = 1; i < path.length; i++) {
        const dx = path[i].x - path[i - 1].x;
        const dz = path[i].z - path[i - 1].z;
        length += Math.hypot(dx, dz);
    }
    for (const p of path) {
        let dmin = Infinity;
        for (const rct of rects) {
            const d = pointRectDist(p.x, p.z, rct);
            if (d < dmin) dmin = d;
            if (dmin === 0) break;
        }
        if (dmin < minClear) minClear = dmin;
    }
    return { length, minClear: minClear === Infinity ? 0 : minClear };
}

function selectTargets(objects) {
    const isType = (t) => (o) => o.type?.toLowerCase() === t;
    const byVariant = (t, v) => (o) => o.type?.toLowerCase() === t && o.variant === v;
    const picks = [];
    const fns = [
        isType("bed"),
        byVariant("table", "desk"),
        byVariant("storageunit", "wardrobe"),
        isType("sofa"),
    ];
    for (const fn of fns) {
        const obj = objects.find(fn);
        if (obj) picks.push(obj);
    }
    return picks.slice(0, 4);
}

function computeHarmony(spec) {
    const room = spec.room;
    if (!room || !room.w || !room.d) return { H: 0, components: {} };
    const rects = (spec.objects || []).map(rectFromItem);
    const A = room.w * room.d;
    const U = unionArea(rects, room, 0.1);
    const Open = Math.max(0, Math.min(1, 1 - U / A));
    const Clear = clearScore(rects, room, 0.25);

    const doorX = spec.anchors?.door?.x ?? room.w / 2;
    const doorZ = spec.anchors?.door?.z ?? 0;
    const start = { x: doorX, z: doorZ + 0.05 };
    const baseGrid = buildGrid(room, rects, 0.25);
    const targets = selectTargets(spec.objects || []);
    const travScores = [];
    for (const t of targets) {
        const grid = {
            ...baseGrid,
            grid: baseGrid.grid.map((row) => row.slice()),
        };
        const path = shortestPath(grid, start, { x: t.pos.x, z: t.pos.z });
        const { length, minClear } = pathMetrics(path, rects);
        const straight = Math.hypot(t.pos.x - start.x, t.pos.z - start.z);
        const Et = length === Infinity ? 0 : straight / length;
        const Wnorm = Math.max(0, Math.min(1, minClear / 0.45));
        travScores.push(Et * Wnorm);
    }
    const Trav = travScores.length ? travScores.reduce((a, b) => a + b, 0) / travScores.length : 0.5;

    // Penalties
    let Aoverlap = 0;
    for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
            Aoverlap += rectIntersectionArea(rects[i], rects[j]);
        }
    }
    const Aoob = rects.reduce((s, r) => s + insideRoom(r, room), 0);
    const doorW = spec.anchors?.door?.w || 0.9;
    const D = {
        cx: doorX,
        cz: doorZ + 0.45,
        w: doorW,
        d: 0.9,
        yaw: 0,
    };
    const doorArea = D.w * D.d;
    let doorBlockedArea = 0;
    for (const r of rects) {
        doorBlockedArea += rectIntersectionArea(D, r);
    }
    const DoorBlocked = doorArea ? doorBlockedArea / doorArea : 0;

    const Pen = Math.max(
        0,
        Math.min(1, 5 * (Aoverlap / A) + 5 * (Aoob / A) + 3 * DoorBlocked),
    );

    // Cluster penalty: discourage very tight pairings (<0.25m clearance)
    let clusterAccum = 0;
    let pairCount = 0;
    for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
            const c = clearance(rects[i], rects[j]);
            if (c < 0.25) clusterAccum += (0.25 - c) / 0.25;
            pairCount++;
        }
    }
    const clusterPen = pairCount ? clusterAccum / pairCount : 0;

    const adjBonus = adjacencyBonus(rects, spec.objects || []);

    const PenTotal = Math.max(0, Math.min(1, Pen + 0.5 * clusterPen));
    const base = 0.4 * Open + 0.3 * Clear + 0.3 * Trav - PenTotal + adjBonus;
    const H = 100 * Math.max(0, Math.min(1, base));
    return { H, components: { Open, Clear, Trav, Pen: PenTotal, Adj: adjBonus } };
}

function cloneSpec(spec) {
    return JSON.parse(JSON.stringify(spec));
}

function candidatePositions(room, step = 0.4) {
    const spots = [];
    const inset = 0.2;
    // perimeter
    for (let x = inset; x <= room.w - inset; x += step) {
        spots.push({ x, z: inset });
        spots.push({ x, z: room.d - inset });
    }
    for (let z = inset; z <= room.d - inset; z += step) {
        spots.push({ x: inset, z });
        spots.push({ x: room.w - inset, z });
    }
    // interior grid
    for (let x = inset; x <= room.w - inset; x += step) {
        for (let z = inset; z <= room.d - inset; z += step) {
            spots.push({ x, z });
        }
    }
    // random jitters
    for (let i = 0; i < 12; i++) {
        spots.push({
            x: inset + Math.random() * (room.w - 2 * inset),
            z: inset + Math.random() * (room.d - 2 * inset),
        });
    }
    return spots;
}

function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function isCollision(rect, others) {
    for (const o of others) {
        if (rectIntersectionArea(rect, o) > 1e-4) return true;
        if (clearance(rect, o) < 0.12) return true; // keep small gap to avoid clustering/visual overlap
    }
    return false;
}

function adjacencyBonus(rects, objects) {
    const pairs = [];
    const t = (i) => objects[i]?.type?.toLowerCase?.();
    const v = (i) => objects[i]?.variant?.toLowerCase?.();

    const addPair = (i, j, thresh = 0.9, bonus = 0.02) => {
        const dist = Math.hypot(rects[i].cx - rects[j].cx, rects[i].cz - rects[j].cz);
        if (dist > 0 && dist <= thresh) pairs.push(bonus);
    };

    for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
            const ti = t(i);
            const tj = t(j);
            const vi = v(i);
            const vj = v(j);

            // Bed with nightstand or dresser
            if (ti === "bed" && tj === "table" && vj === "nightstand") addPair(i, j, 0.8, 0.03);
            if (tj === "bed" && ti === "table" && vi === "nightstand") addPair(i, j, 0.8, 0.03);
            if (ti === "bed" && tj === "storageunit" && ["dresser_low", "dresser_tall"].includes(vj))
                addPair(i, j, 1.2, 0.02);
            if (tj === "bed" && ti === "storageunit" && ["dresser_low", "dresser_tall"].includes(vi))
                addPair(i, j, 1.2, 0.02);

            // Sofa with ottoman or coffee/side table
            if (ti === "sofa" && tj === "seat" && vj === "ottoman") addPair(i, j, 0.9, 0.03);
            if (tj === "sofa" && ti === "seat" && vi === "ottoman") addPair(i, j, 0.9, 0.03);
            if (ti === "sofa" && tj === "table" && ["coffee", "side"].includes(vj)) addPair(i, j, 1.0, 0.025);
            if (tj === "sofa" && ti === "table" && ["coffee", "side"].includes(vi)) addPair(i, j, 1.0, 0.025);

            // Desk with chair
            if (ti === "table" && vi === "desk" && tj === "seat") addPair(i, j, 0.8, 0.03);
            if (tj === "table" && vj === "desk" && ti === "seat") addPair(i, j, 0.8, 0.03);
        }
    }

    const total = pairs.reduce((a, b) => a + b, 0);
    return Math.min(0.1, total); // cap bonus
}

function optimizeLayout(spec, passes = 6) {
    let bestSpec = cloneSpec(spec);
    const initialScore = computeHarmony(bestSpec).H;
    let bestScore = initialScore;

    for (let iter = 0; iter < passes; iter++) {
        const working = cloneSpec(bestSpec);
        const rects = working.objects.map(rectFromItem);
        const order = shuffle([...Array(rects.length).keys()]);
        let improved = false;

        for (const idx of order) {
            const obj = working.objects[idx];
            if (obj.type?.toLowerCase() === "pillar") continue; // leave structural pillars in place

            const candidates = [];
            const spots = candidatePositions(working.room, 0.4);
            const rotations = [0, 90, 180, 270];
            for (const spot of spots) {
                for (const yaw of rotations) {
                    candidates.push({ pos: spot, yaw_deg: yaw });
                }
            }

            let bestLocal = { delta: 0, spec: working, score: bestScore };
            for (const cand of candidates) {
                const testSpec = cloneSpec(working);
                testSpec.objects[idx].pos = { ...cand.pos };
                testSpec.objects[idx].yaw_deg = cand.yaw_deg;
                const rect = rectFromItem(testSpec.objects[idx]);
                const others = rects.filter((_, ridx) => ridx !== idx);
                if (
                    rect.cx - rect.w / 2 < 0 ||
                    rect.cz - rect.d / 2 < 0 ||
                    rect.cx + rect.w / 2 > working.room.w ||
                    rect.cz + rect.d / 2 > working.room.d
                )
                    continue;
                if (isCollision(rect, others)) continue;

                const score = computeHarmony(testSpec).H;
                const delta = score - bestScore;
                if (delta > bestLocal.delta + 1e-4) {
                    bestLocal = { delta, spec: testSpec, score };
                }
            }

            if (bestLocal.delta > 1e-4) {
                bestSpec = bestLocal.spec;
                bestScore = bestLocal.score;
                improved = true;
                break; // restart outer loop with new layout
            }
        }

        if (!improved) break; // no improvement this pass
    }

    return { spec: bestSpec, score: bestScore, improved: bestScore - initialScore, initialScore };
}

export { computeHarmony, optimizeLayout };
