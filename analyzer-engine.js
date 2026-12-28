// CNC Helper analyzer geometry engine — conservative mesh section analysis.
export function parseSTLMesh(buffer) {
  const view = new DataView(buffer);
  const count = buffer.byteLength >= 84 ? view.getUint32(80, true) : 0;
  const binary = 84 + count * 50 === buffer.byteLength;
  const triangles = [];
  if (binary) {
    let o = 84;
    for (let i = 0; i < count; i++) {
      o += 12;
      const tri = [];
      for (let j = 0; j < 3; j++) {
        tri.push([view.getFloat32(o, true), view.getFloat32(o + 4, true), view.getFloat32(o + 8, true)]);
        o += 12;
      }
      o += 2;
      triangles.push(tri);
    }
  } else {
    const source = new TextDecoder().decode(buffer);
    const re = /vertex\s+([-+\deE.]+)\s+([-+\deE.]+)\s+([-+\deE.]+)/gi;
    let match, points = [];
    while ((match = re.exec(source))) {
      points.push(match.slice(1).map(Number));
      if (points.length === 3) { triangles.push(points); points = []; }
    }
  }
  if (!triangles.length) throw new Error("STL не содержит треугольников");
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const tri of triangles) for (const p of tri) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]);
  }
  return { triangles, min, max, size: max.map((v, i) => v - min[i]) };
}
function sectionSegments(triangles, axis, level, eps) {
  const a = (axis + 1) % 3, b = (axis + 2) % 3, segments = [];
  for (const tri of triangles) {
    const hits = [];
    for (let i = 0; i < 3; i++) {
      const p = tri[i], q = tri[(i + 1) % 3], dp = p[axis] - level, dq = q[axis] - level;
      if ((dp < -eps && dq > eps) || (dp > eps && dq < -eps) || (Math.abs(dp) <= eps && Math.abs(dq) > eps)) {
        const t = Math.abs(dp) <= eps ? 0 : dp / (dp - dq);
        hits.push([p[a] + t * (q[a] - p[a]), p[b] + t * (q[b] - p[b])]);
      }
    }
    const unique = [];
    for (const p of hits) if (!unique.some(q => Math.hypot(p[0]-q[0],p[1]-q[1]) <= eps)) unique.push(p);
    if (unique.length === 2 && Math.hypot(unique[0][0]-unique[1][0],unique[0][1]-unique[1][1]) > eps) segments.push(unique);
  }
  return segments;
}
function loopsFromSegments(segments, eps) {
  const nodes = [], edges = [];
  const nodeFor = p => {
    let i = nodes.findIndex(q => Math.hypot(q[0]-p[0], q[1]-p[1]) <= eps);
    if (i < 0) { i = nodes.length; nodes.push(p); }
    return i;
  };
  for (const s of segments) edges.push([nodeFor(s[0]), nodeFor(s[1])]);
  const adj = nodes.map(() => []);
  edges.forEach((e, i) => { adj[e[0]].push(i); adj[e[1]].push(i); });
  const used = new Set(), loops = [];
  for (let start = 0; start < edges.length; start++) {
    if (used.has(start)) continue;
    const chain = [], first = edges[start][0]; let edge = start, current = first, guard = 0, closed = false;
    while (guard++ < edges.length + 2) {
      if (used.has(edge)) break;
      used.add(edge);
      const pair = edges[edge], next = pair[0] === current ? pair[1] : pair[0];
      chain.push(nodes[current]); current = next;
      if (current === first) { closed = true; break; }
      const candidate = adj[current].find(i => !used.has(i));
      if (candidate === undefined) break;
      edge = candidate;
    }
    if (closed && chain.length >= 8) loops.push(chain);
  }
  return loops;
}
function circleFit(points) {
  const cx = points.reduce((s,p)=>s+p[0],0)/points.length;
  const cy = points.reduce((s,p)=>s+p[1],0)/points.length;
  const rs = points.map(p=>Math.hypot(p[0]-cx,p[1]-cy));
  const r = rs.reduce((s,v)=>s+v,0)/rs.length;
  const rms = Math.sqrt(rs.reduce((s,v)=>s+(v-r)**2,0)/rs.length);
  return { center:[cx,cy], radius:r, error:r ? rms/r : 1, points:points.length };
}
function inside(point, polygon) {
  let c=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];
    if(((a[1]>point[1])!==(b[1]>point[1]))&&(point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0]))c=!c;
  }
  return c;
}
export function detectMeshHoles(mesh) {
  const holes=[], axes=["X","Y","Z"], spans=mesh.size;
  for(let axis=0;axis<3;axis++){
    if(spans[axis] <= 0) continue;
    const a=(axis+1)%3,b=(axis+2)%3;
    for(const fraction of [.03,.07,.2,.35,.5,.65,.8,.93,.97]){
      const level=mesh.min[axis]+spans[axis]*fraction;
      const eps=Math.max(spans[axis],spans[a],spans[b])*1e-6;
      const loops=loopsFromSegments(sectionSegments(mesh.triangles,axis,level,eps),eps*4);
      if(loops.length<2) continue;
      const candidates=loops.map(points=>({points,fit:circleFit(points)})).filter(x=>x.fit.points>=10&&x.fit.error<.025&&x.fit.radius>eps*10);
      for(const c of candidates){
        const contained=loops.some(poly=>poly!==c.points&&inside(c.fit.center,poly));
        if(!contained) continue;
        const center=[0,0,0];center[axis]=level;center[a]=c.fit.center[0];center[b]=c.fit.center[1];
        const key=axis+":"+center.map(v=>Math.round(v*1000)).join(":")+":"+Math.round(c.fit.radius*1000);
        if(!holes.some(h=>h.key===key)) holes.push({key,axis:axes[axis],center,radius:c.fit.radius,diameter:c.fit.radius*2,section:Math.round(fraction*100),fraction,circularityError:c.fit.error});
      }
    }
  }
  return holes;
}

