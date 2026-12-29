import earcut from './vendor/earcut.js'
import { coords, km } from './atlas.js'
import { random, clamp } from './landscape.js'

// One draw per tile. Use local coordinates in metres for stable materials at
// any latitude, and double precision positions for the global globe transform.
const VS = `
in vec3 position3DHigh;
in vec3 position3DLow;
in vec4 surface;
in vec3 texInfo;
in float batchId;
out vec4 style;
out vec3 uv;
void main(){
  style=surface;
  uv=texInfo;
  gl_Position=czm_modelViewProjectionRelativeToEye*czm_computePosition();
}`
const FS = `
in vec4 style;
in vec3 uv;
float hash(vec2 p){
  vec3 a=fract(vec3(p.xyx)*.1031);
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 i=floor(p),t=fract(p);
  t=t*t*(3.-2.*t);
  return mix(mix(hash(i),hash(i+vec2(1,0)),t.x),mix(hash(i+vec2(0,1)),hash(i+1.),t.x),t.y);
}
void main(){
  vec3 c=style.rgb;
  vec2 p=uv.xy;
  float seed=uv.z;
  float nearFactor=1.-smoothstep(.18,1.25,length(fwidth(p)));
  if(style.a<.5){
    // Floor-by-floor balconies, window surrounds, mullions and shaded glass.
    vec2 cell=fract(p);
    float r=hash(floor(p)+seed);
    float col=hash(vec2(floor(p.x),seed));
    vec2 d=abs(cell-vec2(.5,.525));
    vec2 frame=vec2(.33,.295);
    float inside=step(max(d.x-frame.x,d.y-frame.y),0.);
    float inner=step(max(d.x-frame.x+.036,d.y-frame.y+.043),0.);
    vec3 glass=mix(vec3(.075,.115,.14),vec3(.32,.43,.49),r)*(.7+cell.y*.45);
    if(r>.84)glass=mix(glass,c*.87,.64);
    glass*=.65+.35*smoothstep(.04,.18,.82-cell.y);
    vec3 base=c*(.87+.22*col);
    if(seed>.69)base*=mix(.66,1.,step(.048,cell.x));
    vec3 window=mix(base,c*.58,inside);
    window=mix(window,glass,inner);
    if(inner>.5 && (d.x<.016||abs(cell.y-.68)<.012))window=base*.78;
    if(cell.y<.08)window=base*.55;
    if(cell.y>.939)window=base*1.06;
    if(cell.y>.80 && cell.y<.86 && d.x<.4)window=base*1.16;
    c=mix(c*.77,window,nearFactor);
    c*=mix(.54,1.,smoothstep(0.,.47,p.y));
  }else if(style.a<1.5){
    // Weathered roofs, scored slabs and standing seams.
    vec2 cell=fract(p*.35);
    float stain=noise(p*.31+seed*51.)*.18+noise(p*1.4)*.08;
    c*=.83+stain;
    float seam=step(cell.x,.028)+step(cell.y,.018);
    c*=1.-.23*nearFactor*seam;
    if(seed>.67)c*=1.-nearFactor*.16*abs(sin(p.x*9.2));
  }else if(style.a<2.5){
    // Intersecting, alpha-tested crown clusters with diffuse skylight.
    float leaf=noise(p*10.+seed*72.)*.49+noise(p*27.+seed*15.)*.31+noise(p*60.)*.20;
    vec2 q=p*2.-1.;
    float radius=dot(q,q);
    if(radius> .39+leaf*.89 || leaf<.185)discard;
    float sun=clamp(.35+.35*q.y-.22*q.x+.38*(1.-radius),0.,1.);
    c*=.32+sun*.62+leaf*.65;
    c+=vec3(.11,.098,.03)*smoothstep(.61,.87,leaf)*sun;
  }else if(style.a<3.5){
    c*=.84+.22*noise(p*4.);
  }else{
    vec2 cells=fract(p*vec2(1.1,.6));
    c*=.82+.25*noise(p*.7);
    if(min(cells.x,cells.y)<.05)c+=.18;
  }
  out_FragColor=vec4(c,1.);
}`
const walls = [
  [204, 172, 127],
  [184, 136, 101],
  [191, 168, 140],
  [182, 162, 125],
  [191, 155, 114],
  [180, 152, 115],
  [179, 166, 149],
  [199, 175, 139],
]
const flat = [
  [151, 139, 118],
  [165, 149, 129],
  [136, 134, 122],
  [168, 156, 137],
  [141, 118, 99],
  [151, 149, 131],
  [143, 140, 130],
]
const tileRoof = [
  [156, 74, 47],
  [166, 87, 52],
  [141, 66, 46],
  [122, 83, 64],
  [99, 109, 109],
  [153, 84, 56],
]
const tint = (color, light = 1) => color.map((v) => (v * light) / 255)
const choose = (list, r) => list[Math.floor(r() * list.length)]
function mesh(C, night) {
  const positions = [],
    styles = [],
    tex = [],
    indices = []
  const dim = night ? 0.51 : 1
  const push = (p, color, kind, u, v, s) => {
    const idx = positions.length / 3
    positions.push(p[0], p[1], p[2])
    styles.push(color[0] * dim, color[1] * dim, color[2] * dim, kind)
    tex.push(u, v, s)
    return idx
  }
  const quad = (a, b, c, d, color, kind, s = 0, w = 1, h = 1, bottom = 0) => {
    const j = push(a, color, kind, 0, bottom, s)
    push(b, color, kind, w, bottom, s)
    push(c, color, kind, w, h, s)
    push(d, color, kind, 0, h, s)
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3)
  }
  const make = () => {
    if (!indices.length) return null
    const attribute = (values, componentsPerAttribute, isPos = false) =>
      new C.GeometryAttribute({
        componentDatatype: isPos ? C.ComponentDatatype.DOUBLE : C.ComponentDatatype.FLOAT,
        componentsPerAttribute,
        values: isPos ? new Float64Array(values) : new Float32Array(values),
      })
    const geometry = new C.Geometry({
      attributes: {
        position: attribute(positions, 3, true),
        surface: attribute(styles, 4),
        texInfo: attribute(tex, 3),
      },
      indices: C.IndexDatatype.createTypedArray(positions.length / 3, indices),
      primitiveType: C.PrimitiveType.TRIANGLES,
      boundingSphere: C.BoundingSphere.fromVertices(positions),
    })
    const appearance = new C.Appearance({
      vertexShaderSource: VS,
      fragmentShaderSource: FS,
      translucent: false,
      closed: false,
      renderState: { depthTest: { enabled: true }, depthMask: true, cull: { enabled: false } },
    })
    return new C.Primitive({
      geometryInstances: new C.GeometryInstance({ geometry }),
      appearance,
      asynchronous: false,
      compressVertices: false,
      allowPicking: false,
      releaseGeometryInstances: true,
      shadows: C.ShadowMode.ENABLED,
    })
  }
  return { push, quad, make, indices }
}
function atPoint(C, p, ground) {
  const o = C.Cartesian3.fromDegrees(p.lon, p.lat, ground)
  const m = C.Transforms.eastNorthUpToFixedFrame(o)
  return (x, y, h) => [
    o.x + x * m[0] + y * m[4] + h * m[8],
    o.y + x * m[1] + y * m[5] + h * m[9],
    o.z + x * m[2] + y * m[6] + h * m[10],
  ]
}
function house(C, out, b, t, ground, band, seed) {
  const r = random(seed),
    at = atPoint(C, b, ground)
  const meters = (40075016.69 * Math.cos((b.lat * Math.PI) / 180)) / 16384 / b.extent
  const [x, y, X, Y] = b.box,
    cx = (x + X) / 2,
    cy = (y + Y) / 2
  const points = [],
    holes = []
  for (const ring of [b.ring, ...b.holes]) {
    if (ring.length < 4) continue
    if (points.length) holes.push(points.length / 2)
    for (let i = 0; i < ring.length - 1; i++)
      points.push((ring[i].x - cx) * meters, (cy - ring[i].y) * meters)
  }
  const tris = earcut(points, holes)
  if (!tris.length) return
  const height = b.h,
    storeys = Math.max(1, Math.round(height / 3.25))
  const facade = height > 45 ? [136, 153, 160] : choose(walls, r)
  const wallSeed = r(),
    roofSeed = r()
  const rectangle = points.length === 8 && Math.min((X - x) * meters, (Y - y) * meters) > 5
  const pitch = rectangle && height < 18 && Math.max(X - x, Y - y) * meters < 72 && r() < 0.48
  const top = height - (pitch ? Math.min(1.7, height * 0.24) : 0)
  const roof = choose(pitch || roofSeed > 0.77 ? tileRoof : flat, r)
  const pt = (i, h) => at(points[2 * i], points[2 * i + 1], h)
  let first = 0
  for (const end of [...holes, points.length / 2]) {
    for (let i = first; i < end; i++) {
      const j = i + 1 === end ? first : i + 1
      const dx = points[j * 2] - points[i * 2],
        dy = points[j * 2 + 1] - points[i * 2 + 1],
        width = Math.hypot(dx, dy)
      if (width < 0.05) continue
      const light = 0.68 + (0.27 * (-dx * 0.56 + dy * 0.83)) / width
      const bays = Math.max(1, Math.round(width / 3.3))
      const skirt = Math.min(15, 4 + width * 0.066)
      out.quad(
        pt(i, -skirt),
        pt(j, -skirt),
        pt(j, top),
        pt(i, top),
        tint(facade, light),
        width > 1.9 && top > 2.7 ? 0 : 3,
        wallSeed,
        bays,
        storeys,
        (-skirt * storeys) / top,
      )
      if (band <= 2) {
        const rim = (id, z) =>
          at(points[2 * id] - (dy / width) * 0.15, points[2 * id + 1] + (dx / width) * 0.15, z)
        out.quad(
          rim(i, top - 0.35),
          rim(j, top - 0.35),
          rim(j, top + 0.08),
          rim(i, top + 0.08),
          tint(facade, light * 0.82),
          3,
        )
        out.quad(rim(i, top + 0.08), rim(j, top + 0.08), pt(j, top), pt(i, top), tint(facade, 1.01), 3)
        if (!pitch) {
          const edge = 0.26
          out.quad(
            pt(i, top),
            pt(j, top),
            pt(j, top + edge),
            pt(i, top + edge),
            tint(facade, light * 1.08),
            3,
          )
          out.quad(
            pt(i, top + edge),
            pt(j, top + edge),
            at(points[2 * j] * 0.98, points[2 * j + 1] * 0.98, top + 0.26),
            at(points[2 * i] * 0.98, points[2 * i + 1] * 0.98, top + 0.26),
            tint(facade, 1.02),
            3,
          )
        }
      }
    }
    first = end
  }
  if (pitch) {
    const length = (i) =>
      Math.hypot(points[i * 2] - points[(i * 2 + 2) % 8], points[i * 2 + 1] - points[(i * 2 + 3) % 8])
    const offset = length(0) > length(1) ? 0 : 1
    const pair = (i) => [
      (points[i * 2] + points[(i * 2 + 6) % 8]) / 2,
      (points[2 * i + 1] + points[(2 * i + 7) % 8]) / 2,
    ]
    const a = pair(offset),
      d = pair((offset + 2) % 4)
    const ridge = (v, w) => at(0.77 * v[0] + 0.23 * w[0], 0.77 * v[1] + 0.23 * w[1], height + 0.35)
    const A = ridge(a, d),
      B = ridge(d, a)
    for (let i = 0; i < 4; i++) {
      const j = (i + offset) % 4
      out.quad(
        pt(j, top),
        pt((j + 1) % 4, top),
        i < 2 ? B : A,
        i === 1 || i === 2 ? B : A,
        tint(roof, [0.82, 0.66, 1, 0.78][i]),
        1,
        0.86,
        length(j),
        6,
      )
    }
    return
  }
  const ids = []
  for (let i = 0; i < points.length; i += 2)
    ids.push(out.push(pt(i / 2, top), tint(roof), 1, points[i], points[i + 1], roofSeed))
  for (const id of tris) out.indices.push(ids[id])
  if (band > 2 || height < 3) return
  // Place rooftop details within a large triangle, avoiding inner courtyards.
  let best = 0,
    mid
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = tris.slice(i, i + 3).map((k) => [points[k * 2], points[k * 2 + 1]])
    const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
    const u = length(b, c),
      v = length(a, c),
      w = length(a, b),
      perimeter = u + v + w
    const radius = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / perimeter
    if (radius > best) {
      best = radius
      mid = a.map((_, j) => (a[j] * u + b[j] * v + c[j] * w) / perimeter)
    }
  }
  if (best < 2.4) return
  const [mx, my] = mid
  const box = (x, y, w, d, h) => {
    const corners = [
      [x - w, y - d],
      [x + w, y - d],
      [x + w, y + d],
      [x - w, y + d],
    ]
    const a = corners.map(([i, j]) => at(i, j, top)),
      b = corners.map(([i, j]) => at(i, j, top + h))
    for (let i = 0; i < 4; i++)
      out.quad(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i], tint(roof, [0.65, 0.52, 0.85, 0.98][i]), 3)
    out.quad(...b, tint(roof, 1.09), 1, 0.2, 2 * w, 2 * d)
  }
  const unit = Math.min(2, best * 0.39)
  box(mx, my, unit, unit * 0.77, 1.4 + r() * 1.8)
  if (best > 6) {
    const w = Math.min(best * 0.6, 8),
      y = my + best * 0.48
    if (r() > 0.36)
      out.quad(
        at(mx - w, y - 1.1, top + 0.25),
        at(mx + w, y - 1.1, top + 0.25),
        at(mx + w, y + 1.1, top + 0.94),
        at(mx - w, y + 1.1, top + 0.94),
        tint([51, 75, 90]),
        4,
        0.1,
        w * 2,
        2.2,
      )
    else box(mx + best * 0.5, my - best * 0.47, 1.2, 0.92, 1.3)
  }
}

