export type Point={x:number;y:number};
export type Trace=Point[];
export const drawingSize=109;
const samples=32;
const matchLimit=24;

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

function resample(trace:Trace):Trace {
  const lengths=[0];
  for (let i=1;i<trace.length;i++) lengths.push(lengths[i-1]+distance(trace[i-1],trace[i]));
  const length=lengths.at(-1)??0;
  let segment=1;
  return Array.from({length:samples},(_,i)=>{
    if (!length) return trace[0];
    const target=i*length/(samples-1);
    while (segment<lengths.length-1&&lengths[segment]<target) segment++;
    const span=lengths[segment]-lengths[segment-1];
    const t=span?(target-lengths[segment-1])/span:0;
    const a=trace[segment-1],b=trace[segment];
    return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
  });
}

function bounds(strokes:Trace[]) {
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for (const stroke of strokes) for (const point of stroke) {
    left=Math.min(left,point.x);right=Math.max(right,point.x);
    top=Math.min(top,point.y);bottom=Math.max(bottom,point.y);
  }
  return {x:(left+right)/2,y:(top+bottom)/2,size:Math.max(right-left,bottom-top)};
}

// Find the lowest total cost one-to-one assignment (Hungarian algorithm).
// Dummy rows and columns absorb missing or extra strokes.
function assign(cost:number[][]) {
  const n=cost.length, u=Array(n+1).fill(0),v=Array(n+1).fill(0),row=Array(n+1).fill(0),previous=Array(n+1).fill(0);
  for (let i=1;i<=n;i++) {
    row[0]=i;
    let column=0;
    const min=Array(n+1).fill(Infinity),used=Array(n+1).fill(false);
    do {
      used[column]=true;
      const i0=row[column];
      let delta=Infinity,next=0;
      for (let j=1;j<=n;j++) if (!used[j]) {
        const candidate=cost[i0-1][j-1]-u[i0]-v[j];
        if (candidate<min[j]) {min[j]=candidate;previous[j]=column;}
        if (min[j]<delta) {delta=min[j];next=j;}
      }
      for (let j=0;j<=n;j++) {
        if (used[j]) {u[row[j]]+=delta;v[j]-=delta;}
        else min[j]-=delta;
      }
      column=next;
    } while (row[column]!==0);
    do {
      const next=previous[column];
      row[column]=row[next];column=next;
    } while (column!==0);
  }
  const assigned=Array(n).fill(-1);
  for (let j=1;j<=n;j++) assigned[row[j]-1]=j-1;
  return assigned;
}

export const drawingVerdicts=['Correct','Almost','Wrong'] as const;
export type DrawingVerdict=typeof drawingVerdicts[number];

export interface DrawingGrade {
  verdict:DrawingVerdict;
  shape:number;order:number;direction:number;
  strokes:{expected:number|null;quality:number;reversed:boolean}[];
}

export function gradeDrawing(drawn:Trace[],reference:Trace[]):DrawingGrade {
  if (!drawn.length||!reference.length) return {verdict:'Wrong',shape:0,order:0,direction:0,strokes:[]};
  const actualBounds=bounds(drawn),expectedBounds=bounds(reference);
  // A small whole-character adjustment tolerates centering and size differences
  // while retaining the placement and proportions of the individual strokes.
  const sameCount=drawn.length===reference.length;
  const scale=sameCount?clamp(expectedBounds.size/Math.max(1,actualBounds.size),.8,1.25):1;
  const dx=sameCount?clamp(expectedBounds.x-actualBounds.x,-10,10):0;
  const dy=sameCount?clamp(expectedBounds.y-actualBounds.y,-10,10):0;
  const actual=drawn.map(stroke=>resample(stroke.map(point=>({
    x:actualBounds.x+(point.x-actualBounds.x)*scale+dx,
    y:actualBounds.y+(point.y-actualBounds.y)*scale+dy,
  }))));
  const expected=reference.map(resample);
  const comparisons=actual.map(stroke=>expected.map(other=>{
    let forward=0,backward=0;
    for (let i=0;i<samples;i++) {
      forward+=distance(stroke[i],other[i])/samples;
      backward+=distance(stroke[i],other[samples-1-i])/samples;
    }
    const shorter=Math.min(forward,backward);
    return {cost:shorter,reversed:backward+1.5<forward};
  }));
  const count=Math.max(actual.length,expected.length);
  const assigned=assign(Array.from({length:count},(_,i)=>Array.from({length:count},(_,j)=>comparisons[i]?.[j]?.cost??matchLimit)));
  const strokes=actual.map((_,i)=>{
    const j=assigned[i], match=comparisons[i][j];
    if (!match||match.cost>=matchLimit) return {expected:null,quality:0,reversed:false};
    return {expected:j,quality:Math.round(100*clamp((matchLimit-match.cost)/(matchLimit-4),0,1)),reversed:match.reversed};
  });
  const percent=(n:number)=>Math.round(100*n/count);
  const shape=Math.round(strokes.reduce((sum,stroke)=>sum+stroke.quality,0)/count);
  const order=percent(strokes.filter((stroke,index)=>stroke.expected===index).length);
  const direction=percent(strokes.filter(stroke=>stroke.expected!==null&&!stroke.reversed).length);
  const wrong=!sameCount||shape<55||strokes.some(stroke=>stroke.expected===null||stroke.quality<30);
  const correct=order===100&&direction===100&&shape>=85&&strokes.every(stroke=>stroke.quality>=75);
  return {verdict:wrong?'Wrong':correct?'Correct':'Almost',shape,order,direction,strokes};
}
