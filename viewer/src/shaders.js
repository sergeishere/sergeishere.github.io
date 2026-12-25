// Перенос Sources/Core/Shaders.metal. Приложение усредняет много проходов, а здесь кадр один,
// поэтому мягкое небо запечено заранее, а полутень основного света считается выборкой по диску.
const common = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 shadowMatrix; uniform sampler2D shadowMap; uniform vec3 keyDirection; uniform float softness;
uniform vec3 top, bottom; uniform vec2 screen;
const vec3 keyColor = vec3(1.0, 0.97, 0.92) * 1.75, skyColor = vec3(0.90, 0.95, 1.0) * 0.72, bounceColor = vec3(1.0, 0.98, 0.95) * 0.20;
out vec4 result;
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 disk(int i, int n, float turn) { float a = float(i) * 2.39996323 + turn; return vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / float(n)); }
float visibility(vec3 p, float slope) {
  vec3 q = (shadowMatrix * vec4(p, 1)).xyz * 0.5 + 0.5;
  if (any(lessThan(q.xy, vec2(0))) || any(greaterThan(q.xy, vec2(1)))) return 1.0;
  q.z = min(q.z, 1.0); // пол за пределами карты заслонять нечему
  float turn = noise(gl_FragCoord.xy) * 6.2831853, reach = clamp(q.z * softness, 0.002, 0.09), sum = 0.0, found = 0.0;
  for (int i = 0; i < BLOCKERS; i++) {
    vec2 d = disk(i, BLOCKERS, turn) * reach; float z = textureLod(shadowMap, q.xy + d, 0.0).r;
    if (z < q.z - 0.0012 - length(d) * slope) { sum += z; found += 1.0; }
  }
  if (found == 0.0) return 1.0;
  float width = clamp((q.z - sum / found) * softness, 0.0009, 0.09), lit = 0.0;
  for (int i = 0; i < TAPS; i++) {
    vec2 d = disk(i, TAPS, turn) * width;
    lit += step(q.z - 0.0012 - length(d) * slope, textureLod(shadowMap, q.xy + d, 0.0).r);
  }
  return lit / float(TAPS);
}
vec3 background() { return mix(top, bottom, smoothstep(0.0, 1.0, 1.0 - gl_FragCoord.y / screen.y)); }
void finish(vec3 c) {
  c = mix(1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
  result = vec4(c + (noise(gl_FragCoord.xy) - 0.5) / 255.0, 1);
}`;

export const place = /* glsl */`
precision highp float;
in vec4 position; uniform vec3 low, size; uniform mat4 viewProjection;
void main() { gl_Position = viewProjection * vec4(low + size * position.xyz, 1); }`;
export const nothing = 'precision highp float; out vec4 result; void main() { result = vec4(1); }';

export const modelVertex = /* glsl */`
precision highp float;
in vec4 position; in vec4 normal; in vec4 extra;
uniform vec3 low, size, palette[5]; uniform mat4 viewProjection;
out vec3 world, facing; flat out vec3 paint; out float sky;
void main() {
  world = low + size * position.xyz; facing = normal.xyz; sky = extra.x * 1.1; paint = palette[int(extra.y * 255.0 + 0.5)];
  gl_Position = viewProjection * vec4(world, 1);
}`;
export const modelFragment = common + /* glsl */`
in vec3 world, facing; flat in vec3 paint; in float sky;
uniform vec3 eye;
void main() {
  vec3 v = normalize(eye - world), n = normalize(facing), l = keyDirection, albedo = clamp(paint, 0.016, 0.86);
  float ndl = clamp(dot(n, l), 0.0, 1.0);
  float key = ndl > 0.0 ? ndl * visibility(world + n * 0.35, min(sqrt(1.0 - ndl * ndl) / max(ndl, 0.05), 6.0)) : 0.0;
  vec3 color = albedo * (keyColor * key + skyColor * sky + bounceColor * (0.65 - 0.35 * n.z));
  vec3 h = normalize(l + v);
  float ndv = clamp(dot(n, v), 0.0, 1.0), ndh = clamp(dot(n, h), 0.0, 1.0), a2 = 0.04;
  float d = a2 / (3.14159265 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0));
  float f = 0.04 + 0.96 * pow(1.0 - clamp(dot(h, v), 0.0, 1.0), 5.0);
  float g = 0.25 / max(mix(ndv, 1.0, 0.5) * mix(ndl, 1.0, 0.5), 0.05);
  color += keyColor * key * d * f * g;
  color += skyColor * (0.04 + 0.40 * pow(1.0 - ndv, 4.0)) * mix(0.35, 1.0, 0.5 + 0.5 * n.z) * min(sky, 1.5);
  const float t = 0.62;
  finish(mix(color, t + (1.0 - t) * (1.0 - exp(-(color - t) / (1.0 - t))), vec3(greaterThanEqual(color, vec3(t)))));
}`;

export const groundVertex = /* glsl */`
precision highp float;
in vec3 position; uniform vec4 ground; uniform mat4 viewProjection; out vec3 world;
void main() { world = vec3(ground.xy + position.xy * ground.w, ground.z); gl_Position = viewProjection * vec4(world, 1); }`;
export const groundFragment = common + /* glsl */`
in vec3 world; uniform vec4 ground; uniform float reach; uniform sampler2D shade;
void main() {
  float key = keyColor.g * keyDirection.z, sky = skyColor.g;
  vec2 at = (world.xy - ground.xy) / reach; float edge = max(abs(at.x), abs(at.y));
  float blocked = key * (1.0 - visibility(world, sqrt(1.0 - keyDirection.z * keyDirection.z) / keyDirection.z * 0.5));
  if (edge < 1.0) blocked += sky * texture(shade, at * 0.5 + 0.5).r * (1.0 - smoothstep(0.7, 1.0, edge));
  float r = length(world.xy - ground.xy) / ground.w;
  finish(background() * (1.0 - blocked / (key + sky) * 0.62 * (1.0 - smoothstep(0.45, 1.0, r))));
}`;

export const screenVertex = 'in vec3 position; void main() { gl_Position = vec4(position.xy, 1, 1); }';
export const screenFragment = common + 'void main() { finish(background()); }';

export const boxVertex = /* glsl */`
precision highp float;
in vec3 position; in vec2 uv; uniform vec3 low, size; uniform mat4 viewProjection; out vec2 at;
void main() { at = uv; gl_Position = viewProjection * vec4(low + size * (position + 0.5), 1); }`;
export const boxFragment = /* glsl */`
precision highp float;
in vec2 at; uniform vec3 color; uniform float alpha; out vec4 result;
void main() {
  vec2 d = min(at, 1.0 - at) / max(fwidth(at), vec2(1e-6));
  float line = 1.0 - smoothstep(1.2, 2.4, min(d.x, d.y)), a = alpha * mix(0.06, 0.42, line);
  result = vec4(mix(color, vec3(1), 0.35 * line) * a, a);
}`;
