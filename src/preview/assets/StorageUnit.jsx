import React from "react";
import { colorOf } from "./helpers";

const PRESETS = {
    dresser_low: { w: 1.2, d: 0.45, h: 0.85 },
    dresser_tall: { w: 1.0, d: 0.5, h: 1.4 },
    wardrobe: { w: 1.4, d: 0.6, h: 2.0 },
    closet_rack: { w: 1.2, d: 0.45, h: 1.6 },
    hamper: { w: 0.45, d: 0.45, h: 0.7 },
    bookshelf: { w: 0.9, d: 0.35, h: 1.8 },
    cube: { w: 0.8, d: 0.35, h: 0.8 },
    cabinet: { w: 1.0, d: 0.45, h: 0.9 },
    sideboard: { w: 1.5, d: 0.45, h: 0.85 },
    shoe_rack: { w: 0.8, d: 0.35, h: 0.6 },
};

export function StorageUnit({ variant = "dresser_low", color }) {
    const dims = PRESETS[variant] || PRESETS.dresser_low;
    const c = colorOf(color, "dresser");

    const extras = [];
    if (variant === "wardrobe") {
        extras.push(
            <mesh key="doors" castShadow receiveShadow position={[0, dims.h * 0.5, dims.d / 2 + 0.01]}>
                <boxGeometry args={[dims.w * 0.98, dims.h * 0.95, 0.02]} />
                <meshStandardMaterial color={0xf2f2f2} />
            </mesh>,
        );
    }
    if (variant === "hamper") {
        extras.push(
            <mesh key="lid" castShadow receiveShadow position={[0, dims.h, 0]}>
                <boxGeometry args={[dims.w * 0.9, 0.03, dims.d * 0.9]} />
                <meshStandardMaterial color={0xc2b8a3} />
            </mesh>,
        );
    }
    if (variant === "closet_rack") {
        extras.push(
            <mesh key="bar" castShadow receiveShadow position={[0, dims.h * 0.9, 0]}>
                <boxGeometry args={[dims.w * 0.9, 0.04, 0.04]} />
                <meshStandardMaterial color={0x888888} />
            </mesh>,
        );
    }

    return (
        <group>
            <mesh castShadow receiveShadow position={[0, dims.h / 2, 0]}>
                <boxGeometry args={[dims.w, dims.h, dims.d]} />
                <meshStandardMaterial color={c} />
            </mesh>
            {extras}
        </group>
    );
}
