// Harmony scorer and greedy optimizer for the R3F scene.
// Improved: wall anchoring, zone coherence, facing bonus, connected open region,
// corridor quality, adjacency reweight, BFS mutation fix, and heatmap support.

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

// ─── Footprint helpers ────────────────────────────────────────────────────────

function dimsFor(item) {
    const t = item.type?.toLowerCase?.() || "unknownobstacle";
    const v = item.variant || "default";
    const family = PRESETS[t] || PRESETS.unknownobstacle;
    const dims = family[v] || family.default || { w: 0.6, d: 0.6 };
    const yaw = ((item.yaw_deg || 0) % 360 + 360) % 360;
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

function rectArea(rect) {
    return rect.w * rect.d;
}

function pointRectDist(px, pz, rect) {
    const rad = rect.yaw * DEG2RAD;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = px - rect.cx;
    const dz = pz - rect.cz;
    const lx = dx * cos + dz * sin;
    const lz = -dx * sin + dz * cos;
    const ax = Math.abs(lx) - rect.w / 2;
    const az = Math.abs(lz) - rect.d / 2;
    if (ax <= 0 && az <= 0) return 0;
    return Math.hypot(Math.max(ax, 0), Math.max(az, 0));
}

function rectIntersectionArea(a, b) {
    const ax1 = a.cx - a.w / 2, ax2 = a.cx + a.w / 2;
    const az1 = a.cz - a.d / 2, az2 = a.cz + a.d / 2;
    const bx1 = b.cx - b.w / 2, bx2 = b.cx + b.w / 2;
    const bz1 = b.cz - b.d / 2, bz2 = b.cz + b.d / 2;
    const ix = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
    const iz = Math.max(0, Math.min(az2, bz2) - Math.max(az1, bz1));
    return ix * iz;
}

function clearance(a, b) {
    const dx = Math.abs(a.cx - b.cx) - (a.w + b.w) / 2;
    const dz = Math.abs(a.cz - b.cz) - (a.d + b.d) / 2;
    return Math.hypot(Math.max(0, dx), Math.max(0, dz));
}

function insideRoom(rect, room) {
    const x1 = rect.cx - rect.w / 2, x2 = rect.cx + rect.w / 2;
    const z1 = rect.cz - rect.d / 2, z2 = rect.cz + rect.d / 2;
    const overX = Math.max(0, -x1) + Math.max(0, x2 - room.w);
    const overZ = Math.max(0, -z1) + Math.max(0, z2 - room.d);
    if (overX === 0 && overZ === 0) return 0;
    return overX * rect.d + overZ * rect.w;
}

// ─── Grid + pathfinding ───────────────────────────────────────────────────────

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
                    grid[r][c] = 1;
                    break;
                }
            }
        }
    }
    return { grid, rows, cols, step };
}

function cloneGrid(gridObj) {
    return {
        ...gridObj,
        grid: gridObj.grid.map((row) => row.slice()),
    };
}

function inBounds(r, c, rows, cols) {
    return r >= 0 && c >= 0 && r < rows && c < cols;
}

