import test from "node:test";
import assert from "node:assert/strict";
import { detectMeshHoles } from "../analyzer-engine.js";

function norm(v){const n=Math.hypot(...v);return v.map(x=>x/n);}
function cross(a,b){return[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function frame(direction){const d=norm(direction),ref=Math.abs(d[2])<.9?[0,0,1]:[0,1,0],u=norm(cross(d,ref)),v=norm(cross(d,u));return{d,u,v};}
function addQuad(triangles,a,b,c,d){triangles.push([a,b,c],[a,c,d]);}
function obliqueBoreMesh(direction=[1,1,1],radius=4){
  const triangles=[],half=20,corners=[
    [-half,-half,-half],[half,-half,-half],[half,half,-half],[-half,half,-half],
    [-half,-half,half],[half,-half,half],[half,half,half],[-half,half,half]
  ];
  const faces=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
  for(const f of faces)addQuad(triangles,...f.map(i=>corners[i]));
  const {d,u,v}=frame(direction),rings=24,around=64,length=20;
  for(let k=0;k<rings;k++){
    const t0=-length/2+length*k/rings,t1=-length/2+length*(k+1)/rings;
    for(let j=0;j<around;j++){
      const a0=2*Math.PI*j/around,a1=2*Math.PI*(j+1)/around;
      const point=(t,a)=>[0,1,2].map(i=>d[i]*t+radius*(u[i]*Math.cos(a)+v[i]*Math.sin(a)));
      const p00=point(t0,a0),p01=point(t0,a1),p10=point(t1,a0),p11=point(t1,a1);
      addQuad(triangles,p00,p10,p11,p01);
    }
  }
  return{triangles,min:[-half,-half,-half],max:[half,half,half],size:[40,40,40]};
}

for(const direction of [[1,1,0],[1,-1,0],[1,0,1],[1,0,-1],[0,1,1],[0,1,-1],[1,1,1],[1,1,-1],[1,-1,1],[-1,1,1]]){
  test("detects a bore aligned to oblique direction "+direction.join(","),()=>{
    const mesh=obliqueBoreMesh(direction),holes=detectMeshHoles(mesh),target=norm(direction);
    const candidates=holes.filter(h=>h.axis==="OBLIQUE"&&Math.hypot(...h.direction.map((v,i)=>v-target[i]))<1e-8);
    assert.ok(candidates.length>0,"expected at least one oblique circular-section candidate");
    const best=candidates.reduce((a,b)=>Math.abs(a.diameter-8)<Math.abs(b.diameter-8)?a:b);
    assert.ok(Math.abs(best.diameter-8)<0.15,"detected diameter should be close to 8 mm");
    assert.ok(Math.hypot(...[best.center[0]*target[1]-best.center[1]*target[0],best.center[0]*target[2]-best.center[2]*target[0],best.center[1]*target[2]-best.center[2]*target[1]])<0.25,"detected center should lie on the bore axis");
  });
}


for(const [direction,axis] of [[[1,0,0],"X"],[[0,1,0],"Y"],[[0,0,1],"Z"]]){
  test("preserves the original "+axis+"-axis bore detection",()=>{
    const holes=detectMeshHoles(obliqueBoreMesh(direction));
    const candidates=holes.filter(h=>h.axis===axis);
    assert.ok(candidates.length>0,"expected an axial "+axis+" candidate");
    const best=candidates.reduce((a,b)=>Math.abs(a.diameter-8)<Math.abs(b.diameter-8)?a:b);
    assert.ok(Math.abs(best.diameter-8)<0.15,"axial diameter should be close to 8 mm");
    const centerError=axis==="X"?Math.hypot(best.center[1],best.center[2]):axis==="Y"?Math.hypot(best.center[0],best.center[2]):Math.hypot(best.center[0],best.center[1]);
    assert.ok(centerError<0.25,"axial center should remain on the expected axis");
  });
}

test("does not report a solid cube as a nested circular hole",()=>{
  const mesh=obliqueBoreMesh([0,0,1]);
  mesh.triangles=mesh.triangles.slice(0,12);
  assert.equal(detectMeshHoles(mesh).length,0,"a solid cube has no inner circular contour");
});
