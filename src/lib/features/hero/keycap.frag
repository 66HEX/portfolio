#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uSdf;
uniform sampler2D uLegends;
uniform float uTime;
uniform vec2 uResolution;
uniform float uScale;
uniform float uOffsetX;
uniform float uOffsetY;
uniform float uCameraX;
uniform float uCameraY;
uniform float uLogoScale;
uniform float uFontSize;
uniform float uLetterSpacing;
uniform vec4 uBackgroundColor;
uniform vec4 uKeyColor;
uniform vec4 uLogoColor;
uniform vec4 uLegendColor;
uniform float uRoughness;
uniform float uLightAngle;
uniform float uLightElevation;
uniform float uLightIntensity;
uniform float uLightSize;
uniform vec4 uLightColor;
uniform float uEnvironmentRotation;
uniform float uEnvironmentIntensity;
uniform float uExposure;
uniform vec2 uPressedKey;
uniform float uPress;
uniform vec4 uSideLightColor;
uniform float uSideLightIntensity;
uniform float uSideLightBandIntensity;
uniform float uSideLightBandWidth;
uniform float uSideLightBandHeight;
uniform float uSideLightRimIntensity;
uniform float uSideLightGlowIntensity;
uniform float uSideLightGlowSpread;
uniform float uBacklight;
uniform vec2 uRenderResolution;
uniform float uPixelRatio;
vec4 sampleSvgField(vec2 uv) {
	if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
		return vec4(1.0, 0.0, 0.0, 0.0);
	}
	vec2 size = vec2(textureSize(uSdf, 0));
	vec2 texel = uv * size - 0.5;
	vec2 base = floor(texel);
	vec2 fraction = fract(texel);
	ivec2 p0 = ivec2(clamp(base, vec2(0.0), size - 1.0));
	ivec2 p1 = ivec2(clamp(base + vec2(1.0, 0.0), vec2(0.0), size - 1.0));
	ivec2 p2 = ivec2(clamp(base + vec2(0.0, 1.0), vec2(0.0), size - 1.0));
	ivec2 p3 = ivec2(clamp(base + vec2(1.0, 1.0), vec2(0.0), size - 1.0));
	vec4 a = texelFetch(uSdf, p0, 0);
	vec4 b = texelFetch(uSdf, p1, 0);
	vec4 c = texelFetch(uSdf, p2, 0);
	vec4 d = texelFetch(uSdf, p3, 0);
	return mix(mix(a, b, fraction.x), mix(c, d, fraction.x), fraction.y);
}


float noiseCell(vec2 point) {
  uvec2 cell = uvec2(ivec2(point));
  uint value = (cell.x * 1597334677u) ^ (cell.y * 3812015801u);
  value = (value ^ (value >> 16u)) * 2246822519u;
  value = (value ^ (value >> 13u)) * 3266489917u;
  value ^= value >> 16u;
  return float(value >> 8u) / 16777216.0;
}

vec3 noiseGradient(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 curve = local * local * local * (local * (local * 6.0 - 15.0) + 10.0);
  vec2 derivative = 30.0 * local * local * (local - 1.0) * (local - 1.0);
  float a = noiseCell(cell);
  float b = noiseCell(cell + vec2(1.0, 0.0));
  float c = noiseCell(cell + vec2(0.0, 1.0));
  float d = noiseCell(cell + vec2(1.0));
  return vec3(mix(mix(a, b, curve.x), mix(c, d, curve.x), curve.y),
    mix(b - a, d - c, curve.y) * derivative.x,
    mix(c - a, d - b, curve.x) * derivative.y);
}