// FIX: clones grid per call so BFS visited marks don't corrupt later calls.
function shortestPath(gridObj, start, goal) {
    const { rows, cols, step } = gridObj;
    const grid = gridObj.grid.map((row) => row.slice()); // fresh clone every time
    const sr = Math.max(0, Math.min(rows - 1, Math.floor(start.z / step)));
    const sc = Math.max(0, Math.min(cols - 1, Math.floor(start.x / step)));
    const gr = Math.max(0, Math.min(rows - 1, Math.floor(goal.z / step)));
    const gc = Math.max(0, Math.min(cols - 1, Math.floor(goal.x / step)));
    if (grid[sr][sc] === 1 || grid[gr][gc] === 1) return null;
    const q = [[sr, sc]];
    const prev = Array.from({ length: rows }, () => Array(cols).fill(null));
    const deltas = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    grid[sr][sc] = 2;
    while (q.length) {
        const [r, c] = q.shift();
        if (r === gr && c === gc) break;
        for (const [dr, dc] of deltas) {
            const nr = r + dr, nc = c + dc;
            if (!inBounds(nr, nc, rows, cols) || grid[nr][nc] !== 0) continue;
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
        length += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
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

// ─── NEW: Largest connected open region (flood fill) ────────────────────────
// Replaces naive Open = 1 - U/A. One big open zone beats scattered slivers.

function largestOpenRegion(gridObj) {
    const { rows, cols } = gridObj;
    const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
    const grid = gridObj.grid;
    let largest = 0;
    const totalOpen = grid.flat().filter((v) => v === 0).length;
    if (totalOpen === 0) return 0;

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (grid[r][c] !== 0 || visited[r][c]) continue;
            // BFS flood fill
            const q = [[r, c]];
            visited[r][c] = true;
            let size = 0;
            while (q.length) {
                const [cr, cc] = q.shift();
                size++;
                for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                    const nr = cr + dr, nc = cc + dc;
                    if (!inBounds(nr, nc, rows, cols) || visited[nr][nc] || grid[nr][nc] !== 0) continue;
                    visited[nr][nc] = true;
                    q.push([nr, nc]);
                }
            }
            if (size > largest) largest = size;
        }
    }
    // Score: what fraction of open cells belong to the largest region.
    // Fragmented layout → low score. One grand open zone → score near 1.
    return largest / totalOpen;
}

// ─── NEW: Wall-hug score ─────────────────────────────────────────────────────
// Large pieces (bed, sofa, storage) should anchor to walls, not float.

const WALL_HUG_TYPES = new Set(["bed", "sofa", "storageunit"]);
const WALL_HUG_VARIANTS = new Set(["dresser_low", "dresser_tall", "wardrobe", "sideboard", "cabinet"]);

function isLargeItem(obj) {
    const t = obj.type?.toLowerCase?.();
    if (WALL_HUG_TYPES.has(t)) return true;
    if (t === "table" && WALL_HUG_VARIANTS.has(obj.variant)) return true;
    return false;
}

function wallHugScore(rects, objects, room) {
    let total = 0, count = 0;
    for (let i = 0; i < objects.length; i++) {
        if (!isLargeItem(objects[i])) continue;
        const r = rects[i];
        const distToWall = Math.min(r.cx, room.w - r.cx, r.cz, room.d - r.cz);
        // Reward items whose edge is within 0.1m of a wall, decay over 1m
        const edgeDist = distToWall - Math.max(r.w, r.d) / 2;
        const score = Math.max(0, 1 - Math.max(0, edgeDist) / 1.0);
        total += score;
        count++;
    }
    return count ? total / count : 1.0;
}

// ─── NEW: Furniture facing score ─────────────────────────────────────────────
// Sofas should face inward (toward room center). Beds should face the door.
// Desks should face a wall (user looks at wall, not into open room).

function facingScore(rects, objects, room, anchors) {
    const cx = room.w / 2;
    const cz = room.d / 2;
    const doorZ = anchors?.door?.z ?? 0;
    const doorX = anchors?.door?.x ?? cx;

    let total = 0, count = 0;

    for (let i = 0; i < objects.length; i++) {
        const obj = objects[i];
        const t = obj.type?.toLowerCase?.();
        const v = obj.variant;
        const r = rects[i];
        const yaw = r.yaw * DEG2RAD;
        // "Forward" direction of the item (the face it opens/faces toward)
        const fwdX = Math.sin(yaw);
        const fwdZ = Math.cos(yaw);

        let score = 0.5; // neutral default

        if (t === "sofa") {
            // Should face toward room center
            const toCenterX = cx - r.cx;
            const toCenterZ = cz - r.cz;
            const len = Math.hypot(toCenterX, toCenterZ) || 1;
            const dot = (fwdX * toCenterX + fwdZ * toCenterZ) / len;
            score = (dot + 1) / 2; // remap [-1,1] → [0,1]
        } else if (t === "bed") {
            // Head of bed against wall; foot faces door direction
            const toDoorX = doorX - r.cx;
            const toDoorZ = doorZ - r.cz;
            const len = Math.hypot(toDoorX, toDoorZ) || 1;
            const dot = (fwdX * toDoorX + fwdZ * toDoorZ) / len;
            score = (dot + 1) / 2;
        } else if (t === "table" && v === "desk") {
            // Desk faces a wall (forward vector points toward nearest wall)
            const distN = r.cz;              // north wall
            const distS = room.d - r.cz;    // south wall
            const distW = r.cx;             // west wall
            const distE = room.w - r.cx;   // east wall
            const minDist = Math.min(distN, distS, distW, distE);
            let wallFwdX = 0, wallFwdZ = 0;
            if (minDist === distN) wallFwdZ = -1;
            else if (minDist === distS) wallFwdZ = 1;
            else if (minDist === distW) wallFwdX = -1;
            else wallFwdX = 1;
            const dot = fwdX * wallFwdX + fwdZ * wallFwdZ;
            score = (dot + 1) / 2;
        } else {
            continue; // skip neutral items
        }

        total += score;
        count++;
    }
    return count ? total / count : 1.0;
}

