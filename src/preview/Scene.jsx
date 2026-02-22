import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Seat, Sofa, Bed, Table, StorageUnit, UnknownObstacle, Pillar, palette } from "./assets";
import { Color, Box3, Sphere, Vector3 } from "three";

const assetMap = {
    seat: Seat,
    chair: Seat,
    sofa: Sofa,
    bed: Bed,
    table: Table,
    desk: Table,
    nightstand: Table,
    vanity: Table,
    storageunit: StorageUnit,
    storageUnit: StorageUnit,
    dresser: StorageUnit,
    shelf: StorageUnit,
    wardrobe: StorageUnit,
    rug: UnknownObstacle,
    pillar: Pillar,
    unknown: UnknownObstacle,
    unknownobstacle: UnknownObstacle,
};

const Floor = ({ room }) => {
    const color = room?.floorColor ? new Color(room.floorColor) : new Color(0xe5e9f1);
    return (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[room.w / 2, 0, room.d / 2]} receiveShadow>
            <planeGeometry args={[room.w, room.d]} />
            <meshStandardMaterial color={color} />
        </mesh>
    );
};

const Walls = ({ room, anchors }) => {
    const backColor = new Color(0xf0ebe3);
    const wall = (w, h, color) => (
        <mesh receiveShadow castShadow>
            <planeGeometry args={[w, h]} />
            <meshStandardMaterial color={color} side={2} />
        </mesh>
    );
    const hasLeft = anchors?.door?.wall === "left" || anchors?.pillar?.wall === "left";
    const hasRight = anchors?.door?.wall === "right" || anchors?.pillar?.wall === "right";
    return (
        <>
            <group position={[room.w / 2, room.h / 2, 0]}>{wall(room.w, room.h, backColor)}</group>
            {hasLeft && (
                <group position={[0, room.h / 2, room.d / 2]} rotation={[0, Math.PI / 2, 0]}>
                    {wall(room.d, room.h, backColor)}
                </group>
            )}
            {hasRight && (
                <group position={[room.w, room.h / 2, room.d / 2]} rotation={[0, -Math.PI / 2, 0]}>
                    {wall(room.d, room.h, backColor)}
                </group>
            )}
        </>
    );
};

const Anchors = ({ anchors, room }) => {
    if (!anchors) return null;
    const items = Object.entries(anchors).filter(([, v]) => v);
    return items.map(([key, a], i) => {
        const w = a.w || 1;
        const isDoor = key === "door";
        const h = isDoor ? 2.0 : 1.2;
        const t = 0.06;
        const color = isDoor ? 0x22c55e : 0x38bdf8;
        let pos = [room.w / 2, h / 2, 0.03];
        let rot = [0, 0, 0];
        if (a.wall === "front") pos = [room.w / 2, h / 2, room.d - 0.03];
        else if (a.wall === "left") {
            pos = [0.03, h / 2, a.z || room.d / 2];
            rot = [0, Math.PI / 2, 0];
        } else if (a.wall === "right") {
            pos = [room.w - 0.03, h / 2, a.z || room.d / 2];
            rot = [0, -Math.PI / 2, 0];
        }
        if (a.wall === "back" || a.wall === "front") pos = [a.x || room.w / 2, h / 2, a.wall === "back" ? 0.03 : room.d - 0.03];
        return (
            <mesh key={key + i} position={pos} rotation={rot} castShadow receiveShadow>
                <boxGeometry args={[w, h, t]} />
                <meshStandardMaterial color={color} transparent opacity={0.8} />
            </mesh>
        );
    });
};

const NeonOrigin = () => (
    <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[0.1, 0.1, 0.1]} />
        <meshBasicMaterial color={0x00ff88} />
    </mesh>
);

