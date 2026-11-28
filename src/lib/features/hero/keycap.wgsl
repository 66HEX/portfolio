struct GlobalUniforms {
	uProjectionMatrix: mat3x3<f32>,
	uWorldTransformMatrix: mat3x3<f32>,
	uWorldColorAlpha: vec4<f32>,
	uResolution: vec2<f32>,
}

struct LocalUniforms {
	uTransformMatrix: mat3x3<f32>,
	uColor: vec4<f32>,
	uRound: f32,
}
struct KeycapLogoUniforms {
  uTime: f32,
  uResolution: vec2<f32>,
  uScale: f32,
  uOffsetX: f32,
  uOffsetY: f32,
  uCameraX: f32,
  uCameraY: f32,
  uLogoScale: f32,
  uFontSize: f32,
  uLetterSpacing: f32,
  uBackgroundColor: vec4<f32>,
  uKeyColor: vec4<f32>,
  uLogoColor: vec4<f32>,
  uLegendColor: vec4<f32>,
  uRoughness: f32,
  uLightAngle: f32,
  uLightElevation: f32,
  uLightIntensity: f32,
  uLightSize: f32,
  uLightColor: vec4<f32>,
  uEnvironmentRotation: f32,
  uEnvironmentIntensity: f32,
  uExposure: f32,
  uPressedKey: vec2<f32>,
  uPress: f32,
  uSideLightColor: vec4<f32>,
  uSideLightIntensity: f32,
  uSideLightBandIntensity: f32,
  uSideLightBandWidth: f32,
  uSideLightBandHeight: f32,
  uSideLightRimIntensity: f32,
  uSideLightGlowIntensity: f32,
  uSideLightGlowSpread: f32,
  uBacklight: f32,
  uRenderResolution: vec2<f32>,
  uPixelRatio: f32,
}
@group(0) @binding(0) var<uniform> globalUniforms: GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms: LocalUniforms;
@group(2) @binding(0) var<uniform> keycapLogoUniforms: KeycapLogoUniforms;
@group(2) @binding(1) var uSdf: texture_2d<f32>;
@group(2) @binding(2) var uLegends: texture_2d<f32>;
struct VertexOutput {
	@builtin(position) position: vec4<f32>,
	@location(0) uv: vec2<f32>,
}
@vertex
fn mainVertex(
	@location(0) aPosition: vec2<f32>,
	@location(1) aUV: vec2<f32>,
) -> VertexOutput {
	var output: VertexOutput;
	let mvp = globalUniforms.uProjectionMatrix
		* globalUniforms.uWorldTransformMatrix
		* localUniforms.uTransformMatrix;
	output.position = vec4<f32>((mvp * vec3<f32>(aPosition, 1.0)).xy, 0.0, 1.0);
	output.uv = aUV;
	return output;
}
fn sampleSvgField(uv: vec2<f32>) -> vec4<f32> {
	if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
		return vec4<f32>(1.0, 0.0, 0.0, 0.0);
	}
	let dimensions = textureDimensions(uSdf);
	let size = vec2<f32>(dimensions);
	let texel = uv * size - vec2<f32>(0.5);
	let base = floor(texel);
	let fraction = fract(texel);
	let maximum = size - vec2<f32>(1.0);
	let p0 = vec2<i32>(clamp(base, vec2<f32>(0.0), maximum));
	let p1 = vec2<i32>(clamp(base + vec2<f32>(1.0, 0.0), vec2<f32>(0.0), maximum));
	let p2 = vec2<i32>(clamp(base + vec2<f32>(0.0, 1.0), vec2<f32>(0.0), maximum));
	let p3 = vec2<i32>(clamp(base + vec2<f32>(1.0, 1.0), vec2<f32>(0.0), maximum));
	let a = textureLoad(uSdf, p0, 0);
	let b = textureLoad(uSdf, p1, 0);
	let c = textureLoad(uSdf, p2, 0);
	let d = textureLoad(uSdf, p3, 0);
	return mix(mix(a, b, fraction.x), mix(c, d, fraction.x), fraction.y);
}


fn noiseCell(point: vec2<f32>) -> f32 {
  let cell = bitcast<vec2<u32>>(vec2<i32>(point));
  var value = (cell.x * 1597334677u) ^ (cell.y * 3812015801u);
  value = (value ^ (value >> 16u)) * 2246822519u;
  value = (value ^ (value >> 13u)) * 3266489917u;
  value ^= value >> 16u;
  return f32(value >> 8u) / 16777216.0;
}