// ─── NEW: Zone coherence ─────────────────────────────────────────────────────
// Groups items by function zone (sleep / work / lounge / dining).
// Penalizes layouts where zones are spatially interleaved.

const ZONE_MAP = {
    bed: "sleep",
    sofa: "lounge",
};
const ZONE_VARIANT_MAP = {
    desk: "work",
    coffee: "lounge",
    ottoman: "lounge",
    dining: "dining",
    high: "dining",
};

function getZone(obj) {
    const t = obj.type?.toLowerCase?.();
    if (ZONE_MAP[t]) return ZONE_MAP[t];
    const v = obj.variant;
    if (ZONE_VARIANT_MAP[v]) return ZONE_VARIANT_MAP[v];
    if (t === "seat") {
        if (v === "dining") return "dining";
        if (v === "office") return "work";
    }
    return null;
}

function zoneCohereScore(rects, objects) {
    const zones = {};
    for (let i = 0; i < objects.length; i++) {
        const z = getZone(objects[i]);
        if (!z) continue;
        if (!zones[z]) zones[z] = [];
        zones[z].push(rects[i]);
    }

    const zoneKeys = Object.keys(zones).filter((k) => zones[k].length > 0);
    if (zoneKeys.length < 2) return 1.0; // nothing to compare

    // Centroid per zone
    const centroids = {};
    for (const k of zoneKeys) {
        const items = zones[k];
        centroids[k] = {
            x: items.reduce((s, r) => s + r.cx, 0) / items.length,
            z: items.reduce((s, r) => s + r.cz, 0) / items.length,
        };
    }

    // Intra-zone spread (want low) vs inter-zone distance (want high)
    let interTotal = 0, interCount = 0;
    for (let i = 0; i < zoneKeys.length; i++) {
        for (let j = i + 1; j < zoneKeys.length; j++) {
            const a = centroids[zoneKeys[i]], b = centroids[zoneKeys[j]];
            interTotal += Math.hypot(a.x - b.x, a.z - b.z);
            interCount++;
        }
    }
    const avgInter = interCount ? interTotal / interCount : 1;

    let intraTotal = 0, intraCount = 0;
    for (const k of zoneKeys) {
        const items = zones[k];
        const c = centroids[k];
        for (const r of items) {
            intraTotal += Math.hypot(r.cx - c.x, r.cz - c.z);
            intraCount++;
        }
    }
    const avgIntra = intraCount ? intraTotal / intraCount : 0;

    // Good layout: inter >> intra. Score collapses toward 0 if zones overlap.
    const ratio = avgInter / (avgIntra + avgInter + 0.01);
    return Math.max(0, Math.min(1, ratio * 1.8)); // scale so good layouts reach ~1
}

// ─── Corridor / traversal score ───────────────────────────────────────────────

function clearScore(rects, room, step = 0.25) {
    const r = 0.3;
    const tau = 0.15;
    let sum = 0, n = 0;
    for (let x = step / 2; x <= room.w; x += step) {
        for (let z = step / 2; z <= room.d; z += step) {
            n++;
            let dmin = Infinity;
            for (const rct of rects) {
                const d = pointRectDist(x, z, rct);
                if (d < dmin) dmin = d;
                if (dmin === 0) break;
            }
            sum += 1 / (1 + Math.exp(-(dmin - r) / tau));
        }
    }
    return n ? sum / n : 1;
}

