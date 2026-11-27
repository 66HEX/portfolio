#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uLinearTexture;

void main() {
  vec3 hdr = max(texture(uLinearTexture, vUV).rgb, vec3(0.0));
  // Preserve the material response below the shoulder and roll off only the brightest channels.
  vec3 excess = max(hdr - vec3(0.84), vec3(0.0));
  vec3 color = min(hdr, vec3(0.84)) + 0.16 * excess / (vec3(0.16) + excess);
  vec3 encoded = 1.055 * pow(color, vec3(1.0 / 2.4)) - vec3(0.055);
  finalColor = vec4(mix(encoded, 12.92 * color, lessThanEqual(color, vec3(0.0031308))), 1.0);
}
