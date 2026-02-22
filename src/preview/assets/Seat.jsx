import React from "react";
import { colorOf } from "./helpers";

const PRESETS = {
    office: { w: 0.6, d: 0.6, h: 1.05 },
    accent: { w: 0.6, d: 0.65, h: 0.9 },
    dining: { w: 0.48, d: 0.52, h: 0.9 },
    stool: { w: 0.4, d: 0.4, h: 1.625 }, // 2.5x taller than before (0.65 -> 1.625)
    bench: { w: 1.1, d: 0.42, h: 0.45 },
    ottoman: { w: 0.6, d: 0.6, h: 0.42 },
};

export function Seat({ variant = "accent", color }) {
    const size = PRESETS[variant] || PRESETS.accent;
    const c = colorOf(color, "chair");
    const baseH = size.h * 0.45;
    const seatThick = Math.max(0.05, baseH * 0.2);
    const seatBottom = Math.max(0.05, baseH - seatThick / 2);
    const backH = variant === "stool" || variant === "ottoman" ? 0 : size.h - baseH;

    return (
        <group>
            {/* Seat */}
            <mesh castShadow receiveShadow position={[0, baseH, 0]}>
                <boxGeometry args={[size.w, seatThick, size.d]} />
                <meshStandardMaterial color={c} />
            </mesh>
            {/* Back */}
            {backH > 0 && (
                <mesh
                    castShadow
                    receiveShadow
                    position={[0, baseH + backH / 2, -size.d / 2 + 0.03]}
                >
                    <boxGeometry args={[size.w, backH, Math.max(0.05, size.d * 0.12)]} />
                    <meshStandardMaterial color={c} />
                </mesh>
            )}
            {/* Legs / supports */}
            {variant === "bench" || variant === "ottoman" ? (
                <>
                    <mesh castShadow receiveShadow position={[0, seatBottom / 2, -size.d * 0.25]}>
                        <boxGeometry args={[size.w, seatBottom, size.d * 0.25]} />
                        <meshStandardMaterial color={0x5a3e28} />
                    </mesh>
                    <mesh castShadow receiveShadow position={[0, seatBottom / 2, size.d * 0.25]}>
                        <boxGeometry args={[size.w, seatBottom, size.d * 0.25]} />
                        <meshStandardMaterial color={0x5a3e28} />
                    </mesh>
                </>
            ) : (
                [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => {
                    const legH = Math.max(0.05, seatBottom);
                    return (
                        <mesh
                            key={i}
                            castShadow
                            receiveShadow
                            position={[sx * (size.w / 2 - 0.05), legH / 2, sz * (size.d / 2 - 0.05)]}
                        >
                            <cylinderGeometry args={[0.03, 0.03, legH, 10]} />
                            <meshStandardMaterial color={0x5a3e28} />
                        </mesh>
                    );
                })
            )}
        </group>
    );
}
