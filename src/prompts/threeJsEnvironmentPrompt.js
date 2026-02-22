const threeJsEnvironmentPrompt = `Return ONLY an ES module (no prose/fences) that exports:
export async function buildSceneFromSpec({ THREE, contentRoot, spec })

Rules:
- Do NOT create renderer/camera/controls/lights/DOM. Host handles them.
- Do NOT change spec.pos/size/yaw. Never move/scale/rotate beyond given values.
- Clear contentRoot first.
- Floor: PlaneGeometry(w,d) at (w/2,0,d/2), rot -90° X, color=spec.room.floorColor||light neutral.
- Walls: back wall always. Add ONE side wall only if anchors reference left/right. No ceiling/front wall.
- Anchors: door/window as thin boxes on the correct wall (door height 2.0, window 1.2 default), distinct colors.
- Objects: build simple proxies under a Group named id. Color: item.color else palette (chair blue, sofa amber, bed cream, desk/table brown, dresser/shelf brown, tv dark, rug light, unknown gray). Shapes: default box(w,h,d); chair=seat+back; sofa/bed=base+back; table/desk=top+4 legs; rug=thin box h=0.01. Max 3 parts (table/desk may use 5 legs total). Set castShadow/receiveShadow true.
- Helpers: tiny neon cube at origin; light GridHelper on floor.
- No external fetches/imports beyond provided THREE.`;

export default threeJsEnvironmentPrompt;