function selectTargets(objects) {
    const isType = (t) => (o) => o.type?.toLowerCase() === t;
    const byVariant = (t, v) => (o) => o.type?.toLowerCase() === t && o.variant === v;
    const picks = [];
    for (const fn of [isType("bed"), byVariant("table", "desk"), byVariant("storageunit", "wardrobe"), isType("sofa")]) {
        const obj = objects.find(fn);
        if (obj) picks.push(obj);
    }
    return picks.slice(0, 4);
}

// ─── Adjacency bonus ─────────────────────────────────────────────────────────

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
            const ti = t(i), tj = t(j), vi = v(i), vj = v(j);
            if (ti === "bed" && tj === "table" && vj === "nightstand") addPair(i, j, 0.8, 0.05);
            if (tj === "bed" && ti === "table" && vi === "nightstand") addPair(i, j, 0.8, 0.05);
            if (ti === "bed" && tj === "storageunit" && ["dresser_low","dresser_tall"].includes(vj)) addPair(i, j, 1.2, 0.04);
            if (tj === "bed" && ti === "storageunit" && ["dresser_low","dresser_tall"].includes(vi)) addPair(i, j, 1.2, 0.04);
            if (ti === "sofa" && tj === "seat" && vj === "ottoman") addPair(i, j, 0.9, 0.05);
            if (tj === "sofa" && ti === "seat" && vi === "ottoman") addPair(i, j, 0.9, 0.05);
            if (ti === "sofa" && tj === "table" && ["coffee","side"].includes(vj)) addPair(i, j, 1.0, 0.04);
            if (tj === "sofa" && ti === "table" && ["coffee","side"].includes(vi)) addPair(i, j, 1.0, 0.04);
            if (ti === "table" && vi === "desk" && tj === "seat") addPair(i, j, 0.8, 0.05);
            if (tj === "table" && vj === "desk" && ti === "seat") addPair(i, j, 0.8, 0.05);
        }
    }

    return Math.min(0.15, pairs.reduce((a, b) => a + b, 0)); // raised cap from 0.1 → 0.15
}

// ─── Main scorer ──────────────────────────────────────────────────────────────

function computeHarmony(spec) {
    const room = spec.room;
    if (!room || !room.w || !room.d) return { H: 0, components: {} };

    const objects = spec.objects || [];
    const rects = objects.map(rectFromItem);
    const A = room.w * room.d;

    // Build grid once; all subsequent BFS clones it internally.
    const baseGrid = buildGrid(room, rects, 0.25);

    // 1. Open region quality (replaces naive 1 - U/A)
    const OpenRegion = largestOpenRegion(baseGrid);

    // 2. Circulation corridor quality
    const Clear = clearScore(rects, room, 0.25);

    // 3. Traversability to key furniture (BFS now clones grid per call — fixed)
    const doorX = spec.anchors?.door?.x ?? room.w / 2;
    const doorZ = spec.anchors?.door?.z ?? 0;
    const start = { x: doorX, z: doorZ + 0.05 };
    const targets = selectTargets(objects);
    const travScores = [];
    for (const tgt of targets) {
        const path = shortestPath(baseGrid, start, { x: tgt.pos.x, z: tgt.pos.z });
        const { length, minClear } = pathMetrics(path, rects);
        const straight = Math.hypot(tgt.pos.x - start.x, tgt.pos.z - start.z);
        const Et = length === Infinity ? 0 : straight / length;
        const Wnorm = Math.max(0, Math.min(1, minClear / 0.45));
        travScores.push(Et * Wnorm);
    }
    const Trav = travScores.length ? travScores.reduce((a, b) => a + b, 0) / travScores.length : 0.5;

    // 4. Wall hugging for large pieces
    const WallHug = wallHugScore(rects, objects, room);

    // 5. Furniture facing
    const Facing = facingScore(rects, objects, room, spec.anchors);

    // 6. Zone coherence
    const ZoneCohere = zoneCohereScore(rects, objects);

    // 7. Adjacency bonus (reweighted — cap raised to 0.15)
    const adjBonus = adjacencyBonus(rects, objects);

    // ── Penalties ──
    let Aoverlap = 0;
    for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
            Aoverlap += rectIntersectionArea(rects[i], rects[j]);
        }
    }
    const Aoob = rects.reduce((s, r) => s + insideRoom(r, room), 0);

    const doorW = spec.anchors?.door?.w || 0.9;
    const D = { cx: doorX, cz: doorZ + 0.45, w: doorW, d: 0.9, yaw: 0 };
    let doorBlockedArea = 0;
    for (const r of rects) doorBlockedArea += rectIntersectionArea(D, r);
    const DoorBlocked = (D.w * D.d) ? doorBlockedArea / (D.w * D.d) : 0;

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
    const Pen = Math.max(0, Math.min(1, 5 * (Aoverlap / A) + 5 * (Aoob / A) + 3 * DoorBlocked + 0.5 * clusterPen));

    // ── Final weighted score ──
    // Rebalanced: Open region and zone/facing get meaningful weight.
    const base =
        0.20 * OpenRegion +   // quality of negative space (not just quantity)
        0.15 * Clear +        // corridor passability
        0.15 * Trav +         // path efficiency to key items
        0.20 * WallHug +      // large pieces anchored to walls
        0.15 * Facing +       // furniture oriented correctly
        0.15 * ZoneCohere     // functional zones don't bleed together
        - Pen
        + adjBonus;           // bonus for good pairings (cap 0.15)

    const H = 100 * Math.max(0, Math.min(1, base));

    return {
        H,
        components: {
            OpenRegion,
            Clear,
            Trav,
            WallHug,
            Facing,
            ZoneCohere,
            Pen,
            Adj: adjBonus,
        },
    };
}

