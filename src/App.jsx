import { useEffect, useMemo, useRef, useState } from "react";
import threeJsEnvironmentPrompt from "./prompts/threeJsEnvironmentPrompt";

const CLAUDE_API_URL = "https://api.anthropic.com/v1/messages";
const CLAUDE_MODEL = import.meta.env.VITE_ANTHROPIC_MODEL?.trim() || "claude-3-5-sonnet-20241022";
const CLAUDE_MAX_TOKENS = Number(import.meta.env.VITE_ANTHROPIC_MAX_TOKENS) || 4096;

const sanitizeModuleCode = (code) => {
    if (typeof code !== "string") return "";
    let sanitized = code.trim();
    if (sanitized.startsWith("```")) {
        sanitized = sanitized.replace(/^```[a-zA-Z]*\s*/, "");
        const fenceIndex = sanitized.lastIndexOf("```");
        if (fenceIndex !== -1) sanitized = sanitized.slice(0, fenceIndex);
        sanitized = sanitized.trim();
    }
    return sanitized;
};

const hashString = (str = "") => {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
        h = (h << 5) - h + str.charCodeAt(i);
        h |= 0;
    }
    return Math.abs(h).toString(36);
};

const PREVIEW_HTML = `
<!doctype html>
<html>
<head><meta charset="UTF-8"><style>body,html{margin:0;padding:0;overflow:hidden;background:#e5e9f1;font-family:sans-serif}#err{position:fixed;bottom:10px;left:10px;background:#b91c1c;color:#fff;padding:6px 10px;border-radius:6px;font-size:12px;max-width:320px;white-space:pre-wrap;display:none;}</style></head>
<body>
<div id="err"></div>
<script type="module">
import * as THREE from "https://unpkg.com/three@0.160.0/build/three.module.js";
import { OrbitControls } from "https://unpkg.com/three@0.160.0/examples/jsm/controls/OrbitControls.js";

const errBox = document.getElementById('err');
const showErr = (msg) => { errBox.style.display='block'; errBox.textContent = msg; };
window.onerror = (m,s,l) => showErr('Error: '+m+' @'+s+':'+l);
window.addEventListener('unhandledrejection', e => showErr('Promise: '+e.reason));

const renderer = new THREE.WebGLRenderer({ antialias:true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe5e9f1);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth/window.innerHeight, 0.05, 2000);
camera.position.set(5,3,6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(2,1,2);

const hemi = new THREE.HemisphereLight(0xffffff, 0x778899, 0.9);
scene.add(hemi);
const dir = new THREE.DirectionalLight(0xffffff, 1.1);
dir.position.set(6,10,8);
dir.castShadow = true;
dir.shadow.mapSize.set(2048,2048);
scene.add(dir);

const contentRoot = new THREE.Group();
scene.add(contentRoot);

const resize = () => {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w,h);
  camera.aspect = w/h;
  camera.updateProjectionMatrix();
};
window.addEventListener('resize', resize);
resize();

const animate = () => {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene,camera);
};
animate();

const clearGroup = () => {
  while(contentRoot.children.length){
    const c = contentRoot.children.pop();
    c.traverse?.(n=>{
      if(n.geometry) n.geometry.dispose();
      if(n.material){
        if(Array.isArray(n.material)) n.material.forEach(m=>m.dispose&&m.dispose());
        else n.material.dispose&&n.material.dispose();
      }
    });
  }
};

const fitCamera = () => {
  const box = new THREE.Box3().setFromObject(contentRoot);
  if(box.isEmpty()){
    camera.position.set(5,3,6);
    controls.target.set(2,1,2);
    controls.update();
    return;
  }
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const offset = new THREE.Vector3(1.1,0.8,1).normalize().multiplyScalar(sphere.radius*2.2);
  camera.position.copy(sphere.center).add(offset);
  camera.near = Math.max(0.05, sphere.radius*0.01);
  camera.far = Math.max(50, sphere.radius*8);
  camera.lookAt(sphere.center);
  controls.target.copy(sphere.center);
  controls.update();
};

async function loadModule(moduleCode, spec){
  clearGroup();
  const blob = new Blob([moduleCode], { type:'text/javascript' });
  const url = URL.createObjectURL(blob);
  try{
    const mod = await import(url);
    URL.revokeObjectURL(url);
    if(typeof mod.buildSceneFromSpec !== 'function') throw new Error('buildSceneFromSpec missing');
    await mod.buildSceneFromSpec({ THREE, contentRoot, spec });
    fitCamera();
    parent.postMessage({ type:'PREVIEW', status:'OK' }, '*');
  }catch(e){
    URL.revokeObjectURL(url);
    showErr(e.message || 'Module failed');
    parent.postMessage({ type:'PREVIEW', status:'ERR', message: e.message }, '*');
  }
}

window.addEventListener('message', (ev)=>{
  const { type, moduleCode, spec } = ev.data || {};
  if(type === 'LOAD'){
    loadModule(moduleCode, spec);
  }
});

parent.postMessage({ type:'PREVIEW', status:'READY' }, '*');
</script>
</body></html>`;

