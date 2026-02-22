import React from "react";
import { colorOf } from "./helpers";

const PRESETS = {
    twin: { w: 0.99, d: 1.90, h: 0.5 },
    full: { w: 1.37, d: 1.90, h: 0.55 },
    queen: { w: 1.52, d: 2.03, h: 0.6 },
    king: { w: 1.93, d: 2.03, h: 0.62 },
    daybed: { w: 0.99, d: 2.0, h: 0.55 },
    loft: { w: 0.99, d: 1.90, h: 1.6 },
    bunk: { w: 0.99, d: 1.90, h: 1.6 },
    mattress_floor: { w: 1.52, d: 2.03, h: 0.3 },
};

export function Bed({ variant = "queen", color }) {
    const dims = PRESETS[variant] || PRESETS.queen;
    const c = colorOf(color, "bed");
    const platformH = Math.max(0.08, dims.h * 0.2);
    const mattressH = dims.h - platformH;
    const isLoft = variant === "loft" || variant === "bunk";
    const hasHeadboard = variant !== "mattress_floor";

    return (
        <group>
            {/* Platform */}
            <mesh castShadow receiveShadow position={[0, platformH / 2, 0]}>
                <boxGeometry args={[dims.w, platformH, dims.d]} />
                <meshStandardMaterial color={0x8b7355} />
            </mesh>

            {/* Mattress */}
            <mesh castShadow receiveShadow position={[0, platformH + mattressH / 2, 0]}>
                <boxGeometry args={[dims.w, mattressH, dims.d]} />
                <meshStandardMaterial color={c} />
            </mesh>

            {/* Headboard */}
            {hasHeadboard && (
                <mesh castShadow receiveShadow position={[0, platformH + mattressH + 0.5 / 2, -dims.d / 2 + 0.06]}>
                    <boxGeometry args={[dims.w, 0.5, 0.12]} />
                    <meshStandardMaterial color={c} />
                </mesh>
            )}

            {/* Loft/bunk cue */}
            {isLoft && (
                <>
                    <mesh castShadow receiveShadow position={[0, dims.h + 0.8, 0]}>
                        <boxGeometry args={[dims.w, 0.25, dims.d * 0.9]} />
                        <meshStandardMaterial color={c} />
                    </mesh>
                    <mesh castShadow receiveShadow position={[0, dims.h + 1.0, -dims.d / 2 + 0.04]}>
                        <boxGeometry args={[dims.w, 0.2, 0.08]} />
                        <meshStandardMaterial color={c} />
                    </mesh>
                </>
            )}
        </group>
    );
}
