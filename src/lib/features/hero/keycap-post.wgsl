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
struct VertexOutput {
	@builtin(position) position: vec4<f32>,
	@location(0) uv: vec2<f32>,
}
@group(0) @binding(0) var<uniform> globalUniforms: GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms: LocalUniforms;
@group(2) @binding(0) var uLinearTexture: texture_2d<f32>;
@group(2) @binding(1) var uLinearSampler: sampler;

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

@fragment fn mainFragment(input: VertexOutput) -> @location(0) vec4<f32> {
  let hdr = max(textureSampleLevel(uLinearTexture, uLinearSampler, input.uv, 0.0).rgb, vec3<f32>(0.0));
  // Preserve the material response below the shoulder and roll off only the brightest channels.
  let excess = max(hdr - vec3<f32>(0.84), vec3<f32>(0.0));
  let color = min(hdr, vec3<f32>(0.84)) + 0.16 * excess / (vec3<f32>(0.16) + excess);
  let encoded = 1.055 * pow(color, vec3<f32>(1.0 / 2.4)) - vec3<f32>(0.055);
  return vec4<f32>(select(encoded, 12.92 * color, color <= vec3<f32>(0.0031308)), 1.0);
}