const buildUserContentText = (jsonText) =>
    [
        "Return ONLY an ES module string. No prose. No fences.",
        "Export async function buildSceneFromSpec({ THREE, contentRoot, spec }) that builds the scene under contentRoot.",
        "Follow the prompt below.",
        "PROMPT:",
        threeJsEnvironmentPrompt,
        "",
        "JSON_INPUT:",
        jsonText,
    ].join("\n");

function App() {
    const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY?.trim();
    const iframeRef = useRef(null);

    const [jsonText, setJsonText] = useState("");
    const [moduleCode, setModuleCode] = useState("");
    const [rawOutput, setRawOutput] = useState("");
    const [error, setError] = useState("");
    const [status, setStatus] = useState("idle");
    const [copyStatus, setCopyStatus] = useState("");
    const [copyModuleStatus, setCopyModuleStatus] = useState("");
    const [previewReady, setPreviewReady] = useState(false);
    const [specObj, setSpecObj] = useState(null);

    const iframeKey = useMemo(() => `preview-${hashString(moduleCode)}`, [moduleCode]);

    useEffect(() => {
        const listener = (ev) => {
            const data = ev.data || {};
            if (data.type !== "PREVIEW") return;
            if (data.status === "READY") {
                setPreviewReady(true);
                if (moduleCode && specObj) {
                    sendToPreview(moduleCode, specObj);
                }
            } else if (data.status === "OK") {
                setStatus("rendered");
            } else if (data.status === "ERR") {
                setStatus("error");
                setError(data.message || "Preview failed");
            }
        };
        window.addEventListener("message", listener);
        return () => window.removeEventListener("message", listener);
    }, [moduleCode, specObj]);

    useEffect(() => {
        if (previewReady && moduleCode && specObj) {
            sendToPreview(moduleCode, specObj);
        }
    }, [previewReady, moduleCode, specObj]);

    const sendToPreview = (code, spec) => {
        iframeRef.current?.contentWindow?.postMessage(
            { type: "LOAD", moduleCode: code, spec },
            "*",
        );
    };

    const handleRender = async () => {
        if (!apiKey) {
            setError("Missing Claude API key. Set VITE_ANTHROPIC_API_KEY in your .env file.");
            return;
        }
        if (!jsonText.trim()) {
            setError("Please paste layout JSON.");
            return;
        }
        let parsed;
        try {
            parsed = JSON.parse(jsonText);
            setSpecObj(parsed);
        } catch (err) {
            setError("Invalid JSON: " + err.message);
            return;
        }

        setStatus("generating");
        setError("");
        setModuleCode("");
        setRawOutput("");

        try {
            const body = {
                model: CLAUDE_MODEL,
                max_tokens: CLAUDE_MAX_TOKENS,
                messages: [{ role: "user", content: [{ type: "text", text: buildUserContentText(jsonText) }] }],
            };

            const resp = await fetch(CLAUDE_API_URL, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    "x-api-key": apiKey,
                    "anthropic-version": "2023-06-01",
                    "anthropic-dangerous-direct-browser-access": "true",
                },
                body: JSON.stringify(body),
            });

            if (!resp.ok) {
                const payload = await resp.json().catch(() => null);
                throw new Error(payload?.error?.message || `Claude request failed (${resp.status}).`);
            }

            const data = await resp.json();
            const textOutput =
                data?.content
                    ?.filter((b) => b.type === "text")
                    .map((b) => b.text)
                    .join("\n\n") || "";
            if (!textOutput.trim()) throw new Error("Claude returned an empty response.");

            const sanitized = sanitizeModuleCode(textOutput);
            setModuleCode(sanitized);
            setRawOutput(sanitized);

            if (previewReady) {
                sendToPreview(sanitized, parsed);
            }
            setStatus(previewReady ? "rendering" : "rendering");
        } catch (err) {
            setError(err.message || "Claude request failed.");
            setStatus("error");
        }
    };

    const handleCopyJson = async () => {
        try {
            await navigator.clipboard.writeText(jsonText);
            setCopyStatus("Copied!");
        } catch {
            setCopyStatus("Copy failed");
        }
        setTimeout(() => setCopyStatus(""), 1200);
    };

    const handleCopyModule = async () => {
        try {
            await navigator.clipboard.writeText(rawOutput || moduleCode || "");
            setCopyModuleStatus("Copied!");
        } catch {
            setCopyModuleStatus("Copy failed");
        }
        setTimeout(() => setCopyModuleStatus(""), 1200);
    };

    const statusBadgeClasses = {
        idle: "bg-gray-200 text-gray-800",
        generating: "bg-blue-100 text-blue-800",
        rendering: "bg-blue-100 text-blue-800",
        rendered: "bg-green-100 text-green-800",
        error: "bg-red-100 text-red-800",
    };

    return (
        <div className="min-h-screen bg-gray-50 text-gray-900">
            <div className="max-w-6xl mx-auto py-8 px-4 space-y-6">
                <header className="text-center space-y-2">
                    <h1 className="text-4xl font-extrabold tracking-tight text-blue-600 sm:text-5xl">
                        Layout JSON → Claude module → Three.js preview
                    </h1>
                    <p className="text-lg text-gray-600">
                        Claude returns an ES module exporting buildSceneFromSpec; the preview sandbox handles renderer,
                        camera, controls, and lighting.
                    </p>
                    <p className="text-sm text-gray-500">
                        Model <span className="font-mono">{CLAUDE_MODEL}</span> · Max tokens{" "}
                        <span className="font-mono">{CLAUDE_MAX_TOKENS}</span>
                    </p>
                </header>

                <div className="grid gap-6 lg:grid-cols-[1.05fr,1.45fr]">
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 space-y-4">
                        <div className="flex items-center justify-between">
                            <span className="text-sm font-medium text-gray-700">Layout JSON</span>
                            <div className="flex gap-3 text-xs text-blue-600 items-center flex-wrap">
                                <button type="button" onClick={handleCopyJson} className="underline">
                                    Copy JSON
                                </button>
                                {copyStatus && <span className="text-gray-500">{copyStatus}</span>}
                                <button type="button" onClick={() => setJsonText("")} className="underline">
                                    Clear
                                </button>
                            </div>
                        </div>
                        <textarea
                            value={jsonText}
                            onChange={(e) => {
                                setJsonText(e.target.value);
                                setError("");
                            }}
                            rows={18}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                            spellCheck="false"
                            placeholder="Paste layout JSON here"
                        />
                        <div className="flex gap-3 flex-wrap">
                            <button
                                type="button"
                                onClick={handleRender}
                                className="flex-1 min-w-[160px] py-3 px-4 rounded-xl text-white font-semibold bg-blue-600 hover:bg-blue-700 active:scale-95 transition-all"
                                disabled={status === "generating"}
                            >
                                {status === "generating" ? "Calling Claude..." : "Render via Claude"}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setRawOutput("");
                                    setModuleCode("");
                                    setStatus("idle");
                                    setError("");
                                }}
                                className="flex-1 min-w-[160px] py-3 px-4 rounded-xl text-blue-700 font-semibold border border-blue-200 hover:bg-blue-50 active:scale-95 transition-all"
                            >
                                Reset preview
                            </button>
                        </div>
                        {error && (
                            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                                {error}
                            </div>
                        )}
                        <div className="text-xs text-gray-500 leading-relaxed">
                            Claude returns only a module with buildSceneFromSpec; the sandbox renderer handles camera,
                            controls, lighting, and fitting. Walls: back wall always; optional single side wall only if
                            anchors reference it. Floor always present.
                        </div>
                    </div>

                    <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-200 flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span
                                    className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                        statusBadgeClasses[status] || statusBadgeClasses.idle
                                    }`}
                                >
                                    {status.toUpperCase()}
                                </span>
                                <span className="text-sm text-gray-600">Module preview sandbox</span>
                            </div>
                            <button
                                type="button"
                                onClick={handleCopyModule}
                                className="text-sm text-blue-600 underline"
                                disabled={!moduleCode && !rawOutput}
                            >
                                {copyModuleStatus || "Copy module"}
                            </button>
                        </div>

                        <div className="relative w-full aspect-video border border-gray-200 rounded-lg overflow-hidden">
                            <iframe
                                ref={iframeRef}
                                key={iframeKey}
                                title="Preview"
                                sandbox="allow-scripts allow-same-origin allow-pointer-lock"
                                className="w-full h-full"
                                srcDoc={PREVIEW_HTML}
                                onLoad={() => setPreviewReady(true)}
                            />
                            {status === "generating" && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 text-sm text-gray-700 gap-2">
                                    <div className="h-5 w-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                    Waiting for Claude...
                                </div>
                            )}
                        </div>

                        {rawOutput && (
                            <div className="bg-gray-900 text-gray-100 p-3 rounded-lg max-h-48 overflow-auto text-xs">
                                <pre className="whitespace-pre-wrap">{rawOutput}</pre>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default App;