const float PI = 3.14159265359;
float rectangle(vec2 p, vec2 size, float radius) {
  vec2 q = abs(p) - size + vec2(radius);
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}
float keyDepression(vec2 cell) {
  return (1.0 - step(0.5, length(cell - uPressedKey))) * uPress * 0.10;
}
float keyBacklight(vec2 cell) {
  return uSideLightIntensity * (all(equal(cell, uPressedKey)) ? uBacklight : 1.0);
}
struct KeyData { vec4 bounds; vec2 identity; float logo; float sensor; };
struct KeyHit { float distance; KeyData key; };
KeyData rowKey0(float x) { if (x < 18.105) { return KeyData(vec4(17.085, 0.51, 0.94, 0.43), vec2(7.0, 5.0), 0.0, 0.0); } else { if (x < 20.145) { return KeyData(vec4(19.125, 0.51, 0.94, 0.43), vec2(9.0, 5.0), 0.0, 0.0); } else { return KeyData(vec4(21.165, 0.51, 0.94, 0.43), vec2(10.0, 5.0), 0.0, 0.0); } } }
KeyData rowKey1(float x) { if (x < -1.275) { if (x < -5.355) { return KeyData(vec4(-6.375, 0.0, 0.94, 0.94), vec2(0.0, 5.0), 0.0, 0.0); } else { if (x < -3.315) { return KeyData(vec4(-4.335, 0.0, 0.94, 0.94), vec2(1.0, 5.0), 0.0, 0.0); } else { return KeyData(vec4(-2.295, 0.0, 0.94, 0.94), vec2(2.0, 5.0), 0.0, 0.0); } } } else { if (x < 11.475) { if (x < 1.275) { return KeyData(vec4(0.0, 0.0, 1.195, 0.94), vec2(3.0, 5.0), 1.0, 0.0); } else { return KeyData(vec4(6.375, 0.0, 5.02, 0.94), vec2(4.0, 5.0), 0.0, 0.0); } } else { if (x < 14.025) { return KeyData(vec4(12.75, 0.0, 1.195, 0.94), vec2(5.0, 5.0), 1.0, 0.0); } else { return KeyData(vec4(15.045, 0.0, 0.94, 0.94), vec2(6.0, 5.0), 0.0, 0.0); } } } }
KeyData rowKey2(float x) { return KeyData(vec4(19.125, -0.51, 0.94, 0.43), vec2(8.0, 5.0), 0.0, 0.0); }
KeyData rowKey3(float x) { if (x < 7.395) { if (x < 1.275) { if (x < -2.805) { return KeyData(vec4(-5.1, -2.04, 2.215, 0.94), vec2(0.0, 4.0), 0.0, 0.0); } else { if (x < -0.765) { return KeyData(vec4(-1.785, -2.04, 0.94, 0.94), vec2(1.0, 4.0), 0.0, 0.0); } else { return KeyData(vec4(0.255, -2.04, 0.94, 0.94), vec2(2.0, 4.0), 0.0, 0.0); } } } else { if (x < 3.315) { return KeyData(vec4(2.295, -2.04, 0.94, 0.94), vec2(3.0, 4.0), 0.0, 0.0); } else { if (x < 5.355) { return KeyData(vec4(4.335, -2.04, 0.94, 0.94), vec2(4.0, 4.0), 0.0, 0.0); } else { return KeyData(vec4(6.375, -2.04, 0.94, 0.94), vec2(5.0, 4.0), 0.0, 0.0); } } } } else { if (x < 13.515) { if (x < 9.435) { return KeyData(vec4(8.415, -2.04, 0.94, 0.94), vec2(6.0, 4.0), 0.0, 0.0); } else { if (x < 11.475) { return KeyData(vec4(10.455, -2.04, 0.94, 0.94), vec2(7.0, 4.0), 0.0, 0.0); } else { return KeyData(vec4(12.495, -2.04, 0.94, 0.94), vec2(8.0, 4.0), 0.0, 0.0); } } } else { if (x < 15.555) { return KeyData(vec4(14.535, -2.04, 0.94, 0.94), vec2(9.0, 4.0), 0.0, 0.0); } else { if (x < 17.595) { return KeyData(vec4(16.575, -2.04, 0.94, 0.94), vec2(10.0, 4.0), 0.0, 0.0); } else { return KeyData(vec4(19.89, -2.04, 2.215, 0.94), vec2(11.0, 4.0), 0.0, 0.0); } } } } }
KeyData rowKey4(float x) { if (x < 6.375) { if (x < 0.255) { if (x < -3.825) { return KeyData(vec4(-5.61, -4.08, 1.705, 0.94), vec2(0.0, 3.0), 0.0, 0.0); } else { if (x < -1.785) { return KeyData(vec4(-2.805, -4.08, 0.94, 0.94), vec2(1.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4(-0.765, -4.08, 0.94, 0.94), vec2(2.0, 3.0), 0.0, 0.0); } } } else { if (x < 2.295) { return KeyData(vec4(1.275, -4.08, 0.94, 0.94), vec2(3.0, 3.0), 0.0, 0.0); } else { if (x < 4.335) { return KeyData(vec4(3.315, -4.08, 0.94, 0.94), vec2(4.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4(5.355, -4.08, 0.94, 0.94), vec2(5.0, 3.0), 0.0, 0.0); } } } } else { if (x < 12.495) { if (x < 8.415) { return KeyData(vec4(7.395, -4.08, 0.94, 0.94), vec2(6.0, 3.0), 0.0, 0.0); } else { if (x < 10.455) { return KeyData(vec4(9.435, -4.08, 0.94, 0.94), vec2(7.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4(11.475, -4.08, 0.94, 0.94), vec2(8.0, 3.0), 0.0, 0.0); } } } else { if (x < 16.575) { if (x < 14.535) { return KeyData(vec4(13.515, -4.08, 0.94, 0.94), vec2(9.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4(15.555, -4.08, 0.94, 0.94), vec2(10.0, 3.0), 0.0, 0.0); } } else { if (x < 18.615) { return KeyData(vec4(17.595, -4.08, 0.94, 0.94), vec2(11.0, 3.0), 0.0, 0.0); } else { return KeyData(vec4(20.4, -4.08, 1.705, 0.94), vec2(12.0, 3.0), 0.0, 0.0); } } } } }
KeyData rowKey5(float x) { if (x < 7.905) { if (x < -0.255) { if (x < -4.335) { return KeyData(vec4(-5.865, -6.12, 1.45, 0.94), vec2(0.0, 2.0), 0.0, 0.0); } else { if (x < -2.295) { return KeyData(vec4(-3.315, -6.12, 0.94, 0.94), vec2(1.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4(-1.275, -6.12, 0.94, 0.94), vec2(2.0, 2.0), 0.0, 0.0); } } } else { if (x < 3.825) { if (x < 1.785) { return KeyData(vec4(0.765, -6.12, 0.94, 0.94), vec2(3.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4(2.805, -6.12, 0.94, 0.94), vec2(4.0, 2.0), 0.0, 0.0); } } else { if (x < 5.865) { return KeyData(vec4(4.845, -6.12, 0.94, 0.94), vec2(5.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4(6.885, -6.12, 0.94, 0.94), vec2(6.0, 2.0), 0.0, 0.0); } } } } else { if (x < 14.025) { if (x < 9.945) { return KeyData(vec4(8.925, -6.12, 0.94, 0.94), vec2(7.0, 2.0), 0.0, 0.0); } else { if (x < 11.985) { return KeyData(vec4(10.965, -6.12, 0.94, 0.94), vec2(8.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4(13.005, -6.12, 0.94, 0.94), vec2(9.0, 2.0), 0.0, 0.0); } } } else { if (x < 18.105) { if (x < 16.065) { return KeyData(vec4(15.045, -6.12, 0.94, 0.94), vec2(10.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4(17.085, -6.12, 0.94, 0.94), vec2(11.0, 2.0), 0.0, 0.0); } } else { if (x < 20.145) { return KeyData(vec4(19.125, -6.12, 0.94, 0.94), vec2(12.0, 2.0), 0.0, 0.0); } else { return KeyData(vec4(21.165, -6.12, 0.94, 0.94), vec2(13.0, 2.0), 0.0, 0.0); } } } } }
KeyData rowKey6(float x) { if (x < 6.885) { if (x < -1.275) { if (x < -5.355) { return KeyData(vec4(-6.375, -8.16, 0.94, 0.94), vec2(0.0, 1.0), 0.0, 0.0); } else { if (x < -3.315) { return KeyData(vec4(-4.335, -8.16, 0.94, 0.94), vec2(1.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4(-2.295, -8.16, 0.94, 0.94), vec2(2.0, 1.0), 0.0, 0.0); } } } else { if (x < 2.805) { if (x < 0.765) { return KeyData(vec4(-0.255, -8.16, 0.94, 0.94), vec2(3.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4(1.785, -8.16, 0.94, 0.94), vec2(4.0, 1.0), 0.0, 0.0); } } else { if (x < 4.845) { return KeyData(vec4(3.825, -8.16, 0.94, 0.94), vec2(5.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4(5.865, -8.16, 0.94, 0.94), vec2(6.0, 1.0), 0.0, 0.0); } } } } else { if (x < 13.005) { if (x < 8.925) { return KeyData(vec4(7.905, -8.16, 0.94, 0.94), vec2(7.0, 1.0), 0.0, 0.0); } else { if (x < 10.965) { return KeyData(vec4(9.945, -8.16, 0.94, 0.94), vec2(8.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4(11.985, -8.16, 0.94, 0.94), vec2(9.0, 1.0), 0.0, 0.0); } } } else { if (x < 17.085) { if (x < 15.045) { return KeyData(vec4(14.025, -8.16, 0.94, 0.94), vec2(10.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4(16.065, -8.16, 0.94, 0.94), vec2(11.0, 1.0), 0.0, 0.0); } } else { if (x < 19.125) { return KeyData(vec4(18.105, -8.16, 0.94, 0.94), vec2(12.0, 1.0), 0.0, 0.0); } else { return KeyData(vec4(20.655, -8.16, 1.45, 0.94), vec2(13.0, 1.0), 0.0, 0.0); } } } } }
KeyData rowKey7(float x) { if (x < 7.905) { if (x < -0.255) { if (x < -4.335) { return KeyData(vec4(-5.865, -10.2, 1.45, 0.94), vec2(0.0, 0.0), 0.0, 0.0); } else { if (x < -2.295) { return KeyData(vec4(-3.315, -10.2, 0.94, 0.94), vec2(1.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4(-1.275, -10.2, 0.94, 0.94), vec2(2.0, 0.0), 0.0, 0.0); } } } else { if (x < 3.825) { if (x < 1.785) { return KeyData(vec4(0.765, -10.2, 0.94, 0.94), vec2(3.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4(2.805, -10.2, 0.94, 0.94), vec2(4.0, 0.0), 0.0, 0.0); } } else { if (x < 5.865) { return KeyData(vec4(4.845, -10.2, 0.94, 0.94), vec2(5.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4(6.885, -10.2, 0.94, 0.94), vec2(6.0, 0.0), 0.0, 0.0); } } } } else { if (x < 14.025) { if (x < 9.945) { return KeyData(vec4(8.925, -10.2, 0.94, 0.94), vec2(7.0, 0.0), 0.0, 0.0); } else { if (x < 11.985) { return KeyData(vec4(10.965, -10.2, 0.94, 0.94), vec2(8.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4(13.005, -10.2, 0.94, 0.94), vec2(9.0, 0.0), 0.0, 0.0); } } } else { if (x < 18.105) { if (x < 16.065) { return KeyData(vec4(15.045, -10.2, 0.94, 0.94), vec2(10.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4(17.085, -10.2, 0.94, 0.94), vec2(11.0, 0.0), 0.0, 0.0); } } else { if (x < 20.145) { return KeyData(vec4(19.125, -10.2, 0.94, 0.94), vec2(12.0, 0.0), 0.0, 0.0); } else { return KeyData(vec4(21.165, -10.2, 0.94, 0.94), vec2(13.0, 0.0), 0.0, 1.0); } } } } }

float keyDistance(vec3 p, KeyData key) {
  vec2 q = vec2(rectangle(p.xz - key.bounds.xy, key.bounds.zw, 0.18) + 0.045,
    abs(p.y + keyDepression(key.identity) - 0.09) - 0.15 + 0.045);
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - 0.045;
}
KeyHit closestKey(vec3 p) {
    KeyHit hit = KeyHit(100000.0, rowKey0(p.x));
    if (max(abs(p.z - 0.51) - 0.43, max(16.145 - p.x, p.x - 22.105)) < hit.distance) {
      KeyData key = rowKey0(p.x);
      float distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - 0.0) - 0.94, max(-7.315 - p.x, p.x - 15.985)) < hit.distance) {
      KeyData key = rowKey1(p.x);
      float distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -0.51) - 0.43, max(18.185 - p.x, p.x - 20.065)) < hit.distance) {
      KeyData key = rowKey2(p.x);
      float distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -2.04) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      KeyData key = rowKey3(p.x);
      float distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -4.08) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      KeyData key = rowKey4(p.x);
      float distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -6.12) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      KeyData key = rowKey5(p.x);
      float distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -8.16) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      KeyData key = rowKey6(p.x);
      float distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
if (max(abs(p.z - -10.2) - 0.94, max(-7.315 - p.x, p.x - 22.105)) < hit.distance) {
      KeyData key = rowKey7(p.x);
      float distance = keyDistance(p, key);
      if (distance < hit.distance) { hit = KeyHit(distance, key); }
    }
    return hit;
  }
  float scene(vec3 p) { return closestKey(p).distance; }
float sampleLegend(vec2 point) {
  vec4 bounds = vec4(-7.315, -11.14, 22.105, 0.94);
  vec2 uv = (point - bounds.xy) / (bounds.zw - bounds.xy);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { return 0.0; }
  vec2 size = vec2(textureSize(uLegends, 0));
  vec2 texel = uv * size - vec2(0.5);
  vec2 base = floor(texel);
  vec2 weight = fract(texel);
  ivec2 a = ivec2(clamp(base, vec2(0.0), size - vec2(1.0)));
  ivec2 b = ivec2(clamp(base + vec2(1.0, 0.0), vec2(0.0), size - vec2(1.0)));
  ivec2 c = ivec2(clamp(base + vec2(0.0, 1.0), vec2(0.0), size - vec2(1.0)));
  ivec2 d = ivec2(clamp(base + vec2(1.0), vec2(0.0), size - vec2(1.0)));
  return mix(mix(texelFetch(uLegends, a, 0).r, texelFetch(uLegends, b, 0).r, weight.x),
    mix(texelFetch(uLegends, c, 0).r, texelFetch(uLegends, d, 0).r, weight.x), weight.y);
}
vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.0007, 0.0);
  return normalize(vec3(scene(p + e.xyy) - scene(p - e.xyy),
    scene(p + e.yxy) - scene(p - e.yxy), scene(p + e.yyx) - scene(p - e.yyx)));
}
vec3 keyLightPosition() {
  float angle = radians(uLightAngle);
  float elevation = radians(uLightElevation);
  return vec3(cos(angle) * cos(elevation), sin(elevation), sin(angle) * cos(elevation)) * 6.42261629;
}
vec3 environmentPosition(vec3 p) {
  float angle = radians(uEnvironmentRotation);
  float c = cos(angle);
  float s = sin(angle);
  return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
}
float visibility(vec3 p, vec3 n) {
  vec3 direction = normalize(keyLightPosition() - p);
  vec3 origin = p + n * 0.003;
  float t = 0.008;
  float shadow = 1.0;
  for (int i = 0; i < 24; i++) {
    vec3 q = origin + direction * t;
    if (q.y > 0.25) { break; }
    float d = scene(q);
    shadow = min(shadow, (5.0 / uLightSize) * max(d, 0.0) / t);
    if (d < 0.0002) { break; }
    t += clamp(d, 0.004, 0.12);
  }
  return smoothstep(0.0, 1.0, shadow);
}
float occlusion(vec3 p, vec3 n) {
  float sum = 0.0;
  float weight = 1.0;
  for (int i = 1; i < 5; i++) {
    float reach = float(i) * 0.035;
    sum += max(reach - scene(p + n * reach), 0.0) * weight;
    weight *= 0.6;
  }
  return clamp(1.0 - sum * 6.0, 0.25, 1.0);
}
float softbox(vec3 p, vec3 ray, vec3 center, vec2 size, float roughness) {
  vec3 az = normalize(-center);
  vec3 ax = normalize(cross(vec3(0.0, 1.0, 0.0), az));
  vec3 ay = cross(az, ax);
  float divisor = dot(ray, az);
  if (divisor > -0.0001) { return 0.0; }
  float travel = dot(center - p, az) / divisor;
  if (travel <= 0.0) { return 0.0; }
  vec3 q = p + ray * travel - center;
  vec2 uv = vec2(dot(q, ax), dot(q, ay));
  float blur = 0.008 + roughness * roughness * travel * 0.6;
  vec2 integral = (atan((size - uv) / blur) + atan((size + uv) / blur)) / PI;
  return max(integral.x * integral.y, 0.0);
}
vec3 plastic(vec3 p, vec3 n, vec3 v, vec3 base, float roughness, float shadow, float ao) {
  vec3 light = normalize(keyLightPosition() - p);
  vec3 diffuse = vec3(0.38 * uEnvironmentIntensity)
    + uLightColor.rgb * (0.62 * uLightIntensity * max(dot(n, light), 0.0) * shadow);
  float nv = max(dot(n, v), 0.0);
  float fresnel = 0.035 + 0.965 * pow(1.0 - nv, 5.0);
  vec3 reflection = reflect(-v, n);
  float key = softbox(p, reflection, keyLightPosition(), vec2(2.0, 2.8) * uLightSize, roughness);
  float fill = softbox(p, reflection, environmentPosition(vec3(-1.25, 4.0, -2.8)), vec2(0.52, 3.0), roughness);
  vec3 specular = vec3(1.0, 1.025, 1.04) *
    (uLightColor.rgb * (key * 1.4 * uLightIntensity)
      + (mix(vec3(1.0), uLogoColor.rgb, 0.65) * fill * 2.6 + vec3(0.012)) * uEnvironmentIntensity) * fresnel;
  return base * diffuse * ao + specular * mix(ao, 1.0, 0.3);
}
// Shallow engraved inlay; the SDF gradient supplies the cut wall's normal.
// The 0.0035 depth is intentionally much smaller than the molded cap bevel.
vec4 engraving(vec2 p, float top) {
  float scale = 1.20 * uLogoScale;
  vec3 field = sampleSvgField(p / scale + vec2(0.5)).rgb;
  float width = 0.008;
  float t = clamp(-field.x * scale / width, 0.0, 1.0);
  float inset = t * t * (3.0 - 2.0 * t);
  float slope = 0.0035 * 6.0 * t * (1.0 - t) / width;
  return vec4(top - 0.0035 * inset, normalize(vec3(-field.y * slope, 1.0, -field.z * slope)));
}
vec3 shade(vec3 position, vec3 ro, float aa) {
  vec3 p = position;
  KeyData key = closestKey(p).key;
  vec2 cell = key.identity;
  bool isBacklitKey = all(equal(cell, rowKey1(0.0).identity));
  vec2 local = p.xz - key.bounds.xy;
  vec3 geometric = normalAt(p);
  float topFace = smoothstep(0.98, 0.9999, geometric.y);
  float central = key.logo;
  if (geometric.y > 0.9999) {
    vec3 ray = normalize(p - ro);
    float top = 0.24 - keyDepression(cell);
    // Refine the planar hit exactly: raymarch tolerance must not change the
    // grain phase while a cap moves. The logo then solves its shallow recess.
    p += ray * ((top - p.y) / min(ray.y, -0.1));
    geometric = vec3(0.0, 1.0, 0.0);
    if (central > 0.5) {
      for (int i = 0; i < 4; i++) {
        vec4 surface = engraving(p.xz - key.bounds.xy, top);
        p += ray * ((surface.x - p.y) / min(ray.y, -0.1));
      }
      geometric = engraving(p.xz - key.bounds.xy, top).yzw;
    }
  }
  // Molded micro-grain: two continuous bands, filtered at the actual render
  // footprint. The grain perturbs lighting, rather than overlaying white noise.
  // Undo the key's rigid translation before sampling its molded material.
  // World XZ keeps each key's original seed; rest Y anchors tops and sidewalls.
  float restY = p.y + keyDepression(cell);
  vec2 grainUV = p.xz + vec2(restY * 0.7, restY * 0.4);
  vec3 coarse = noiseGradient(grainUV * 115.0);
  vec3 fine = noiseGradient(grainUV * 260.0);
  float grainFootprint = aa / sin(1.06);
  float filterA = exp(-grainFootprint * grainFootprint * 13225.0 * 0.35);
  float filterB = exp(-grainFootprint * grainFootprint * 67600.0 * 0.35);
  vec2 bump = coarse.yz * (0.085 * filterA) + fine.yz * (0.032 * filterB);
  vec3 n = normalize(geometric + vec3(bump.x, 0.0, bump.y));
  vec3 v = normalize(ro - p);
  float shadow = visibility(p, geometric);
  float ao = occlusion(p, geometric);
  float grain = (coarse.x - 0.5) * 0.055 * filterA + (fine.x - 0.5) * 0.025 * filterB;
  vec3 body = uKeyColor.rgb * (1.0 + grain);
  vec3 color = plastic(p, n, v, body, uRoughness, shadow, ao);
  if (key.sensor > 0.5) {
    float radius = length(local);
    float disk = (1.0 - smoothstep(0.64 - aa, 0.64 + aa, radius)) * topFace;
    float ring = 1.0 - smoothstep(0.006, 0.006 + aa, abs(radius - 0.64));
    vec3 sensor = plastic(p, geometric, v, uKeyColor.rgb * 0.90, 0.24, shadow, ao);
    color = mix(color, sensor, disk) * (1.0 - ring * topFace * 0.28);
  }
  if (central < 0.5) {
    float coverage = sampleLegend(p.xz) * topFace;
    vec3 legend = plastic(p, geometric, v, uLegendColor.rgb * 0.78, 0.26, shadow, ao);
    color = mix(color, legend, coverage);
  }
  if (central > 0.5) {
    // A recessed light guide follows the sidewall below the bevel of the logo key.
    float halfWidth = 0.5 * uSideLightBandWidth;
    float band = 1.0 - smoothstep(halfWidth, halfWidth + aa, abs(restY - uSideLightBandHeight));
    float facing = max(dot(geometric.xz, vec2(-0.60, 0.80)), 0.0);
    color += uSideLightColor.rgb * (uSideLightBandIntensity * band * facing * ao * keyBacklight(cell));
    float logoScale = 1.20 * uLogoScale;
    vec2 uv = (p.xz - key.bounds.xy) / logoScale + vec2(0.5);
    float distanceToInk = sampleSvgField(uv).x;
    float logo = (1.0 - smoothstep(-aa / 1.20, aa / 1.20, distanceToInk)) * topFace;
    vec3 gloss = plastic(p, geometric, v, uLogoColor.rgb, 0.14, shadow, ao);
    float nv = max(dot(geometric, v), 0.0);
    float clearcoat = softbox(p, reflect(-v, geometric), environmentPosition(vec3(0.8, 3.8, -2.0)), vec2(0.28, 1.5), 0.14)
      * (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * 3.0 * uEnvironmentIntensity;
    gloss = mix(gloss, vec3(1.0), clamp(clearcoat, 0.0, 0.22));
    color = mix(color, gloss, logo);
    if (isBacklitKey) {
      vec3 violet = uLogoColor.rgb;
      float spill = sampleSvgField(uv * 0.5 + vec2(0.25)).a;
      color += logo * (0.95 * mix(violet, vec3(1.0), 0.10) + 0.28 * violet);
      color += (1.0 - logo) * spill * 0.52 * max(geometric.y, 0.0) * violet;
    }
  }
  return color;
}
// Light from the rounded skirt of the logo key at the camera origin.
vec3 logoBacklight(vec3 p) {
  KeyData key = rowKey1(0.0);
  float edge = abs(rectangle(p.xz - key.bounds.xy, key.bounds.zw, 0.18));
  float height = max(p.y - 0.02, 0.0);
  float strip = exp2(-42.0 * edge - 54.0 * abs(height - 0.064));
  float spill = exp2(-(edge + 1.5 * height) / uSideLightGlowSpread);
  vec3 tint = uSideLightColor.rgb;
  return keyBacklight(key.identity) * (uSideLightRimIntensity * strip * mix(tint, vec3(1.0), 0.15)
    + uSideLightGlowIntensity * spill * tint);
}

vec3 render(vec2 uv) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec3 rd = -vec3(sin(-0.32) * cos(1.06), sin(1.06), cos(-0.32) * cos(1.06));
  vec3 right = normalize(cross(rd, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, rd);
  vec2 screen = vec2((uv.x - 0.5 - uOffsetX) * aspect, 0.5 + uOffsetY - uv.y) * 2.8 / uScale;
  vec3 ro = vec3(0.0, 0.10, 0.0) - rd * 5.0 + right * (screen.x + uCameraX) + up * (screen.y + uCameraY);
  float aa = 2.8 / (max(uRenderResolution.y, 1.0) * uScale);
  float travel = (0.241 - ro.y) / rd.y;
  float limit = (0.02 - ro.y) / rd.y;
  vec3 ground = ro + rd * limit;
  vec3 surface = ground;
  float shadow = visibility(ground, vec3(0.0, 1.0, 0.0));
  float contact = occlusion(ground, vec3(0.0, 1.0, 0.0));
  vec3 color = uBackgroundColor.rgb * (vec3(0.55 * uEnvironmentIntensity) + uLightColor.rgb * (0.45 * uLightIntensity * shadow)) * contact;
  for (int i = 0; i < 96; i++) {
    if (travel > limit) { break; }
    vec3 p = ro + rd * travel;
    float distance = scene(p);
    if (distance < 0.00018) {
      surface = p;
      color = shade(p, ro, aa);
      break;
    }
    travel += max(distance * 0.85, 0.0001);
  }
  return (color + logoBacklight(surface)) * uExposure;
}

void main() { finalColor = vec4(render(vUV), 1.0); }
