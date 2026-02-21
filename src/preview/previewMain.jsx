import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const root = document.getElementById("root");

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
root.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0c10);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.position.set(4, 3, 4);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 1, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 0.8));
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(5, 10, 7.5);
scene.add(dirLight);

const SHOW_HELPERS = false;
if (SHOW_HELPERS) {
    const grid = new THREE.GridHelper(20, 20);
    const axes = new THREE.AxesHelper(2);
    scene.add(grid);
    scene.add(axes);
}

const contentRoot = new THREE.Group();
contentRoot.name = "contentRoot";
scene.add(contentRoot);

let previewNonce = null;
let errorOverlay = null;

const clearContentRoot = () => {
    while (contentRoot.children.length) {
        contentRoot.remove(contentRoot.children[0]);
    }
};

const showErrorOverlay = (err) => {
    if (errorOverlay) errorOverlay.remove();
    errorOverlay = document.createElement("div");
    errorOverlay.style.position = "absolute";
    errorOverlay.style.inset = "0";
    errorOverlay.style.background = "rgba(20,20,20,0.9)";
    errorOverlay.style.color = "#f87171";
    errorOverlay.style.fontFamily = "monospace";
    errorOverlay.style.fontSize = "12px";
    errorOverlay.style.padding = "16px";
    errorOverlay.style.overflow = "auto";
    errorOverlay.style.whiteSpace = "pre-wrap";
    errorOverlay.textContent = `${err.message}\n\n${err.stack || ""}`;
    root.appendChild(errorOverlay);
};

const clearErrorOverlay = () => {
    if (errorOverlay) {
        errorOverlay.remove();
        errorOverlay = null;
    }
};

const fitCameraToContent = () => {
    const box = new THREE.Box3().setFromObject(contentRoot);
    if (box.isEmpty()) {
        controls.target.set(0, 1, 0);
        camera.position.set(4, 3, 4);
        camera.near = 0.1;
        camera.far = 2000;
        camera.updateProjectionMatrix();
        return;
    }

    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const { center, radius } = sphere;
    const safeRadius = radius || 1;

    controls.target.copy(center);

    const offset = new THREE.Vector3(1, 0.8, 1).normalize().multiplyScalar(safeRadius * 2.5);
    camera.position.copy(center).add(offset);
    camera.near = Math.max(0.1, safeRadius * 0.01);
    camera.far = Math.max(50, safeRadius * 10);
    camera.updateProjectionMatrix();
};

const animate = () => {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
};
animate();

const sendMessage = (type, payload = {}) => {
    window.parent.postMessage({ type, payload }, "*");
};

const handleLoadScene = async ({ spec, moduleCode }) => {
    clearErrorOverlay();
    clearContentRoot();

    const blob = new Blob([moduleCode], { type: "text/javascript" });
    const url = URL.createObjectURL(blob);

    try {
        const mod = await import(/* @vite-ignore */ url);
        URL.revokeObjectURL(url);

        if (typeof mod.buildSceneFromSpec !== "function") {
            throw new Error("buildSceneFromSpec is missing in module.");
        }

        await mod.buildSceneFromSpec({ THREE, scene, contentRoot, spec });
        fitCameraToContent();
        sendMessage("SCENE_RENDERED", { nonce: previewNonce });
    } catch (err) {
        URL.revokeObjectURL(url);
        showErrorOverlay(err);
        sendMessage("SCENE_ERROR", { nonce: previewNonce, message: err.message });
    }
};

const messageHandler = async (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    const { type, payload } = data;
    if (!type || typeof payload !== "object") return;

    if (type === "INIT") {
        const { nonce } = payload;
        if (typeof nonce !== "string") return;
        previewNonce = nonce;
        sendMessage("PREVIEW_READY", { nonce });
        return;
    }

    if (type === "LOAD_SCENE") {
        const { nonce, spec, moduleCode } = payload;
        if (!previewNonce || nonce !== previewNonce) return;
        if (typeof moduleCode !== "string") return;
        await handleLoadScene({ spec, moduleCode });
    }
};

window.addEventListener("message", messageHandler);

window.addEventListener("resize", () => {
    const { innerWidth, innerHeight } = window;
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
});
