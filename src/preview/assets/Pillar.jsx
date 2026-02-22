import React from "react";
import { colorOf } from "./helpers";

// Pillar: thick column from floor to ceiling (room height)
export function Pillar({ size, color, roomSize }) {
    const h = roomSize?.h ?? 3;
    // If size provided, use its w/d for diameter; else default 0.35m
    const diam = size?.w && size?.d ? Math.min(size.w, size.d) : 0.35;
    const radius = Math.max(0.08, diam / 2);
    const c = colorOf(color, "pillar");
    return (
        <mesh castShadow receiveShadow position={[0, h / 2, 0]}>
            <cylinderGeometry args={[radius, radius, h, 32]} />
            <meshStandardMaterial color={c} />
        </mesh>
    );
}