export function analyzeSectionTopology(mesh) {
  const axes=["X","Y","Z"], fractions=[.03,.07,.2,.35,.5,.65,.8,.93,.97], report=[];
  for(let axis=0;axis<3;axis++){
    if(mesh.size[axis]<=0)continue;
    for(const fraction of fractions){
      const level=mesh.min[axis]+mesh.size[axis]*fraction;
      const eps=Math.max(...mesh.size)*1e-6;
      const segments=sectionSegments(mesh.triangles,axis,level,eps);
      if(!segments.length)continue;
      const nodes=[],edges=[];
      const nodeFor=p=>{
        let i=nodes.findIndex(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<=eps*4);
        if(i<0){i=nodes.length;nodes.push(p);}
        return i;
      };
      for(const segment of segments)edges.push([nodeFor(segment[0]),nodeFor(segment[1])]);
      const degree=nodes.map(()=>0);
      for(const edge of edges){degree[edge[0]]++;degree[edge[1]]++;}
      const loops=loopsFromSegments(segments,eps*4);
      const circular=loops.filter(points=>points.length>=10&&circleFit(points).error<.025).length;
      const endpoints=degree.filter(d=>d===1).length;
      const branches=degree.filter(d=>d>2).length;
      report.push({axis:axes[axis],fraction,segments:segments.length,closedContours:loops.length,circularContours:circular,openEndpoints:endpoints,branchNodes:branches});
    }
  }
  return report;
}
export function analyzeSTL(buffer) {
  const mesh=parseSTLMesh(buffer);
  const holes=detectMeshHoles(mesh);
  const sectionTopology=analyzeSectionTopology(mesh);
  return { sectionTopology, triangleCount:mesh.triangles.length,triangles:mesh.triangles.length,min:mesh.min,max:mesh.max,size:mesh.size,holes,
    note:"Поиск выполняется по замкнутым круговым контурам сечений сетки вдоль X/Y/Z. Наклонные, конические, резьбовые, пересекающиеся и неполные отверстия могут быть пропущены; результаты требуют проверки." };
}