const foliage = [
  [47, 77, 32],
  [56, 82, 38],
  [60, 80, 26],
  [75, 90, 36],
  [85, 101, 41],
  [49, 72, 40],
  [60, 88, 48],
  [75, 90, 41],
  [59, 82, 25],
]
function tree(C, out, p, ground) {
  const { s, r, d } = p,
    at = atPoint(C, p, ground)
  const w = 2.2 + 3.6 * s,
    h = w * (1.23 + r * 0.93),
    a = r * 6.283
  const color = tint(foliage[Math.floor(r * foliage.length)])
  const wood = tint([72, 60, 44])
  if (d < 1200) {
    for (let i = 0; i < 2; i++) {
      const x = 0.22 * Math.cos(a + i * 1.57),
        y = 0.22 * Math.sin(a + i * 1.57)
      out.quad(at(-x, -y, -2), at(x, y, -2), at(0.6 * x, 0.6 * y, h), at(-0.6 * x, -0.6 * y, h), wood, 3)
    }
  }
  const crown = (angle, z, rad, ox, oy, seed) => {
    const x = Math.cos(angle) * rad,
      y = Math.sin(angle) * rad
    const bottom = z - rad * 0.86,
      top = z + rad * 0.96
    out.quad(
      at(ox - x, oy - y, bottom),
      at(ox + x, oy + y, bottom),
      at(ox + x - y * 0.24, oy + y + x * 0.24, top),
      at(ox - x - y * 0.24, oy - y + x * 0.24, top),
      color,
      2,
      seed,
    )
  }
  crown(a, h, w, 0, 0, r)
  crown(a + 1.57, h, w * 0.96, 0, 0, s)
  out.quad(
    at(-w, -w, h),
    at(w, -w, h + 0.31 * w),
    at(w, w, h + 0.45 * w),
    at(-w, w, h + 0.28 * w),
    color,
    2,
    s * r,
  )
  if (d < 800) {
    crown(a + 0.68, h + 0.35 * w, w * 0.74, 0.22 * w, -0.29 * w, s + 0.42)
    // Short branches under the lower canopy.
    for (let i = 0; i < 3; i++) {
      const dx = Math.cos(a + 2.09 * i) * w,
        dy = Math.sin(a + 2.09 * i) * w
      out.quad(
        at(-0.1, -0.09, h * 0.32),
        at(0.1, 0.09, h * 0.32),
        at(0.68 * dx + 0.05, 0.68 * dy + 0.05, h * 0.83),
        at(0.68 * dx - 0.05, 0.68 * dy - 0.05, h * 0.83),
        wood,
        3,
      )
      crown(a + i * 2.09, h * (0.73 + i * 0.093), w * (0.53 + s * 0.15), dx * 0.66, dy * 0.66, s + i)
    }
    crown(a + 2.1, h + 0.21 * w, w * 0.7, -0.31 * w, 0.28 * w, r + 0.35)
  }
}
export async function tileMesh(C, data, t, selected, center, params, signal) {
  const out = mesh(C, params.night)
  const grounds = await data.heights(selected.map((item) => item.b))
  for (let i = 0; i < selected.length; i++) {
    if (i % 48 === 47) await new Promise((resolve) => setTimeout(resolve, 0))
    if (signal.aborted) return
    const { b, band } = selected[i]
    house(
      C,
      out,
      b,
      t,
      grounds[i],
      band,
      Math.imul(t.x, 71257) ^ Math.imul(t.y, 197613) ^ Math.imul(b.i, 91673),
    )
  }
  let count = 0
  if (params.alt < 5000 && t.d < 3850) {
    const pts = await data.landscape.trees(t.x, t.y, await data.vector(14, t.x, t.y))
    if (signal.aborted) return
    const limit = Math.min([450, 1150, 2250, 3300][params.quality], params.mb * 18)
    const near = []
    for (const [u, v, s, r] of pts) {
      const p = coords(t.x + u, t.y + v, 14),
        d = km(center, p) * 1000
      if (d > 1180 || r > Math.min(1, 725000 / (d * d))) continue
      near.push({ ...p, d, s, r })
    }
    near.sort((a, b) => a.d - b.d)
    count = Math.min(near.length, Math.ceil(limit / (1 + t.d / 4000)))
    for (let start = 0; start < count; start += 400) {
      const chunk = near.slice(start, Math.min(start + 400, count))
      const ground = await data.heights(chunk)
      if (signal.aborted) return
      chunk.forEach((p, i) => tree(C, out, p, ground[i]))
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
  if (!signal.aborted) return { primitive: out.make(), trees: count }
}
