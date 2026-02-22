import { useEffect, useMemo, useRef } from "react";

function valueColor(cell) {
    if (cell.occupied) return "#ef4444"; // red
    if (cell.unreachable) return "#8b5cf6"; // purple
    const v = Math.max(0, Math.min(1, cell.v));
    const hue = 120 - 120 * v; // 120=green, 0=red
    return `hsl(${hue}, 85%, 52%)`;
}

export function HeatmapOverlay({ heatmap }) {
    const canvasRef = useRef(null);
    const { cells, rows, cols, legend } = heatmap || {};
    const scale = useMemo(() => {
        if (!rows || !cols) return 6;
        const target = 220;
        return Math.max(4, Math.min(12, Math.floor(target / Math.max(rows, cols))));
    }, [rows, cols]);

    useEffect(() => {
        if (!heatmap || !canvasRef.current) return;
        const ctx = canvasRef.current.getContext("2d");
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const cell = cells[r][c];
                ctx.fillStyle = valueColor(cell);
                ctx.fillRect(c * scale, r * scale, scale, scale);
            }
        }
    }, [heatmap, rows, cols, scale, cells]);

    if (!heatmap) return null;

    return (
        <div className="flex flex-col gap-2 text-[11px] text-slate-700">
            <div className="flex items-center justify-between gap-3">
                <span className="font-semibold">Harmony heatmap</span>
                <span className="text-slate-500">Back wall = top</span>
            </div>
            <canvas
                ref={canvasRef}
                width={cols * scale}
                height={rows * scale}
                className="rounded border border-slate-200"
            />
            <div className="flex items-center gap-3 flex-wrap">
                {(legend && legend.length
                    ? legend
                    : [
                          { color: "#ef4444", label: "Occupied" },
                          { color: "#f59e0b", label: "Tight" },
                          { color: "#10b981", label: "Clear" },
                          { color: "#8b5cf6", label: "Unreachable" },
                      ]
                ).map((item) => (
                    <LegendSwatch key={item.label} color={item.color} label={item.label} />
                ))}
            </div>
        </div>
    );
}

function LegendSwatch({ color, label }) {
    return (
        <div className="flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded-sm border border-slate-300" style={{ backgroundColor: color }} />
            <span>{label}</span>
        </div>
    );
}
