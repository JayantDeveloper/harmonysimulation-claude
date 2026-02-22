import React from "react";
import { colorOf } from "./helpers";

const DEFAULT_SIZE = { w: 0.6, d: 0.6, h: 0.6 };

export function UnknownObstacle({ size = DEFAULT_SIZE, color, shape = "rect" }) {
    const c = colorOf(color, "unknown");
    if (shape === "round") {
        const radius = Math.min(size.w, size.d) / 2;
        return (
            <mesh castShadow receiveShadow position={[0, size.h / 2, 0]}>
                <cylinderGeometry args={[radius, radius, size.h, 24]} />
                <meshStandardMaterial color={c} />
            </mesh>
        );
    }
    return (
        <mesh castShadow receiveShadow position={[0, size.h / 2, 0]}>
            <boxGeometry args={[size.w, size.h, size.d]} />
            <meshStandardMaterial color={c} />
        </mesh>
    );
}