// ─── Heatmap generator ───────────────────────────────────────────────────────
// Returns per-cell severity (0 good → 1 bad) to visualize blockages/clearance.

function buildHeatmap(spec, step = 0.25) {
    if (!spec?.room) return null;
    const room = spec.room;
    const objects = spec.objects || [];
    const rects = objects.map(rectFromItem);
    const gridObj = buildGrid(room, rects, step);

    // Reachability from door
    const doorX = spec.anchors?.door?.x ?? room.w / 2;
    const doorZ = spec.anchors?.door?.z ?? 0;
    const startR = Math.max(0, Math.min(gridObj.rows - 1, Math.floor((doorZ + 0.05) / step)));
    const startC = Math.max(0, Math.min(gridObj.cols - 1, Math.floor(doorX / step)));
    const reach = Array.from({ length: gridObj.rows }, () => Array(gridObj.cols).fill(false));
    if (gridObj.grid[startR]?.[startC] === 0) {
        const q = [[startR, startC]];
        reach[startR][startC] = true;
        const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
        while (q.length) {
            const [r, c] = q.shift();
            for (const [dr, dc] of dirs) {
                const nr = r + dr, nc = c + dc;
                if (!inBounds(nr, nc, gridObj.rows, gridObj.cols)) continue;
                if (reach[nr][nc] || gridObj.grid[nr][nc] !== 0) continue;
                reach[nr][nc] = true;
                q.push([nr, nc]);
            }
        }
    }

    // Severity: occupancy=1; low clearance up to 1; unreachable open cells=0.7
    const cells = [];
    for (let r = 0; r < gridObj.rows; r++) {
        const row = [];
        for (let c = 0; c < gridObj.cols; c++) {
            const x = c * step + step / 2;
            const z = r * step + step / 2;
            if (gridObj.grid[r][c] === 1) {
                row.push({ v: 1, occupied: true, unreachable: false });
                continue;
            }
            let clearanceMin = Infinity;
            for (const rect of rects) {
                const d = pointRectDist(x, z, rect);
                if (d < clearanceMin) clearanceMin = d;
                if (clearanceMin === 0) break;
            }
            const clearancePenalty = Math.max(0, Math.min(1, (0.18 - clearanceMin) / 0.18));
            const unreachablePenalty = reach[r][c] ? 0 : 0.7;
            row.push({
                v: Math.max(clearancePenalty, unreachablePenalty),
                occupied: false,
                unreachable: !reach[r][c],
            });
        }
        cells.push(row);
    }

    return {
        cells,
        rows: gridObj.rows,
        cols: gridObj.cols,
        step,
        legend: [
            { color: "#10b981", label: "Clear" },
            { color: "#f59e0b", label: "Tight (<18cm)" },
            { color: "#ef4444", label: "Blocked/occupied" },
            { color: "#8b5cf6", label: "Unreachable from door" },
        ],
    };
}

