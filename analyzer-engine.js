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
    // keep simple outlines too: they count for nesting, circle candidates are filtered by size later
    if (closed && chain.length >= 3) loops.push(chain);
  }
  return loops;
}
// Center: area centroid (does not depend on how vertices are spread).
// Radius: farthest point, because mesh vertices lie on the true surface and chords cut inside it.
function circleFit(points) {
  let area=0,cx=0,cy=0;
  const o=points[0];
  for(let i=0;i<points.length;i++){
    const p=points[i],q=points[(i+1)%points.length];
    const px=p[0]-o[0],py=p[1]-o[1],qx=q[0]-o[0],qy=q[1]-o[1],c=px*qy-qx*py;
    area+=c;cx+=(px+qx)*c;cy+=(py+qy)*c;
  }
  if(!area)return{center:[o[0],o[1]],radius:0,error:1,points:points.length};
  cx=o[0]+cx/(3*area);cy=o[1]+cy/(3*area);
  const rs=points.map(p=>Math.hypot(p[0]-cx,p[1]-cy));
  const mean=rs.reduce((s,v)=>s+v,0)/rs.length;
  const rms=Math.sqrt(rs.reduce((s,v)=>s+(v-mean)**2,0)/rs.length);
  return { center:[cx,cy], radius:Math.max(...rs), error:mean ? rms/mean : 1, points:points.length };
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
        // A hole has an odd number of contours around it; outer outlines and bosses have an even number.
        if(loops.filter(poly=>poly!==c.points&&inside(c.points[0],poly)).length%2!==1)continue;
        const center=frame.direction.map((v,i)=>v*level+frame.u[i]*c.fit.center[0]+frame.v[i]*c.fit.center[1]);
        const key=spec.axis+":"+center.map(v=>Math.round(v*1000)).join(":")+":"+Math.round(c.fit.radius*1000);
        if(!holes.some(h=>h.key===key))holes.push({key,axis:spec.axis,direction:frame.direction,center,radius:c.fit.radius,diameter:c.fit.radius*2,section:Math.round(fraction*100),fraction,circularityError:c.fit.error});
      }
    }
  }
  return holes;
}

// Turns the model so that the chosen CAD axis points up (+Z). Rotation only, never a mirror.
const UP={"+Z":p=>p,"-Z":([x,y,z])=>[x,-y,-z],"+Y":([x,y,z])=>[x,-z,y],"-Y":([x,y,z])=>[x,z,-y],"+X":([x,y,z])=>[-z,y,x],"-X":([x,y,z])=>[z,y,-x]};
export function orientMesh(mesh,up="+Z"){
  if(up==="+Z"||!UP[up])return mesh;
  const triangles=mesh.triangles.map(t=>t.map(UP[up]));
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const t of triangles)for(const p of t)for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}
  return{triangles,min,max,size:max.map((v,i)=>v-min[i])};
}
// Finds the turn (0/90/180/270) and XY shift that put the most model holes onto program points.
export function fitRegistration(model,program,tol){
  let best=0,solutions=[];
  for(const angle of [0,90,180,270]){
    const a=angle*Math.PI/180,c=Math.round(Math.cos(a)),s=Math.round(Math.sin(a));
    const turned=model.map(m=>({x:m.x*c-m.y*s,y:m.x*s+m.y*c}));
    for(const m of turned)for(const p of program){
      const dx=p.x-m.x,dy=p.y-m.y,used=new Set();
      for(const t of turned){
        const j=program.findIndex((q,k)=>!used.has(k)&&Math.hypot(t.x+dx-q.x,t.y+dy-q.y)<=tol);
        if(j>=0)used.add(j);
      }
      if(used.size<best)continue;
      if(used.size>best){best=used.size;solutions=[];}
      if(!solutions.some(v=>v.angle===angle&&Math.hypot(v.x-dx,v.y-dy)<=tol))solutions.push({angle,x:dx,y:dy});
    }
  }
  return{matched:best,solutions};
}

export function analyzeSTL(buffer,up="+Z") {
  const mesh=orientMesh(parseSTLMesh(buffer),up);
  const sectionTopology=[];
  const holes=detectMeshHoles(mesh,sectionTopology);
  return { sectionTopology, triangleCount:mesh.triangles.length,triangles:mesh.triangles.length,min:mesh.min,max:mesh.max,size:mesh.size,holes,
    note:"Поиск выполняется по круговым контурам сечений вдоль X/Y/Z и ограниченного набора дополнительных наклонных направлений. Это не проверка всех возможных углов; один физический канал может дать несколько кандидатов на разных сечениях и направлениях; наклонные, конические, резьбовые, пересекающиеся и неполные отверстия могут быть пропущены; результаты требуют проверки." };
}

