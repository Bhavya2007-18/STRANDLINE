import * as THREE from 'three';

/**
 * Custom GLSL Shaders for STRANDLINE Metropolis:
 * - Soft, glare-free golden-hour cumulus horizon clouds
 * - Gentle Fresnel atmospheric sunbeams (zero harsh edge clipping)
 * - Controlled molten crimson boss sky-beam
 * - Smooth shimmering plasma portal borders (NaN-safe)
 * - Grain-free, gentle cinematic color grading (no harsh ringing or digital noise)
 */

export function createCloudDeckMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.34, 0.76).normalize() },
      uStormBlend: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uStormBlend;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.02 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vWorldPos.xz * 0.002 + vec2(uTime * 0.006, uTime * 0.003);
        float base = fbm(p);
        float detail = fbm(p * 2.1 - vec2(uTime * 0.009, 0.0));
        float density = smoothstep(0.40, 0.82, base * 0.72 + detail * 0.32);

        float dist = length(vWorldPos.xz);
        float radialFade = 1.0 - smoothstep(1400.0, 2600.0, dist);
        float alpha = density * radialFade * 0.76;
        if (alpha < 0.01) discard;

        vec2 sunOffset = uSunDir.xz * 0.14;
        float litSample = fbm(p + sunOffset);
        float sunLight = clamp((base - litSample) * 2.1 + 0.5, 0.0, 1.0);

        vec3 dayShadow = vec3(0.48, 0.52, 0.60);
        vec3 dayMid = vec3(0.86, 0.81, 0.76);
        vec3 daySunRim = vec3(0.98, 0.84, 0.68);

        vec3 stormShadow = vec3(0.14, 0.09, 0.14);
        vec3 stormMid = vec3(0.30, 0.16, 0.20);
        vec3 stormSunRim = vec3(0.76, 0.28, 0.26);

        vec3 colShadow = mix(dayShadow, stormShadow, uStormBlend);
        vec3 colMid = mix(dayMid, stormMid, uStormBlend);
        vec3 colRim = mix(daySunRim, stormSunRim, uStormBlend);

        vec3 col = mix(colShadow, colMid, smoothstep(0.15, 0.75, sunLight));
        col = mix(col, colRim, pow(sunLight, 3.0) * 0.55);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createVolumetricShaftMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffe4bc) },
      uOpacity: { value: 0.11 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;

      void main() {
        float horiz = pow(max(0.0, sin(vUv.x * 3.14159265)), 2.6);
        float vert = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
        float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float edgeFade = smoothstep(0.12, 0.58, ndotv);
        float streak = 0.88 + 0.12 * sin(vUv.x * 12.0 + uTime * 0.25);

        float alpha = horiz * vert * edgeFade * streak * uOpacity;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

export function createCrimsonSkyBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;

      void main() {
        float facing = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float core = pow(facing, 2.4);
        float plasma = 0.84 + 0.16 * sin(vUv.y * 28.0 - uTime * 16.0);
        float topFade = 1.0 - smoothstep(0.80, 1.0, vUv.y);
        // Controlled high-contrast crimson energy pillar (no eye-blinding blowout)
        vec3 outerCrimson = vec3(1.15, 0.12, 0.20);
        vec3 innerHot = vec3(1.65, 0.92, 0.72);
        vec3 col = mix(outerCrimson, innerHot, pow(core, 2.2)) * plasma;
        float alpha = (0.28 + core * 0.62) * topFade * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createPortalRimShaderMaterial(color: 'blue' | 'orange'): THREE.ShaderMaterial {
  const c1 = color === 'blue' ? new THREE.Color(0x0284c7) : new THREE.Color(0xea580c);
  const c2 = color === 'blue' ? new THREE.Color(0x7dd3fc) : new THREE.Color(0xfdba74);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColorOuter: { value: c1 },
      uColorHot: { value: c2 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorOuter;
      uniform vec3 uColorHot;
      varying vec2 vUv;

      void main() {
        vec2 d = vUv * 2.0 - 1.0;
        float r = length(d);
        if (r < 0.001 || r > 1.0) discard;
        float ang = atan(d.y, d.x);
        float wave = sin(ang * 7.0 + uTime * 4.0) * 0.025 + cos(ang * 13.0 - uTime * 5.8) * 0.015;
        float ringDist = abs(r - (0.88 + wave));
        float glow = exp(-ringDist * 14.0);
        float hotCore = exp(-ringDist * 32.0);
        vec3 col = uColorOuter * glow * 1.45 + uColorHot * hotCore * 1.65;
        float alpha = clamp(glow * 0.88, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Clean, Grain-Free Filmic Color Grading ShaderPass:
 * Zero film grain, zero harsh sharpening halo, gentle balanced daylight/storm toning & soft vignette.
 */
export const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uStormBlend: { value: 0.0 },
    uReducedMotion: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uStormBlend;
    uniform float uReducedMotion;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;

      // Gentle highlight roll-off to eliminate harsh white clipping
      col = col / (vec3(1.0) + col * 0.08);

      // Balanced natural saturation (zero harsh neon oversaturation)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, 1.05);

      // Subtle atmospheric split toning
      vec3 dayShadowTint = vec3(0.96, 0.98, 1.03);
      vec3 dayHighlightTint = vec3(1.03, 1.00, 0.96);
      vec3 stormShadowTint = vec3(0.90, 0.88, 0.96);
      vec3 stormHighlightTint = vec3(1.08, 0.94, 0.92);

      vec3 sTint = mix(dayShadowTint, stormShadowTint, uStormBlend);
      vec3 hTint = mix(dayHighlightTint, stormHighlightTint, uStormBlend);
      col *= mix(sTint, hTint, smoothstep(0.22, 0.85, luma));

      // Very gentle edge vignette (no harsh dark tunnel)
      vec2 distVec = (vUv - 0.5) * vec2(1.15, 1.0);
      float vig = 1.0 - dot(distVec, distVec) * (0.16 + uStormBlend * 0.12);
      col *= clamp(vig, 0.74, 1.0);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};