// ─── Optimizer ───────────────────────────────────────────────────────────────
// FIX: candidate positions are now type-aware — large wall items only try
// wall-adjacent slots at wall-appropriate yaw values. Cuts search space ~4x
// and produces more realistic placements.

function cloneSpec(spec) {
    return JSON.parse(JSON.stringify(spec));
}

function wallCandidates(room, rect, step = 0.35) {
    const hw = rect.w / 2, hd = rect.d / 2;
    const inset = 0.05; // how close edge can be to wall
    const spots = [];

    // North wall (z = 0): face south (yaw 180)
    for (let x = hw + inset; x <= room.w - hw - inset; x += step) {
        spots.push({ pos: { x, z: hd + inset }, yaw_deg: 180 });
    }
    // South wall (z = room.d): face north (yaw 0)
    for (let x = hw + inset; x <= room.w - hw - inset; x += step) {
        spots.push({ pos: { x, z: room.d - hd - inset }, yaw_deg: 0 });
    }
    // West wall (x = 0): face east (yaw 90)
    for (let z = hd + inset; z <= room.d - hd - inset; z += step) {
        spots.push({ pos: { x: hw + inset, z }, yaw_deg: 90 });
    }
    // East wall (x = room.w): face west (yaw 270)
    for (let z = hd + inset; z <= room.d - hd - inset; z += step) {
        spots.push({ pos: { x: room.w - hw - inset, z }, yaw_deg: 270 });
    }
    return spots;
}

function interiorCandidates(room, step = 0.4) {
    const spots = [];
    const inset = 0.2;
    const rotations = [0, 90, 180, 270];
    for (let x = inset; x <= room.w - inset; x += step) {
        for (let z = inset; z <= room.d - inset; z += step) {
            for (const yaw_deg of rotations) {
                spots.push({ pos: { x, z }, yaw_deg });
            }
        }
    }
    for (let i = 0; i < 12; i++) {
        spots.push({
            pos: {
                x: inset + Math.random() * (room.w - 2 * inset),
                z: inset + Math.random() * (room.d - 2 * inset),
            },
            yaw_deg: rotations[Math.floor(Math.random() * 4)],
        });
    }
    return spots;
}

function candidatesFor(obj, room) {
    if (isLargeItem(obj)) {
        const dims = dimsFor(obj);
        return wallCandidates(room, dims);
    }
    return interiorCandidates(room);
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
        if (clearance(rect, o) < 0.12) return true;
    }
    return false;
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
            if (obj.type?.toLowerCase() === "pillar") continue;

            const candidates = candidatesFor(obj, working.room);
            let bestLocal = { delta: 0, spec: working, score: bestScore };

            for (const cand of candidates) {
                const testSpec = cloneSpec(working);
                testSpec.objects[idx].pos = { ...cand.pos };
                testSpec.objects[idx].yaw_deg = cand.yaw_deg;
                const rect = rectFromItem(testSpec.objects[idx]);

                // Bounds check
                if (
                    rect.cx - rect.w / 2 < 0 ||
                    rect.cz - rect.d / 2 < 0 ||
                    rect.cx + rect.w / 2 > working.room.w ||
                    rect.cz + rect.d / 2 > working.room.d
                ) continue;

                const others = rects.filter((_, ridx) => ridx !== idx);
                if (isCollision(rect, others)) continue;

                const score = computeHarmony(testSpec).H;
                if (score - bestScore > bestLocal.delta + 1e-4) {
                    bestLocal = { delta: score - bestScore, spec: testSpec, score };
                }
            }

            if (bestLocal.delta > 1e-4) {
                bestSpec = bestLocal.spec;
                bestScore = bestLocal.score;
                improved = true;
                break;
            }
        }

        if (!improved) break;
    }

    return { spec: bestSpec, score: bestScore, improved: bestScore - initialScore, initialScore };
}

export { computeHarmony, optimizeLayout, buildHeatmap };