const CYCLES=[73,74,76,81,82,83,84,85,86,87,88,89];
export function parseNC(src,unitMode="auto"){
  let x=null,y=null,z=null,r=null,q=null,cycle=null,feed=null,abs=true,retract="G98",plane=17;
  let units=unitMode==="inch"?"inch":"mm",unsafe=false;
  const holes=[],warnings=new Set(),diagnostics=[],offsets=new Set();
  const block=text=>{unsafe=true;warnings.add(text);};
  const lines=src.replace(/\([^)\n]*\)/g," ").replace(/;.*$/gm,"").split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
    const line=lines[i].toUpperCase();
    const words=[...line.matchAll(/([A-Z])\s*([-+]?(?:\d+\.?\d*|\.\d+))/g)].map(m=>({letter:m[1],value:Number(m[2])}));
    const vals=letter=>words.filter(w=>w.letter===letter).map(w=>w.value);
    const last=letter=>vals(letter).at(-1);
    const gs=vals("G").map(v=>Math.round(v*100)/100),has=(...c)=>c.some(n=>gs.includes(n));
    if(has(20))units="inch";if(has(21))units="mm";if(has(90))abs=true;if(has(91))abs=false;
    if(has(98))retract="G98";if(has(99))retract="G99";
    for(const p of [17,18,19])if(has(p))plane=p;
    const scale=units==="inch"?25.4:1;
    const found=gs.filter(g=>CYCLES.includes(g));
    if(found.length>1){block("Несколько циклов в одном кадре: кадр неоднозначен");cycle=null;}
    else if(found.length===1)cycle="G"+found[0];
    // G00-G03 and G80 cancel a canned cycle
    else if(has(0,1,2,3,80))cycle=null;
    if(has(80))cycle=null;

    for(const g of gs){
      if(g>=54&&g<=59)offsets.add("G"+g);
      if(g===154)offsets.add("G154 P"+(last("P")??""));
    }
    if(has(68))block("G68: поворот координат не поддерживается");
    if(has(51))block("G51: масштабирование не поддерживается");
    if(has(16))block("G16: полярные координаты не поддерживаются");
    if(has(92))block("G92: смещение координат не поддерживается");
    if(has(52)&&(last("X")||last("Y")))block("G52: локальное смещение не поддерживается");
    if(has(70,71,72))warnings.add("G70/G71/G72: круг и ряд отверстий не раскрываются, список точек неполный");
    if(/M0*9[78](?!\d)/.test(line))warnings.add("Подпрограммы M97/M98 не раскрываются, список точек неполный");
    if(/G65(?!\d)/.test(line))warnings.add("Макросы G65 не раскрываются, список точек неполный");

    // machine or reference moves: these X/Y are not part coordinates
    if(has(28,30,53)){if(/X/.test(line))x=null;if(/Y/.test(line))y=null;cycle=null;continue;}
    if(has(52,92,65))continue;

    if(/[XY]\s*-?\s*[#\[]/.test(line)){
      warnings.add("X/Y заданы через переменные, такие точки пропущены");
      if(/X\s*-?\s*[#\[]/.test(line))x=null;if(/Y\s*-?\s*[#\[]/.test(line))y=null;
    }
    const xv=last("X"),yv=last("Y"),zv=last("Z"),rv=last("R"),qv=last("Q"),fv=last("F"),lv=last("L");
    const moved=xv!==undefined||yv!==undefined;
    // In a cycle block R and Z belong to the cycle; incremental X/Y repeat L times.
    const repeats=cycle&&lv!==undefined?lv:1;
    if(zv!==undefined)z=zv*scale;if(rv!==undefined)r=rv*scale;if(qv!==undefined)q=qv*scale;if(fv!==undefined)feed=fv*scale;
    // The block that starts a cycle drills at the current position even without X/Y.
    const drills=cycle&&(moved||found.length===1);
    for(let n=0;n<(drills?repeats:1);n++){
      if(xv!==undefined)x=abs?xv*scale:x===null?null:x+xv*scale;
      if(yv!==undefined)y=abs?yv*scale:y===null?null:y+yv*scale;
      if(!drills)break;
      if(plane!==17){warnings.add("Циклы в плоскости G18/G19 пропущены");break;}
      if(x===null||y===null){warnings.add("Есть цикл без известной позиции X/Y, точка пропущена");break;}
      holes.push({line:i+1,x,y,z,r,q,cycle,feed,retract,absolute:abs,depth:abs&&z!==null&&r!==null?Math.abs(z-r):null});
    }
  }
  if(offsets.size>1)warnings.add("Несколько рабочих нулей ("+[...offsets].join(", ")+"): точки из разных систем координат");
  else if(offsets.size===1)warnings.add([...offsets][0]+": значение нуля на станке не учитывается");

  const seen=new Set();
  for(const h of holes){
    const issues=[];
    if(h.z===null)issues.push("нет Z");if(h.r===null)issues.push("нет R");
    if(h.feed===null||h.feed<=0)issues.push("нет положительной подачи F");
    if((h.cycle==="G83"||h.cycle==="G73")&&(h.q===null||h.q<=0))issues.push(h.cycle+": нет положительного шага Q");
    if(h.z!==null&&h.r!==null&&Math.abs(h.r-h.z)<1e-9)issues.push("Z совпадает с R, глубина равна нулю");
    if(!h.absolute)issues.push("G91: глубина не оценивается");
    const key=h.cycle+":"+Math.round(h.x*1000)+":"+Math.round(h.y*1000);
    if(seen.has(key))issues.push("повторная точка XY, проверьте, намеренно ли");
    seen.add(key);
    if(issues.length)diagnostics.push({line:h.line,cycle:h.cycle,issues});
  }
  return{holes,lines:lines.length,units,warnings:[...warnings],diagnostics,unsafe};
}
