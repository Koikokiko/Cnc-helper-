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
function dot3(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function cross3(a,b){return[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function norm3(v){const n=Math.hypot(...v);return n?v.map(x=>x/n):[0,0,1];}
function sectionFrame(direction){
  const d=norm3(direction),reference=Math.abs(d[2])<.9?[0,0,1]:[0,1,0];
  const u=norm3(cross3(d,reference)),v=norm3(cross3(d,u));
  return{direction:d,u,v};
}
function projectTriangles(triangles,frame){
  const{direction,u,v}=frame,projected=new Array(triangles.length);
  let min=Infinity,max=-Infinity;
  for(let i=0;i<triangles.length;i++){
    const tri=triangles[i],out=new Array(3);
    for(let j=0;j<3;j++){
      const p=tri[j],axial=dot3(p,direction);
      min=Math.min(min,axial);max=Math.max(max,axial);
      out[j]=[axial,dot3(p,u),dot3(p,v)];
    }
    projected[i]=out;
  }
  return{triangles:projected,min,max};
}
function sectionSegments(triangles,level,eps){
  const segments=[];
  for(const tri of triangles){
    const hits=[];
    for(let i=0;i<3;i++){
      const p=tri[i],q=tri[(i+1)%3],dp=p[0]-level,dq=q[0]-level;
      if((dp < -eps && dq > eps)||(dp > eps && dq < -eps)||(Math.abs(dp)<=eps&&Math.abs(dq)>eps)||(Math.abs(dq)<=eps&&Math.abs(dp)>eps)){
        const t=Math.abs(dp)<=eps?0:Math.abs(dq)<=eps?1:dp/(dp-dq);
        hits.push([p[1]+t*(q[1]-p[1]),p[2]+t*(q[2]-p[2])]);
      }
    }
    const unique=[];
    for(const p of hits)if(!unique.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<=eps))unique.push(p);
    if(unique.length===2&&Math.hypot(unique[0][0]-unique[1][0],unique[0][1]-unique[1][1])>eps)segments.push(unique);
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
export function detectMeshHoles(mesh,topologyOut=null){
  const holes=[],spans=mesh.size;
  const directions=[
    {axis:"X",v:[1,0,0]},{axis:"Y",v:[0,1,0]},{axis:"Z",v:[0,0,1]},
    {axis:"OBLIQUE",v:[1,1,0]},{axis:"OBLIQUE",v:[1,-1,0]},
    {axis:"OBLIQUE",v:[1,0,1]},{axis:"OBLIQUE",v:[1,0,-1]},
    {axis:"OBLIQUE",v:[0,1,1]},{axis:"OBLIQUE",v:[0,1,-1]},
    {axis:"OBLIQUE",v:[1,1,1]},{axis:"OBLIQUE",v:[1,1,-1]},
    {axis:"OBLIQUE",v:[1,-1,1]},{axis:"OBLIQUE",v:[-1,1,1]}
  ];
  const axialFractions=[.03,.07,.2,.35,.5,.65,.8,.93,.97],obliqueFractions=[.15,.325,.5,.675,.85];
  for(const spec of directions){
    const frame=sectionFrame(spec.v),projection=projectTriangles(mesh.triangles,frame);
    const min=projection.min,max=projection.max,span=max-min;if(!(span>0))continue;
    const eps=Math.max(...spans)*1e-6,fractions=spec.axis==="OBLIQUE"?obliqueFractions:axialFractions;
    for(const fraction of fractions){
      const level=min+span*fraction,segments=sectionSegments(projection.triangles,level,eps);
      if(topologyOut&&segments.length){
        const nodes=[],edges=[];
        const nodeFor=p=>{let i=nodes.findIndex(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<=eps*4);if(i<0){i=nodes.length;nodes.push(p);}return i;};
        for(const segment of segments)edges.push([nodeFor(segment[0]),nodeFor(segment[1])]);
        const degree=nodes.map(()=>0);for(const edge of edges){degree[edge[0]]++;degree[edge[1]]++;}
        topologyOut.push({axis:spec.axis,direction:frame.direction,fraction,segments:segments.length,openEndpoints:degree.filter(d=>d===1).length,branchNodes:degree.filter(d=>d>2).length});
      }
      const loops=loopsFromSegments(segments,eps*4);if(loops.length<2)continue;
      const candidates=loops.map(points=>({points,fit:circleFit(points)})).filter(x=>x.fit.points>=10&&x.fit.error<.025&&x.fit.radius>eps*10);
      for(const c of candidates){
        if(!loops.some(poly=>poly!==c.points&&inside(c.fit.center,poly)))continue;
        const center=frame.direction.map((v,i)=>v*level+frame.u[i]*c.fit.center[0]+frame.v[i]*c.fit.center[1]);
        const key=spec.axis+":"+center.map(v=>Math.round(v*1000)).join(":")+":"+Math.round(c.fit.radius*1000);
        if(!holes.some(h=>h.key===key))holes.push({key,axis:spec.axis,direction:frame.direction,center,radius:c.fit.radius,diameter:c.fit.radius*2,section:Math.round(fraction*100),fraction,circularityError:c.fit.error});
      }
    }
  }
  return holes;
}

export function analyzeSTL(buffer) {
  const mesh=parseSTLMesh(buffer);
  const sectionTopology=[];
  const holes=detectMeshHoles(mesh,sectionTopology);
  return { sectionTopology, triangleCount:mesh.triangles.length,triangles:mesh.triangles.length,min:mesh.min,max:mesh.max,size:mesh.size,holes,
    note:"Поиск выполняется по круговым контурам сечений вдоль X/Y/Z и ограниченного набора дополнительных наклонных направлений. Это не проверка всех возможных углов; один физический канал может дать несколько кандидатов на разных сечениях и направлениях; наклонные, конические, резьбовые, пересекающиеся и неполные отверстия могут быть пропущены; результаты требуют проверки." };
}
