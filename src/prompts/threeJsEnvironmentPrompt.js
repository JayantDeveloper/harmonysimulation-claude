const threeJsEnvironmentPrompt = `You are a senior Three.js engineer. Inputs:
1) The same room photo (for visual reference)
2) Gemini’s JSON named scene_spec_furniture (source of truth)

Your task: generate a minimal, robust Three.js project that:
- builds the room envelope (planes + openings placeholders),
- creates a reusable Three.js Group asset for EACH furniture_id using ONLY the provided asset_primitives,
- places each furniture asset into the room using the provided global position/rotation,
- sets up one stable moving camera (OrbitControls) with no extra modes/UI.

NON-NEGOTIABLE
- Use meters: 1 Three.js unit = 1 meter.
- Do not invent dimensions or placements. Use JSON values exactly. If something is missing, make ONE reasonable assumption, document it in a comment, and continue.
- Create all furniture items and all primitives. Nothing omitted.
- Keep it minimal: no debug overlays, no toggles, no GUI, no extra cameras.

PROJECT OUTPUT
1) File tree
2) Full code for each file
3) Run instructions

IMPLEMENTATION (REQUIRED)
- Use Vite + Three.js (ESM).
- Build structure:
  - src/main.js (setup renderer, scene, camera, controls, animate)
  - src/buildScene.js (parses JSON and constructs everything)
- Create:
  - function buildFurnitureAsset(furnitureItem) -> THREE.Group
    - Group.name = furniture_id
    - Build each primitive part (box/cylinder) with local transforms
    - Ensure pivot at "center_of_footprint_on_floor":
      - i.e., the Group origin is at the center of the contact footprint on the floor (y=0 at floor contact).
  - Place Group into the scene using furnitureItem.position_m and rotation_deg.

CAMERA (DO THIS CAREFULLY)
- Create exactly ONE PerspectiveCamera.
- Initialize from scene_spec_furniture.coordinate_system.camera_estimate:
  - position_m -> camera.position
  - rotation_deg -> camera.rotation (deg→rad)
  - fov_guess_deg -> camera.fov (if missing use 50)
- After building the scene, compute an overall bounding sphere of ALL furniture + room envelope.
  - Set camera.near = max(0.001, radius/500)
  - Set camera.far  = radius*50
  - camera.updateProjectionMatrix()
- OrbitControls:
  - controls.target = bounding sphere center
  - enableDamping = true
  - minDistance = max(0.05, radius/50)
  - maxDistance = radius*10
- Render loop must call controls.update() each frame.

LIGHTING (MINIMAL)
- HemisphereLight + DirectionalLight only.

ROTATIONS
- Interpret rotation_deg as yaw(Y), pitch(X), roll(Z) unless JSON explicitly states otherwise.
- Apply consistently and comment the chosen convention.

INPUTS PROVIDED BELOW
PHOTO: attached
scene_spec_furniture JSON: pasted below

NOW GENERATE THE PROJECT.`;

export default threeJsEnvironmentPrompt;
