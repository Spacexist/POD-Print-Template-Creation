#version 300 es
precision highp float;

uniform sampler2D u_product;
uniform sampler2D u_design;
uniform sampler2D u_displacement;
uniform sampler2D u_shadow;
uniform sampler2D u_mask;
uniform vec2 u_resolution;
uniform float u_intensity;
uniform float u_shadowOpacity;
uniform sampler2D u_specular;
uniform float u_specularOpacity;
uniform float u_specularShininess;

in vec2 v_uv;
out vec4 outColor;

void main() {
  vec2 texel = 1.0 / u_resolution;
  float center = texture(u_displacement, v_uv).r;

  // 增加采样步长（4.0像素），捕获平滑的大尺度褶皱，忽略微观噪点
  float step = 6.0;
  float leftHeight = texture(u_displacement, v_uv - vec2(texel.x * step, 0.0)).r;
  float rightHeight = texture(u_displacement, v_uv + vec2(texel.x * step, 0.0)).r;
  float topHeight = texture(u_displacement, v_uv + vec2(0.0, texel.y * step)).r;
  float bottomHeight = texture(u_displacement, v_uv - vec2(0.0, texel.y * step)).r;

  // 计算梯度
  vec2 gradient = vec2(rightHeight - leftHeight, topHeight - bottomHeight);

  // 限制梯度变化率，防止极端的像素拉伸
  gradient = clamp(gradient, vec2(-0.15), vec2(0.15));

  // 使用比例位移，不再用极小的 texel 缩放导致图案不动
  vec2 foldOffset = gradient * u_intensity * 0.12;
  vec2 heightOffset = vec2(center - 0.5) * u_intensity * 0.015;

  // 限制总位移量不超过屏幕的 4%
  vec2 totalOffset = clamp(foldOffset + heightOffset, vec2(-0.04), vec2(0.04));
  vec2 displacedUv = clamp(v_uv + totalOffset, vec2(0.001), vec2(0.999));

  vec4 product = texture(u_product, v_uv);
  vec4 design = texture(u_design, displacedUv);
  float mask = texture(u_mask, v_uv).a;
  vec3 shadow = texture(u_shadow, v_uv).rgb;

  // 平滑光影过渡
  vec3 lightFactor = mix(vec3(1.0), clamp(shadow * 1.25, 0.35, 1.25), u_shadowOpacity);

  // 采样并计算高光反射（使用 v_uv 以保持高光与物理底图折痕对齐）
  vec3 specular = texture(u_specular, v_uv).rgb;
  vec3 specularFactored = pow(max(specular, vec3(0.0)), vec3(u_specularShininess));

  // 将高光与被阴影变暗后的印花混合
  vec3 printedColor = design.rgb * lightFactor + specularFactored * u_specularOpacity;
  float printAlpha = design.a * mask;

  outColor = vec4(mix(product.rgb, printedColor, printAlpha), product.a);
}
