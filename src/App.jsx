import { useMemo, useState } from "react";
import threeJsEnvironmentPrompt from "./prompts/threeJsEnvironmentPrompt";
import { Scene } from "./preview/Scene.jsx";
import { computeHarmony, optimizeLayout, buildHeatmap } from "./preview/harmony";
import { HeatmapOverlay } from "./preview/HeatmapOverlay.jsx";

const CLAUDE_API_URL = "https://api.anthropic.com/v1/messages";
const CLAUDE_MODEL = import.meta.env.VITE_ANTHROPIC_MODEL?.trim() || "claude-3-5-sonnet-20241022";
const CLAUDE_MAX_TOKENS = Number(import.meta.env.VITE_ANTHROPIC_MAX_TOKENS) || 2048;

const buildUserContentText = (jsonText) =>
    [
        "Return ONLY JSON. No prose, no fences.",
        "Schema: units, room{w,d,h,floorColor?}, anchors{pillar?{wall|x|z|w},door?{wall|x|z|w}}, objects[{id,type,variant?,pos{x,z},yaw_deg,color?,shape?,headboard?,frame?,underbedClearance_m?,confidence?}], assumptions[].",
        "Types: seat/sofa/bed/table/storageUnit/unknownObstacle with fixed presets; variants from the component lists only. Do NOT add size fields.",
        "Strict: never change pos or yaw. Add optional color/variant/shape/headboard/frame only to aid asset choice.",
        "Walls rule: floor + back wall always; add a side wall only if anchors.pillar.wall or anchors.door.wall is left/right; no front wall/ceiling; ignore windows; keep door anchor if provided.",
        "Floor always present.",
        "Here is the reference prompt for scene construction (host-side) for your context:",
        threeJsEnvironmentPrompt,
        "",
        "JSON_INPUT:",
        jsonText,
    ].join("\n");

function App() {
    const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY?.trim();
    const [jsonText, setJsonText] = useState("");
    const [spec, setSpec] = useState(null);
    const [harmony, setHarmony] = useState(null);
    const [heatmap, setHeatmap] = useState(null);
    const [error, setError] = useState("");
    const [status, setStatus] = useState("idle");
    const [copyStatus, setCopyStatus] = useState("");
    const [optimizing, setOptimizing] = useState(false);
    const [harmonyNote, setHarmonyNote] = useState("");
    const [showHeatmap, setShowHeatmap] = useState(true);

    const statusBadgeClasses = {
        idle: "bg-gray-200 text-gray-800",
        generating: "bg-blue-100 text-blue-800",
        rendered: "bg-green-100 text-green-800",
        error: "bg-red-100 text-red-800",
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
        setStatus("generating");
        setError("");
        setSpec(null);
        setHeatmap(null);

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
                data?.content?.filter((b) => b.type === "text").map((b) => b.text).join("\n\n") || "";
            if (!textOutput.trim()) throw new Error("Claude returned an empty response.");

            const parsed = JSON.parse(textOutput);
            setSpec(parsed);
            const hs = computeHarmony(parsed).H;
            setHarmony(hs);
            setHeatmap(buildHeatmap(parsed));
            setStatus("rendered");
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

    const handleHarmony = () => {
        if (!spec) return;
        setOptimizing(true);
        setHarmonyNote("");
        requestAnimationFrame(() => {
            const { spec: newSpec, score, improved, initialScore } = optimizeLayout(spec);
            setSpec(newSpec);
            setHarmony(score);
            setHeatmap(buildHeatmap(newSpec));
            if (improved > 1e-3) {
                setHarmonyNote(`Improved harmony by ${improved.toFixed(2)} (was ${initialScore.toFixed(2)})`);
            } else {
                setHarmonyNote("No better layout found (already near optimal).");
            }
            setOptimizing(false);
        });
    };

    return (
        <div className="min-h-screen bg-gray-50 text-gray-900">
            <div className="max-w-6xl mx-auto py-8 px-4 space-y-6">
                <header className="text-center space-y-2">
                    <h1 className="text-4xl font-extrabold tracking-tight text-blue-600 sm:text-5xl">
                        Layout JSON → Claude → R3F Preview
                    </h1>
                    <p className="text-lg text-gray-600">
                        Claude outputs JSON only; local React Three Fiber assets render it.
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
                                    setSpec(null);
                                    setError("");
                                    setHarmony(null);
                                    setHeatmap(null);
                                    setStatus("idle");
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
                    Claude returns JSON only. Rendering uses local R3F assets (seat/sofa/bed/table/storageUnit/unknownObstacle).
                    Walls: back wall always; optional side wall if anchors.pillar.wall or anchors.door.wall is left/right. Floor always present.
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
                                <span className="text-sm text-gray-600">R3F preview</span>
                            </div>
                            {spec && (
                                <div className="flex items-center gap-2">
                                    <div className="text-xs bg-slate-100 border border-slate-200 rounded-full px-3 py-1 font-semibold text-slate-700">
                                        Harmony: {harmony !== null ? harmony.toFixed(1) : "..."}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setShowHeatmap((v) => !v)}
                                        className={`text-xs px-3 py-1 rounded-full border font-semibold ${
                                            showHeatmap
                                                ? "bg-purple-100 border-purple-200 text-purple-700"
                                                : "bg-white border-slate-200 text-slate-600"
                                        }`}
                                    >
                                        {showHeatmap ? "Hide Heatmap" : "Show Heatmap"}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleHarmony}
                                        disabled={optimizing}
                                        className="text-xs px-3 py-1 rounded-full bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
                                    >
                                        {optimizing ? "Optimizing..." : "Optimize Harmony"}
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="relative w-full aspect-video border border-gray-200 rounded-lg overflow-hidden bg-gray-100">
                            {spec ? (
                                <Scene spec={spec} />
                            ) : (
                                <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-600 text-center px-4">
                                    Paste JSON and render to see the scene.
                                </div>
                            )}
                            {status === "generating" && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 text-sm text-gray-700 gap-2">
                                    <div className="h-5 w-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                    Waiting for Claude...
                                </div>
                            )}
                            {optimizing && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/70 text-sm text-gray-700 gap-2">
                                    <div className="h-5 w-5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                                    Optimizing layout...
                                </div>
                            )}
                            {spec && heatmap && showHeatmap && (
                                <div className="absolute left-3 top-3 bg-white/90 backdrop-blur-sm shadow-md border border-slate-200 rounded-xl p-2">
                                    <HeatmapOverlay heatmap={heatmap} />
                                </div>
                            )}
                        </div>
                        {harmonyNote && (
                            <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                                {harmonyNote}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default App;
