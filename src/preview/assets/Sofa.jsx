import React from "react";
import { colorOf } from "./helpers";

const PRESETS = {
    loveseat: { w: 1.6, d: 0.9, h: 0.85 },
    sofa3: { w: 2.1, d: 0.95, h: 0.9 },
    sectionalL: { w: 2.6, d: 2.0, h: 0.9 },
    futon: { w: 1.9, d: 0.9, h: 0.8 },
};

export function Sofa({ variant = "sofa3", color }) {
    const dims = PRESETS[variant] || PRESETS.sofa3;
    const c = colorOf(color, "sofa");
    const seatH = dims.h * 0.45;
    const backH = dims.h - seatH;

    return (
        <group>
            {/* Seat/base */}
            <mesh castShadow receiveShadow position={[0, seatH / 2, 0]}>
                <boxGeometry args={[dims.w, seatH, dims.d]} />
                <meshStandardMaterial color={c} />
            </mesh>

            {/* Back */}
            <mesh castShadow receiveShadow position={[0, seatH + backH / 2, -dims.d / 2 + 0.06]}>
                <boxGeometry args={[dims.w, backH, 0.12]} />
                <meshStandardMaterial color={c} />
            </mesh>

            {/* Sectional chaise */}
            {variant === "sectionalL" && (
                <mesh castShadow receiveShadow position={[dims.w * 0.25, seatH / 2, dims.d * 0.25]}>
                    <boxGeometry args={[dims.w * 0.5, seatH, dims.d * 0.6]} />
                    <meshStandardMaterial color={c} />
                </mesh>
            )}
        </group>
    );
}