const ObjectGroup = ({ item, room }) => {
    const Comp = assetMap[item.type?.toLowerCase?.()] || UnknownObstacle;
    const yaw = (item.yaw_deg || 0) * (Math.PI / 180);
    const size = item.size || { w: 0.6, d: 0.6, h: 0.6 };
    const color = item.color ?? palette[item.type] ?? undefined;
    const targetPos = [item.pos?.x || 0, 0, item.pos?.z || 0];
    const targetYaw = yaw;
    const groupRef = useRef();
    const startRef = useRef({ pos: targetPos, yaw: targetYaw });
    const targetRef = useRef({ pos: targetPos, yaw: targetYaw });
    const t0Ref = useRef(0);

    useEffect(() => {
        if (groupRef.current) {
            groupRef.current.position.set(...targetPos);
            groupRef.current.rotation.y = targetYaw;
        }
    }, []); // run once on mount

    useEffect(() => {
        startRef.current = {
            pos: groupRef.current ? groupRef.current.position.toArray() : targetPos,
            yaw: groupRef.current ? groupRef.current.rotation.y : targetYaw,
        };
        targetRef.current = { pos: targetPos, yaw: targetYaw };
        t0Ref.current = performance.now();
    }, [item.pos?.x, item.pos?.z, targetYaw, item.id]);

    useFrame(() => {
        const g = groupRef.current;
        if (!g) return;
        const dt = Math.min(1, (performance.now() - t0Ref.current) / 400); // 0.4s
        const ease = dt < 1 ? 1 - Math.pow(1 - dt, 3) : 1;
        const [sx, sy, sz] = startRef.current.pos;
        const [tx, ty, tz] = targetRef.current.pos;
        g.position.set(
            sx + (tx - sx) * ease,
            sy + (ty - sy) * ease,
            sz + (tz - sz) * ease,
        );
        g.rotation.y = startRef.current.yaw + (targetRef.current.yaw - startRef.current.yaw) * ease;
    });

    return (
        <group ref={groupRef} name={item.id || item.type}>
            <Comp
                size={size}
                color={color}
                variant={item.variant}
                headboard={item.headboard}
                frame={item.frame}
                underbedClearance_m={item.underbedClearance_m}
                shape={item.shape}
                thickness_m={item.thickness_m}
                roomSize={room}
            />
        </group>
    );
};

const FitCamera = ({ rootRef }) => {
    const { camera, controls, scene } = useThree();
    const box3 = useMemo(() => new Box3(), []);
    const sphere = useMemo(() => new Sphere(), []);
    useEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        box3.setFromObject(root);
        if (box3.isEmpty()) return;
        box3.getBoundingSphere(sphere);
        const offset = new Vector3(1.1, 0.8, 1).normalize().multiplyScalar(sphere.radius * 2.2);
        camera.position.copy(sphere.center).add(offset);
        camera.near = Math.max(0.05, sphere.radius * 0.01);
        camera.far = Math.max(50, sphere.radius * 8);
        camera.updateProjectionMatrix();
        if (controls) {
            controls.target.copy(sphere.center);
            controls.update();
        }
    }, [rootRef, box3, sphere, camera, controls, scene]);
    return null;
};

const SceneContent = ({ spec }) => {
    const rootRef = useRef();
    return (
        <>
            <ambientLight intensity={0.2} />
            <hemisphereLight args={[0xffffff, 0x778899, 0.9]} />
            <directionalLight position={[6, 10, 8]} intensity={1.1} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} />
            <gridHelper args={[Math.max(spec.room.w, spec.room.d), Math.max(spec.room.w, spec.room.d)]} position={[spec.room.w / 2, 0.002, spec.room.d / 2]} />
            <Floor room={spec.room} />
            <Walls room={spec.room} anchors={spec.anchors} />
            <Anchors anchors={spec.anchors} room={spec.room} />
            <NeonOrigin />
            <group ref={rootRef} name="contentRoot">
                {(spec.objects || []).map((obj) => (
                    <ObjectGroup key={obj.id || obj.type} item={obj} room={spec.room} />
                ))}
            </group>
            <FitCamera rootRef={rootRef} />
        </>
    );
};

export function Scene({ spec }) {
    return (
        <Canvas shadows camera={{ position: [5, 3, 6], fov: 60, near: 0.05, far: 2000 }}>
            <OrbitControls />
            <SceneContent spec={spec} />
        </Canvas>
    );
}
