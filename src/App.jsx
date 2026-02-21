import { useEffect, useRef, useState } from "react";
import threeJsEnvironmentPrompt from "./prompts/threeJsEnvironmentPrompt";

const CLAUDE_API_URL = "https://api.anthropic.com/v1/messages";
const CLAUDE_MODEL =
    import.meta.env.VITE_ANTHROPIC_MODEL?.trim() || "claude-3-5-sonnet-latest";
const CLAUDE_MAX_TOKENS =
    Number(import.meta.env.VITE_ANTHROPIC_MAX_TOKENS) || 4096;

const generateNonce = () => {
    const arr = new Uint32Array(4);
    window.crypto.getRandomValues(arr);
    return Array.from(arr).map((n) => n.toString(16)).join("");
};

const isValidModuleCode = (code) =>
    typeof code === "string" &&
    code.includes("export function buildSceneFromSpec");

function App() {
    const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY?.trim();
    const [image, setImage] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const [jsonInput, setJsonInput] = useState("");
    const [result, setResult] = useState("");
    const [moduleCode, setModuleCode] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [isDraggingImage, setIsDraggingImage] = useState(false);
    const [previewStatus, setPreviewStatus] = useState("idle");
    const [previewMessage, setPreviewMessage] = useState("");
    const [previewNonce, setPreviewNonce] = useState("");
    const [iframeReady, setIframeReady] = useState(false);
    const [showRawOutput, setShowRawOutput] = useState(true);

    const iframeRef = useRef(null);
    const previewContainerRef = useRef(null);

    const setSelectedImage = (file) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            setError("Please upload a valid image file.");
            return;
        }

        setError("");
        setImage(file);

        const reader = new FileReader();
        reader.onloadend = () => setImagePreview(reader.result);
        reader.readAsDataURL(file);
    };

    const handleImageChange = (e) => setSelectedImage(e.target.files?.[0]);

    const handleJsonTextChange = (e) => {
        setJsonInput(e.target.value);
        setError("");
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        setIsDraggingImage(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingImage(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingImage(false);
        setSelectedImage(e.dataTransfer?.files?.[0]);
    };

    useEffect(() => {
        const preventWindowDropBehavior = (e) => {
            const dragTypes = Array.from(e.dataTransfer?.types ?? []);
            if (dragTypes.includes("Files")) e.preventDefault();
        };

        window.addEventListener("dragover", preventWindowDropBehavior);
        window.addEventListener("drop", preventWindowDropBehavior);
        return () => {
            window.removeEventListener("dragover", preventWindowDropBehavior);
            window.removeEventListener("drop", preventWindowDropBehavior);
        };
    }, []);

    useEffect(() => {
        setPreviewNonce(generateNonce());
    }, []);

    useEffect(() => {
        const handler = (event) => {
            const msg = event.data;
            if (!msg || typeof msg !== "object" || !msg.type || !msg.payload) return;
            const { type, payload } = msg;
            const { nonce } = payload;
            if (!nonce || nonce !== previewNonce) return;

            if (type === "PREVIEW_READY") {
                setIframeReady(true);
                setPreviewMessage("Preview ready");
            } else if (type === "SCENE_RENDERED") {
                setPreviewStatus("rendered");
                setPreviewMessage("Scene rendered");
            } else if (type === "SCENE_ERROR") {
                setPreviewStatus("error");
                setPreviewMessage(payload.message || "Preview error");
            }
        };

        window.addEventListener("message", handler);
        return () => window.removeEventListener("message", handler);
    }, [previewNonce]);

    useEffect(() => {
        if (previewNonce && iframeRef.current?.contentWindow) {
            iframeRef.current.contentWindow.postMessage(
                { type: "INIT", payload: { nonce: previewNonce } },
                "*"
            );
        }
    }, [previewNonce]);

    const handleIframeLoad = () => {
        if (previewNonce && iframeRef.current?.contentWindow) {
            iframeRef.current.contentWindow.postMessage(
                { type: "INIT", payload: { nonce: previewNonce } },
                "*"
            );
        }
    };

    const fileToBase64 = async (file) =>
        new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result.split(",")[1]);
            reader.readAsDataURL(file);
        });

    const buildUserContentText = (jsonText) =>
        [
            "Follow the prompt below while generating output.",
            "PROMPT:",
            threeJsEnvironmentPrompt,
            "",
            "JSON_INPUT:",
            jsonText,
        ].join("\n");

    const sendToPreview = (specObj, code) => {
        if (!iframeReady || !iframeRef.current?.contentWindow) {
            setPreviewStatus("error");
            setPreviewMessage("Preview not ready.");
            return;
        }
        iframeRef.current.contentWindow.postMessage(
            { type: "LOAD_SCENE", payload: { nonce: previewNonce, spec: specObj, moduleCode: code } },
            "*"
        );
        setPreviewMessage("Sending scene to preview...");
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!apiKey) {
            setError("Missing Claude API key. Set VITE_ANTHROPIC_API_KEY in your .env file.");
            return;
        }
        if (!image) {
            setError("Please upload an image.");
            return;
        }
        if (!jsonInput.trim()) {
            setError("Please provide a JSON input.");
            return;
        }

        setLoading(true);
        setError("");
        setResult("");
        setModuleCode("");
        setPreviewStatus("generating");
        setPreviewMessage("Contacting Claude...");

        try {
            const base64Image = await fileToBase64(image);

            const response = await fetch(CLAUDE_API_URL, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    "x-api-key": apiKey,
                    "anthropic-version": "2023-06-01",
                    "anthropic-dangerous-direct-browser-access": "true",
                },
                body: JSON.stringify({
                    model: CLAUDE_MODEL,
                    max_tokens: CLAUDE_MAX_TOKENS,
                    messages: [
                        {
                            role: "user",
                            content: [
                                {
                                    type: "text",
                                    text: buildUserContentText(jsonInput),
                                },
                                {
                                    type: "image",
                                    source: {
                                        type: "base64",
                                        media_type: image.type || "image/jpeg",
                                        data: base64Image,
                                    },
                                },
                            ],
                        },
                    ],
                }),
            });

            if (!response.ok) {
                const errorPayload = await response.json().catch(() => null);
                const apiMessage =
                    errorPayload?.error?.message || `Claude request failed (${response.status}).`;
                throw new Error(apiMessage);
            }

            const data = await response.json();
            const textOutput =
                data?.content
                    ?.filter((block) => block.type === "text")
                    .map((block) => block.text)
                    .join("\n\n") || "";

            if (!textOutput.trim()) {
                throw new Error("Claude returned an empty text response.");
            }

            setResult(textOutput);
            const trimmed = textOutput.trim();
            setModuleCode(trimmed);

            if (!isValidModuleCode(trimmed)) {
                setPreviewStatus("error");
                setPreviewMessage("Claude response missing export function buildSceneFromSpec.");
                setError("Claude response must include 'export function buildSceneFromSpec'.");
                return;
            }

            let specObj;
            try {
                specObj = JSON.parse(jsonInput);
            } catch {
                setPreviewStatus("error");
                setError("Uploaded JSON could not be parsed.");
                return;
            }

            sendToPreview(specObj, trimmed);
            setShowRawOutput(false);
        } catch (err) {
            setError(`Error: ${err.message}`);
            setPreviewStatus("error");
            setPreviewMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleFullscreen = () => {
        if (!previewContainerRef.current) return;
        try {
            previewContainerRef.current.requestFullscreen();
        } catch (err) {
            setError(`Fullscreen failed: ${err.message}`);
        }
    };

    const statusBadgeClasses = {
        idle: "bg-gray-200 text-gray-800",
        generating: "bg-blue-100 text-blue-800",
        rendered: "bg-green-100 text-green-800",
        error: "bg-red-100 text-red-800",
    };

    return (
        <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans text-gray-900">
            <div className="max-w-6xl mx-auto space-y-6">
                <header className="text-center">
                    <h1 className="text-4xl font-extrabold tracking-tight text-blue-600 sm:text-5xl">
                        RoomProxy Builder
                    </h1>
                    <p className="mt-4 text-lg text-gray-600">
                        Upload an image and JSON spec, then generate a sandboxed Three.js simulation via Claude.
                    </p>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <form
                        onSubmit={handleSubmit}
                        className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 space-y-6"
                    >
                        <div className="space-y-2">
                            <label className="block text-sm font-medium text-gray-700">
                                JSON Input
                            </label>
                            <textarea
                                value={jsonInput}
                                onChange={handleJsonTextChange}
                                rows={8}
                                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                placeholder='Paste your JSON here, e.g. {"scene": {...}}'
                            />
                            <p className="text-xs text-gray-500">
                                Paste the JSON payload that should guide scene generation.
                            </p>
                        </div>

                        <div className="space-y-2">
                            <label className="block text-sm font-medium text-gray-700">
                                Room Image
                            </label>
                            <div className="flex items-center justify-center w-full">
                                <label
                                    onDragOver={handleDragOver}
                                    onDragLeave={handleDragLeave}
                                    onDrop={handleDrop}
                                    className={`flex flex-col items-center justify-center w-full h-64 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
                                        isDraggingImage
                                            ? "border-blue-500 bg-blue-50"
                                            : "border-gray-300 bg-gray-50 hover:bg-gray-100"
                                    }`}
                                >
                                    {imagePreview ? (
                                        <img
                                            src={imagePreview}
                                            alt="Preview"
                                            className="h-full w-full object-contain p-2 rounded-lg"
                                        />
                                    ) : (
                                        <div className="flex flex-col items-center justify-center pt-5 pb-6 text-gray-500">
                                            <svg
                                                className="w-8 h-8 mb-4"
                                                fill="none"
                                                stroke="currentColor"
                                                viewBox="0 0 24 24"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth="2"
                                                    d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                                                />
                                            </svg>
                                            <p className="mb-2 text-sm">Click to upload or drag and drop</p>
                                            <p className="text-xs">PNG, JPG or WEBP</p>
                                        </div>
                                    )}
                                    <input
                                        type="file"
                                        className="hidden"
                                        accept="image/*"
                                        onChange={handleImageChange}
                                    />
                                </label>
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className={`w-full py-3 px-4 rounded-xl text-white font-semibold transition-all ${
                                loading
                                    ? "bg-blue-400 cursor-not-allowed"
                                    : "bg-blue-600 hover:bg-blue-700 active:scale-95"
                            }`}
                        >
                            {loading ? "Generating..." : "Generate Simulation"}
                        </button>

                        {error && (
                            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700">
                                {error}
                            </div>
                        )}

                        <div className="space-y-2">
                            <button
                                type="button"
                                onClick={() => setShowRawOutput((v) => !v)}
                                className="text-sm text-blue-600 underline"
                            >
                                {showRawOutput ? "Hide Raw Claude Output" : "Show Raw Claude Output"}
                            </button>
                            {showRawOutput && result && (
                                <div className="bg-gray-900 text-gray-100 p-4 rounded-lg max-h-72 overflow-auto text-xs">
                                    <pre className="whitespace-pre-wrap">{result}</pre>
                                </div>
                            )}
                        </div>
                    </form>

                    <div
                        ref={previewContainerRef}
                        className="bg-white p-4 rounded-2xl shadow-sm border border-gray-200 flex flex-col gap-4"
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span
                                    className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                        statusBadgeClasses[previewStatus] || statusBadgeClasses.idle
                                    }`}
                                >
                                    {previewStatus.toUpperCase()}
                                </span>
                                {previewMessage && (
                                    <span className="text-sm text-gray-600">{previewMessage}</span>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={handleFullscreen}
                                className="text-sm text-blue-600 underline"
                            >
                                Fullscreen Preview
                            </button>
                        </div>

                        <div className="relative w-full aspect-video border border-gray-200 rounded-lg overflow-hidden">
                            <iframe
                                ref={iframeRef}
                                title="Preview"
                                src="/preview.html"
                                sandbox="allow-scripts allow-pointer-lock allow-fullscreen"
                                className="w-full h-full"
                                onLoad={handleIframeLoad}
                            />
                            {previewStatus === "generating" && (
                                <div className="absolute inset-0 flex items-center justify-center bg-white bg-opacity-80 text-sm text-gray-600">
                                    Preparing preview…
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default App;