fn noiseGradient(point: vec2<f32>) -> vec3<f32> {
  let cell = floor(point);
  let local = fract(point);
  let curve = local * local * local * (local * (local * 6.0 - vec2<f32>(15.0)) + vec2<f32>(10.0));
  let derivative = 30.0 * local * local * (local - vec2<f32>(1.0)) * (local - vec2<f32>(1.0));
  let a = noiseCell(cell);
  let b = noiseCell(cell + vec2<f32>(1.0, 0.0));
  let c = noiseCell(cell + vec2<f32>(0.0, 1.0));
  let d = noiseCell(cell + vec2<f32>(1.0));
  return vec3<f32>(mix(mix(a, b, curve.x), mix(c, d, curve.x), curve.y),
    mix(b - a, d - c, curve.y) * derivative.x,
    mix(c - a, d - b, curve.x) * derivative.y);
}

const PI: f32 = 3.14159265359;
fn rectangle(p: vec2<f32>, size: vec2<f32>, radius: f32) -> f32 {
  var q: vec2<f32> = abs(p) - size + vec2<f32>(radius);
  return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}
fn keyDepression(cell: vec2<f32>) -> f32 {
  return (1.0 - step(0.5, length(cell - keycapLogoUniforms.uPressedKey))) * keycapLogoUniforms.uPress * 0.10;
}
fn keyBacklight(cell: vec2<f32>) -> f32 {
  return keycapLogoUniforms.uSideLightIntensity * select(1.0, keycapLogoUniforms.uBacklight, all(cell == keycapLogoUniforms.uPressedKey));
}
struct KeyData { bounds: vec4<f32>, identity: vec2<f32>, logo: f32, sensor: f32, }
struct KeyHit { distance: f32, key: KeyData, }
fn rowKey0(x: f32) -> KeyData { if (x < 18.105) { return KeyData(vec4<f32>(17.085, 0.51, 0.94, 0.43), vec2<f32>(7.0, 5.0), 0.0, 0.0); } else { if (x < 20.145) { return KeyData(vec4<f32>(19.125, 0.51, 0.94, 0.43), vec2<f32>(9.0, 5.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(21.165, 0.51, 0.94, 0.43), vec2<f32>(10.0, 5.0), 0.0, 0.0); } } }
fn rowKey1(x: f32) -> KeyData { if (x < -1.275) { if (x < -5.355) { return KeyData(vec4<f32>(-6.375, 0.0, 0.94, 0.94), vec2<f32>(0.0, 5.0), 0.0, 0.0); } else { if (x < -3.315) { return KeyData(vec4<f32>(-4.335, 0.0, 0.94, 0.94), vec2<f32>(1.0, 5.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(-2.295, 0.0, 0.94, 0.94), vec2<f32>(2.0, 5.0), 0.0, 0.0); } } } else { if (x < 11.475) { if (x < 1.275) { return KeyData(vec4<f32>(0.0, 0.0, 1.195, 0.94), vec2<f32>(3.0, 5.0), 1.0, 0.0); } else { return KeyData(vec4<f32>(6.375, 0.0, 5.02, 0.94), vec2<f32>(4.0, 5.0), 0.0, 0.0); } } else { if (x < 14.025) { return KeyData(vec4<f32>(12.75, 0.0, 1.195, 0.94), vec2<f32>(5.0, 5.0), 1.0, 0.0); } else { return KeyData(vec4<f32>(15.045, 0.0, 0.94, 0.94), vec2<f32>(6.0, 5.0), 0.0, 0.0); } } } }
fn rowKey2(x: f32) -> KeyData { return KeyData(vec4<f32>(19.125, -0.51, 0.94, 0.43), vec2<f32>(8.0, 5.0), 0.0, 0.0); }
fn rowKey3(x: f32) -> KeyData { if (x < 7.395) { if (x < 1.275) { if (x < -2.805) { return KeyData(vec4<f32>(-5.1, -2.04, 2.215, 0.94), vec2<f32>(0.0, 4.0), 0.0, 0.0); } else { if (x < -0.765) { return KeyData(vec4<f32>(-1.785, -2.04, 0.94, 0.94), vec2<f32>(1.0, 4.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(0.255, -2.04, 0.94, 0.94), vec2<f32>(2.0, 4.0), 0.0, 0.0); } } } else { if (x < 3.315) { return KeyData(vec4<f32>(2.295, -2.04, 0.94, 0.94), vec2<f32>(3.0, 4.0), 0.0, 0.0); } else { if (x < 5.355) { return KeyData(vec4<f32>(4.335, -2.04, 0.94, 0.94), vec2<f32>(4.0, 4.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(6.375, -2.04, 0.94, 0.94), vec2<f32>(5.0, 4.0), 0.0, 0.0); } } } } else { if (x < 13.515) { if (x < 9.435) { return KeyData(vec4<f32>(8.415, -2.04, 0.94, 0.94), vec2<f32>(6.0, 4.0), 0.0, 0.0); } else { if (x < 11.475) { return KeyData(vec4<f32>(10.455, -2.04, 0.94, 0.94), vec2<f32>(7.0, 4.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(12.495, -2.04, 0.94, 0.94), vec2<f32>(8.0, 4.0), 0.0, 0.0); } } } else { if (x < 15.555) { return KeyData(vec4<f32>(14.535, -2.04, 0.94, 0.94), vec2<f32>(9.0, 4.0), 0.0, 0.0); } else { if (x < 17.595) { return KeyData(vec4<f32>(16.575, -2.04, 0.94, 0.94), vec2<f32>(10.0, 4.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(19.89, -2.04, 2.215, 0.94), vec2<f32>(11.0, 4.0), 0.0, 0.0); } } } } }
fn rowKey4(x: f32) -> KeyData { if (x < 6.375) { if (x < 0.255) { if (x < -3.825) { return KeyData(vec4<f32>(-5.61, -4.08, 1.705, 0.94), vec2<f32>(0.0, 3.0), 0.0, 0.0); } else { if (x < -1.785) { return KeyData(vec4<f32>(-2.805, -4.08, 0.94, 0.94), vec2<f32>(1.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(-0.765, -4.08, 0.94, 0.94), vec2<f32>(2.0, 3.0), 0.0, 0.0); } } } else { if (x < 2.295) { return KeyData(vec4<f32>(1.275, -4.08, 0.94, 0.94), vec2<f32>(3.0, 3.0), 0.0, 0.0); } else { if (x < 4.335) { return KeyData(vec4<f32>(3.315, -4.08, 0.94, 0.94), vec2<f32>(4.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(5.355, -4.08, 0.94, 0.94), vec2<f32>(5.0, 3.0), 0.0, 0.0); } } } } else { if (x < 12.495) { if (x < 8.415) { return KeyData(vec4<f32>(7.395, -4.08, 0.94, 0.94), vec2<f32>(6.0, 3.0), 0.0, 0.0); } else { if (x < 10.455) { return KeyData(vec4<f32>(9.435, -4.08, 0.94, 0.94), vec2<f32>(7.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(11.475, -4.08, 0.94, 0.94), vec2<f32>(8.0, 3.0), 0.0, 0.0); } } } else { if (x < 16.575) { if (x < 14.535) { return KeyData(vec4<f32>(13.515, -4.08, 0.94, 0.94), vec2<f32>(9.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(15.555, -4.08, 0.94, 0.94), vec2<f32>(10.0, 3.0), 0.0, 0.0); } } else { if (x < 18.615) { return KeyData(vec4<f32>(17.595, -4.08, 0.94, 0.94), vec2<f32>(11.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(20.4, -4.08, 1.705, 0.94), vec2<f32>(12.0, 3.0), 0.0, 0.0); } } } } }
fn rowKey5(x: f32) -> KeyData { if (x < 7.905) { if (x < -0.255) { if (x < -4.335) { return KeyData(vec4<f32>(-5.865, -6.12, 1.45, 0.94), vec2<f32>(0.0, 2.0), 0.0, 0.0); } else { if (x < -2.295) { return KeyData(vec4<f32>(-3.315, -6.12, 0.94, 0.94), vec2<f32>(1.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(-1.275, -6.12, 0.94, 0.94), vec2<f32>(2.0, 2.0), 0.0, 0.0); } } } else { if (x < 3.825) { if (x < 1.785) { return KeyData(vec4<f32>(0.765, -6.12, 0.94, 0.94), vec2<f32>(3.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(2.805, -6.12, 0.94, 0.94), vec2<f32>(4.0, 2.0), 0.0, 0.0); } } else { if (x < 5.865) { return KeyData(vec4<f32>(4.845, -6.12, 0.94, 0.94), vec2<f32>(5.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(6.885, -6.12, 0.94, 0.94), vec2<f32>(6.0, 2.0), 0.0, 0.0); } } } } else { if (x < 14.025) { if (x < 9.945) { return KeyData(vec4<f32>(8.925, -6.12, 0.94, 0.94), vec2<f32>(7.0, 2.0), 0.0, 0.0); } else { if (x < 11.985) { return KeyData(vec4<f32>(10.965, -6.12, 0.94, 0.94), vec2<f32>(8.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(13.005, -6.12, 0.94, 0.94), vec2<f32>(9.0, 2.0), 0.0, 0.0); } } } else { if (x < 18.105) { if (x < 16.065) { return KeyData(vec4<f32>(15.045, -6.12, 0.94, 0.94), vec2<f32>(10.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(17.085, -6.12, 0.94, 0.94), vec2<f32>(11.0, 2.0), 0.0, 0.0); } } else { if (x < 20.145) { return KeyData(vec4<f32>(19.125, -6.12, 0.94, 0.94), vec2<f32>(12.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(21.165, -6.12, 0.94, 0.94), vec2<f32>(13.0, 2.0), 0.0, 0.0); } } } } }
fn rowKey6(x: f32) -> KeyData { if (x < 6.885) { if (x < -1.275) { if (x < -5.355) { return KeyData(vec4<f32>(-6.375, -8.16, 0.94, 0.94), vec2<f32>(0.0, 1.0), 0.0, 0.0); } else { if (x < -3.315) { return KeyData(vec4<f32>(-4.335, -8.16, 0.94, 0.94), vec2<f32>(1.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(-2.295, -8.16, 0.94, 0.94), vec2<f32>(2.0, 1.0), 0.0, 0.0); } } } else { if (x < 2.805) { if (x < 0.765) { return KeyData(vec4<f32>(-0.255, -8.16, 0.94, 0.94), vec2<f32>(3.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(1.785, -8.16, 0.94, 0.94), vec2<f32>(4.0, 1.0), 0.0, 0.0); } } else { if (x < 4.845) { return KeyData(vec4<f32>(3.825, -8.16, 0.94, 0.94), vec2<f32>(5.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(5.865, -8.16, 0.94, 0.94), vec2<f32>(6.0, 1.0), 0.0, 0.0); } } } } else { if (x < 13.005) { if (x < 8.925) { return KeyData(vec4<f32>(7.905, -8.16, 0.94, 0.94), vec2<f32>(7.0, 1.0), 0.0, 0.0); } else { if (x < 10.965) { return KeyData(vec4<f32>(9.945, -8.16, 0.94, 0.94), vec2<f32>(8.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(11.985, -8.16, 0.94, 0.94), vec2<f32>(9.0, 1.0), 0.0, 0.0); } } } else { if (x < 17.085) { if (x < 15.045) { return KeyData(vec4<f32>(14.025, -8.16, 0.94, 0.94), vec2<f32>(10.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(16.065, -8.16, 0.94, 0.94), vec2<f32>(11.0, 1.0), 0.0, 0.0); } } else { if (x < 19.125) { return KeyData(vec4<f32>(18.105, -8.16, 0.94, 0.94), vec2<f32>(12.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(20.655, -8.16, 1.45, 0.94), vec2<f32>(13.0, 1.0), 0.0, 0.0); } } } } }
fn rowKey7(x: f32) -> KeyData { if (x < 7.905) { if (x < -0.255) { if (x < -4.335) { return KeyData(vec4<f32>(-5.865, -10.2, 1.45, 0.94), vec2<f32>(0.0, 0.0), 0.0, 0.0); } else { if (x < -2.295) { return KeyData(vec4<f32>(-3.315, -10.2, 0.94, 0.94), vec2<f32>(1.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(-1.275, -10.2, 0.94, 0.94), vec2<f32>(2.0, 0.0), 0.0, 0.0); } } } else { if (x < 3.825) { if (x < 1.785) { return KeyData(vec4<f32>(0.765, -10.2, 0.94, 0.94), vec2<f32>(3.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(2.805, -10.2, 0.94, 0.94), vec2<f32>(4.0, 0.0), 0.0, 0.0); } } else { if (x < 5.865) { return KeyData(vec4<f32>(4.845, -10.2, 0.94, 0.94), vec2<f32>(5.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(6.885, -10.2, 0.94, 0.94), vec2<f32>(6.0, 0.0), 0.0, 0.0); } } } } else { if (x < 14.025) { if (x < 9.945) { return KeyData(vec4<f32>(8.925, -10.2, 0.94, 0.94), vec2<f32>(7.0, 0.0), 0.0, 0.0); } else { if (x < 11.985) { return KeyData(vec4<f32>(10.965, -10.2, 0.94, 0.94), vec2<f32>(8.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(13.005, -10.2, 0.94, 0.94), vec2<f32>(9.0, 0.0), 0.0, 0.0); } } } else { if (x < 18.105) { if (x < 16.065) { return KeyData(vec4<f32>(15.045, -10.2, 0.94, 0.94), vec2<f32>(10.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(17.085, -10.2, 0.94, 0.94), vec2<f32>(11.0, 0.0), 0.0, 0.0); } } else { if (x < 20.145) { return KeyData(vec4<f32>(19.125, -10.2, 0.94, 0.94), vec2<f32>(12.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4<f32>(21.165, -10.2, 0.94, 0.94), vec2<f32>(13.0, 0.0), 0.0, 1.0); } } } } }

fn keyDistance(p: vec3<f32>, key: KeyData) -> f32 {
  let q = vec2<f32>(rectangle(p.xz - key.bounds.xy, key.bounds.zw, 0.18) + 0.045,
    abs(p.y + keyDepression(key.identity) - 0.09) - 0.15 + 0.045);
  return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - 0.045;
}
fn closestKey(p: vec3<f32>) -> KeyHit {
    var hit = KeyHit(100000.0, rowKey0(p.x));
    if (max(abs(p.z - 0.51) - 0.43, max(16.145 - p.x, p.x - 22.105)) < hit.distance) {
      let key = rowKey0(p.x);
      let distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - 0.0) - 0.94, max(-7.315 - p.x, p.x - 15.985)) < hit.distance) {
      let key = rowKey1(p.x);
      let distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -0.51) - 0.43, max(18.185 - p.x, p.x - 20.065)) < hit.distance) {
      let key = rowKey2(p.x);
      let distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -2.04) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      let key = rowKey3(p.x);
      let distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -4.08) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      let key = rowKey4(p.x);
      let distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -6.12) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      let key = rowKey5(p.x);
      let distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -8.16) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      let key = rowKey6(p.x);
      let distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -10.2) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      let key = rowKey7(p.x);
      let distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
    return hit;
  }
  fn scene(p: vec3<f32>) -> f32 { return closestKey(p).distance; }
fn sampleLegend(point: vec2<f32>) -> f32 {
  var bounds: vec4<f32> = vec4<f32>(-7.315, -11.14, 22.105, 0.94);
  var uv: vec2<f32> = (point - bounds.xy) / (bounds.zw - bounds.xy);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { return 0.0; }
  var size: vec2<f32> = vec2<f32>(textureDimensions(uLegends, 0));
  var texel: vec2<f32> = uv * size - vec2<f32>(0.5);
  var base: vec2<f32> = floor(texel);
  var weight: vec2<f32> = fract(texel);
  var a: vec2<i32> = vec2<i32>(clamp(base, vec2<f32>(0.0), size - vec2<f32>(1.0)));
  var b: vec2<i32> = vec2<i32>(clamp(base + vec2<f32>(1.0, 0.0), vec2<f32>(0.0), size - vec2<f32>(1.0)));
  var c: vec2<i32> = vec2<i32>(clamp(base + vec2<f32>(0.0, 1.0), vec2<f32>(0.0), size - vec2<f32>(1.0)));
  var d: vec2<i32> = vec2<i32>(clamp(base + vec2<f32>(1.0), vec2<f32>(0.0), size - vec2<f32>(1.0)));
  return mix(mix(textureLoad(uLegends, a, 0).r, textureLoad(uLegends, b, 0).r, weight.x),
    mix(textureLoad(uLegends, c, 0).r, textureLoad(uLegends, d, 0).r, weight.x), weight.y);
}
fn normalAt(p: vec3<f32>) -> vec3<f32> {
  var e: vec2<f32> = vec2<f32>(0.0007, 0.0);
  return normalize(vec3<f32>(scene(p + e.xyy) - scene(p - e.xyy),
    scene(p + e.yxy) - scene(p - e.yxy), scene(p + e.yyx) - scene(p - e.yyx)));
}
fn keyLightPosition() -> vec3<f32> {
  var angle: f32 = radians(keycapLogoUniforms.uLightAngle);
  var elevation: f32 = radians(keycapLogoUniforms.uLightElevation);
  return vec3<f32>(cos(angle) * cos(elevation), sin(elevation), sin(angle) * cos(elevation)) * 6.42261629;
}
fn environmentPosition(p: vec3<f32>) -> vec3<f32> {
  var angle: f32 = radians(keycapLogoUniforms.uEnvironmentRotation);
  var c: f32 = cos(angle);
  var s: f32 = sin(angle);
  return vec3<f32>(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
}
fn visibility(p: vec3<f32>, n: vec3<f32>) -> f32 {
  var direction: vec3<f32> = normalize(keyLightPosition() - p);
  var origin: vec3<f32> = p + n * 0.003;
  var t: f32 = 0.008;
  var shadow: f32 = 1.0;
  for (var i = 0; i < 24; i++) {
    var q: vec3<f32> = origin + direction * t;
    if (q.y > 0.25) { break; }
    var d: f32 = scene(q);
    shadow = min(shadow, (5.0 / keycapLogoUniforms.uLightSize) * max(d, 0.0) / t);
    if (d < 0.0002) { break; }
    t += clamp(d, 0.004, 0.12);
  }
  return smoothstep(0.0, 1.0, shadow);
}
fn occlusion(p: vec3<f32>, n: vec3<f32>) -> f32 {
  var sum: f32 = 0.0;
  var weight: f32 = 1.0;
  for (var i = 1; i < 5; i++) {
    var reach: f32 = f32(i) * 0.035;
    sum += max(reach - scene(p + n * reach), 0.0) * weight;
    weight *= 0.6;
  }
  return clamp(1.0 - sum * 6.0, 0.25, 1.0);
}
fn softbox(p: vec3<f32>, ray: vec3<f32>, center: vec3<f32>, size: vec2<f32>, roughness: f32) -> f32 {
  var az: vec3<f32> = normalize(-center);
  var ax: vec3<f32> = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), az));
  var ay: vec3<f32> = cross(az, ax);
  var divisor: f32 = dot(ray, az);
  if (divisor > -0.0001) { return 0.0; }
  var travel: f32 = dot(center - p, az) / divisor;
  if (travel <= 0.0) { return 0.0; }
  var q: vec3<f32> = p + ray * travel - center;
  var uv: vec2<f32> = vec2<f32>(dot(q, ax), dot(q, ay));
  var blur: f32 = 0.008 + roughness * roughness * travel * 0.6;
  var integral: vec2<f32> = (atan((size - uv) / blur) + atan((size + uv) / blur)) / PI;
  return max(integral.x * integral.y, 0.0);
}
fn plastic(p: vec3<f32>, n: vec3<f32>, v: vec3<f32>, base: vec3<f32>, roughness: f32, shadow: f32, ao: f32) -> vec3<f32> {
  var light: vec3<f32> = normalize(keyLightPosition() - p);
  var diffuse: vec3<f32> = vec3<f32>(0.38 * keycapLogoUniforms.uEnvironmentIntensity)
    + keycapLogoUniforms.uLightColor.rgb * (0.62 * keycapLogoUniforms.uLightIntensity * max(dot(n, light), 0.0) * shadow);
  var nv: f32 = max(dot(n, v), 0.0);
  var fresnel: f32 = 0.035 + 0.965 * pow(1.0 - nv, 5.0);
  var reflection: vec3<f32> = reflect(-v, n);
  var key: f32 = softbox(p, reflection, keyLightPosition(), vec2<f32>(2.0, 2.8) * keycapLogoUniforms.uLightSize, roughness);
  var fill: f32 = softbox(p, reflection, environmentPosition(vec3<f32>(-1.25, 4.0, -2.8)), vec2<f32>(0.52, 3.0), roughness);
  var specular: vec3<f32> = vec3<f32>(1.0, 1.025, 1.04) *
    (keycapLogoUniforms.uLightColor.rgb * (key * 1.4 * keycapLogoUniforms.uLightIntensity)
      + (mix(vec3<f32>(1.0), keycapLogoUniforms.uLogoColor.rgb, 0.65) * fill * 2.6 + vec3<f32>(0.012)) * keycapLogoUniforms.uEnvironmentIntensity) * fresnel;
  return base * diffuse * ao + specular * mix(ao, 1.0, 0.3);
}
// Shallow engraved inlay; the SDF gradient supplies the cut wall's normal.
// The 0.0035 depth is intentionally much smaller than the molded cap bevel.
fn engraving(p: vec2<f32>, top: f32) -> vec4<f32> {
  var scale: f32 = 1.20 * keycapLogoUniforms.uLogoScale;
  var field: vec3<f32> = sampleSvgField(p / scale + vec2<f32>(0.5)).rgb;
  var width: f32 = 0.008;
  var t: f32 = clamp(-field.x * scale / width, 0.0, 1.0);
  var inset: f32 = t * t * (3.0 - 2.0 * t);
  var slope: f32 = 0.0035 * 6.0 * t * (1.0 - t) / width;
  return vec4<f32>(top - 0.0035 * inset, normalize(vec3<f32>(-field.y * slope, 1.0, -field.z * slope)));
}
fn shade(position: vec3<f32>, ro: vec3<f32>, aa: f32) -> vec3<f32> {
  var p: vec3<f32> = position;
  var key: KeyData = closestKey(p).key;
  var cell: vec2<f32> = key.identity;
  let isBacklitKey = all(cell == rowKey1(0.0).identity);
  var local: vec2<f32> = p.xz - key.bounds.xy;
  var geometric: vec3<f32> = normalAt(p);
  var topFace: f32 = smoothstep(0.98, 0.9999, geometric.y);
  var central: f32 = key.logo;
  if (geometric.y > 0.9999) {
    var ray: vec3<f32> = normalize(p - ro);
    var top: f32 = 0.24 - keyDepression(cell);
    // Refine the planar hit exactly: raymarch tolerance must not change the
    // grain phase while a cap moves. The logo then solves its shallow recess.
    p += ray * ((top - p.y) / min(ray.y, -0.1));
    geometric = vec3<f32>(0.0, 1.0, 0.0);
    if (central > 0.5) {
      for (var i = 0; i < 4; i++) {
        var surface: vec4<f32> = engraving(p.xz - key.bounds.xy, top);
        p += ray * ((surface.x - p.y) / min(ray.y, -0.1));
      }
      geometric = engraving(p.xz - key.bounds.xy, top).yzw;
    }
  }
  // Molded micro-grain: two continuous bands, filtered at the actual render
  // footprint. The grain perturbs lighting, rather than overlaying white noise.
  // Undo the key's rigid translation before sampling its molded material.
  // World XZ keeps each key's original seed; rest Y anchors tops and sidewalls.
  var restY: f32 = p.y + keyDepression(cell);
  var grainUV: vec2<f32> = p.xz + vec2<f32>(restY * 0.7, restY * 0.4);
  var coarse: vec3<f32> = noiseGradient(grainUV * 115.0);
  var fine: vec3<f32> = noiseGradient(grainUV * 260.0);
  var grainFootprint: f32 = aa / sin(1.06);
  var filterA: f32 = exp(-grainFootprint * grainFootprint * 13225.0 * 0.35);
  var filterB: f32 = exp(-grainFootprint * grainFootprint * 67600.0 * 0.35);
  var bump: vec2<f32> = coarse.yz * (0.085 * filterA) + fine.yz * (0.032 * filterB);
  var n: vec3<f32> = normalize(geometric + vec3<f32>(bump.x, 0.0, bump.y));
  var v: vec3<f32> = normalize(ro - p);
  var shadow: f32 = visibility(p, geometric);
  var ao: f32 = occlusion(p, geometric);
  var grain: f32 = (coarse.x - 0.5) * 0.055 * filterA + (fine.x - 0.5) * 0.025 * filterB;
  var body: vec3<f32> = keycapLogoUniforms.uKeyColor.rgb * (1.0 + grain);
  var color: vec3<f32> = plastic(p, n, v, body, keycapLogoUniforms.uRoughness, shadow, ao);
  if (key.sensor > 0.5) {
    var radius: f32 = length(local);
    var disk: f32 = (1.0 - smoothstep(0.64 - aa, 0.64 + aa, radius)) * topFace;
    var ring: f32 = 1.0 - smoothstep(0.006, 0.006 + aa, abs(radius - 0.64));
    var sensor: vec3<f32> = plastic(p, geometric, v, keycapLogoUniforms.uKeyColor.rgb * 0.90, 0.24, shadow, ao);
    color = mix(color, sensor, disk) * (1.0 - ring * topFace * 0.28);
  }
  if (central < 0.5) {
    var coverage: f32 = sampleLegend(p.xz) * topFace;
    var legend: vec3<f32> = plastic(p, geometric, v, keycapLogoUniforms.uLegendColor.rgb * 0.78, 0.26, shadow, ao);
    color = mix(color, legend, coverage);
  }
  if (central > 0.5) {
    // A recessed light guide follows the sidewall below the bevel of the logo key.
    let halfWidth = 0.5 * keycapLogoUniforms.uSideLightBandWidth;
    let band = 1.0 - smoothstep(halfWidth, halfWidth + aa, abs(restY - keycapLogoUniforms.uSideLightBandHeight));
    let facing = max(dot(geometric.xz, vec2<f32>(-0.60, 0.80)), 0.0);
    color += keycapLogoUniforms.uSideLightColor.rgb * (keycapLogoUniforms.uSideLightBandIntensity * band * facing * ao * keyBacklight(cell));
    let logoScale = 1.20 * keycapLogoUniforms.uLogoScale;
    let uv = (p.xz - key.bounds.xy) / logoScale + vec2<f32>(0.5);
    let distanceToInk = sampleSvgField(uv).x;
    let logo = (1.0 - smoothstep(-aa / 1.20, aa / 1.20, distanceToInk)) * topFace;
    var gloss: vec3<f32> = plastic(p, geometric, v, keycapLogoUniforms.uLogoColor.rgb, 0.14, shadow, ao);
    var nv: f32 = max(dot(geometric, v), 0.0);
    var clearcoat: f32 = softbox(p, reflect(-v, geometric), environmentPosition(vec3<f32>(0.8, 3.8, -2.0)), vec2<f32>(0.28, 1.5), 0.14)
      * (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * 3.0 * keycapLogoUniforms.uEnvironmentIntensity;
    gloss = mix(gloss, vec3<f32>(1.0), clamp(clearcoat, 0.0, 0.22));
    color = mix(color, gloss, logo);
    if (isBacklitKey) {
      let violet = keycapLogoUniforms.uLogoColor.rgb;
      let spill = sampleSvgField(uv * 0.5 + vec2<f32>(0.25)).a;
      color += logo * (0.95 * mix(violet, vec3<f32>(1.0), 0.10) + 0.28 * violet);
      color += (1.0 - logo) * spill * 0.52 * max(geometric.y, 0.0) * violet;
    }
  }
  return color;
}
// Light from the rounded skirt of the logo key at the camera origin.
fn logoBacklight(p: vec3<f32>) -> vec3<f32> {
  let key = rowKey1(0.0);
  let edge = abs(rectangle(p.xz - key.bounds.xy, key.bounds.zw, 0.18));
  let height = max(p.y - 0.02, 0.0);
  let strip = exp2(-42.0 * edge - 54.0 * abs(height - 0.064));
  let spill = exp2(-(edge + 1.5 * height) / keycapLogoUniforms.uSideLightGlowSpread);
  let tint = keycapLogoUniforms.uSideLightColor.rgb;
  return keyBacklight(key.identity) * (keycapLogoUniforms.uSideLightRimIntensity * strip * mix(tint, vec3<f32>(1.0), 0.15)
    + keycapLogoUniforms.uSideLightGlowIntensity * spill * tint);
}

fn render(uv: vec2<f32>) -> vec3<f32> {
  var aspect: f32 = keycapLogoUniforms.uResolution.x / max(keycapLogoUniforms.uResolution.y, 1.0);
  var rd: vec3<f32> = -vec3<f32>(sin(-0.32) * cos(1.06), sin(1.06), cos(-0.32) * cos(1.06));
  var right: vec3<f32> = normalize(cross(rd, vec3<f32>(0.0, 1.0, 0.0)));
  var up: vec3<f32> = cross(right, rd);
  var screen: vec2<f32> = vec2<f32>((uv.x - 0.5 - keycapLogoUniforms.uOffsetX) * aspect, 0.5 + keycapLogoUniforms.uOffsetY - uv.y) * 2.8 / keycapLogoUniforms.uScale;
  var ro: vec3<f32> = vec3<f32>(0.0, 0.10, 0.0) - rd * 5.0 + right * (screen.x + keycapLogoUniforms.uCameraX) + up * (screen.y + keycapLogoUniforms.uCameraY);
  var aa: f32 = 2.8 / (max(keycapLogoUniforms.uRenderResolution.y, 1.0) * keycapLogoUniforms.uScale);
  var travel: f32 = (0.241 - ro.y) / rd.y;
  var limit: f32 = (0.02 - ro.y) / rd.y;
  var ground: vec3<f32> = ro + rd * limit;
  var surface = ground;
  var shadow: f32 = visibility(ground, vec3<f32>(0.0, 1.0, 0.0));
  var contact: f32 = occlusion(ground, vec3<f32>(0.0, 1.0, 0.0));
  var color: vec3<f32> = keycapLogoUniforms.uBackgroundColor.rgb * (vec3<f32>(0.55 * keycapLogoUniforms.uEnvironmentIntensity) + keycapLogoUniforms.uLightColor.rgb * (0.45 * keycapLogoUniforms.uLightIntensity * shadow)) * contact;
  for (var i = 0; i < 96; i++) {
    if (travel > limit) { break; }
    var p: vec3<f32> = ro + rd * travel;
    var distance: f32 = scene(p);
    if (distance < 0.00018) {
      surface = p;
      color = shade(p, ro, aa);
      break;
    }
    travel += max(distance * 0.85, 0.0001);
  }
  return (color + logoBacklight(surface)) * keycapLogoUniforms.uExposure;
}

@fragment fn mainFragment(input: VertexOutput) -> @location(0) vec4<f32> {
 return vec4<f32>(render(input.uv), 1.0);
}
