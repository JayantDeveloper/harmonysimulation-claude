import React from "react";
import { colorOf } from "./helpers";

const PRESETS = {
    desk: { w: 1.4, d: 0.7, h: 0.75 },
    nightstand: { w: 0.55, d: 0.45, h: 0.55 },
    vanity: { w: 1.0, d: 0.45, h: 0.78 },
    coffee: { w: 1.0, d: 0.6, h: 0.42 },
    side: { w: 0.5, d: 0.5, h: 0.55 },
    dining: { w: 1.6, d: 0.9, h: 0.75 },
    console: { w: 1.2, d: 0.35, h: 0.85 },
    high: { w: 0.7, d: 0.7, h: 1.75 },
};

export function Table({ variant = "side", color }) {
    const dims = PRESETS[variant] || PRESETS.side;
    const c = colorOf(color, variant === "desk" ? "desk" : "table");
    const topThick = 0.06;
    const topY = variant === "coffee" ? dims.h * 0.5 : dims.h * 0.9;
    const legH = Math.max(0.05, topY - topThick / 2);

    return (
        <group>
            <mesh castShadow receiveShadow position={[0, topY, 0]}>
                <boxGeometry args={[dims.w, topThick, dims.d]} />
                <meshStandardMaterial color={c} />
            </mesh>
            {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
                <mesh
                    key={i}
                    castShadow
                    receiveShadow
                    position={[sx * (dims.w / 2 - 0.05), legH / 2, sz * (dims.d / 2 - 0.05)]}
                >
                    <cylinderGeometry args={[0.035, 0.035, legH, 10]} />
                    <meshStandardMaterial color={0x6b4b2d} />
                </mesh>
            ))}
            {(variant === "nightstand" || variant === "console") && (
                <mesh castShadow receiveShadow position={[0, legH * 0.35, 0]}>
                    <boxGeometry args={[dims.w * 0.8, 0.04, dims.d * 0.8]} />
                    <meshStandardMaterial color={c} />
                </mesh>
            )}
        </group>
    );
}
