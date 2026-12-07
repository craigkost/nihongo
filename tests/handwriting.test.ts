import {describe,expect,it} from 'vitest';
import {gradeDrawing} from '../src/lib/handwriting';

const across=[{x:12,y:47},{x:97,y:47}];
const down=[{x:53,y:10},{x:53,y:95}];
const reference=[across,down];

describe('KanjiVG handwriting grading',()=>{
  it('accepts strokes with slight whole-character drift',()=>{
    const moved=reference.map(stroke=>stroke.map(({x,y})=>({x:x*.92+7,y:y*.92+5})));
    expect(gradeDrawing(moved,reference)).toMatchObject({shape:100,order:100,direction:100});
  });
  it('separates stroke order and direction from shape',()=>{
    const grade=gradeDrawing([down,[...across].reverse()],reference);
    expect(grade).toMatchObject({shape:100,order:0,direction:50});
    expect(grade.strokes.map(stroke=>stroke.expected)).toEqual([1,0]);
    expect(grade.strokes[1].reversed).toBe(true);
  });
  it('penalizes missing ink and does not pass dots as long strokes',()=>{
    expect(gradeDrawing([across],reference).shape).toBeLessThanOrEqual(50);
    expect(gradeDrawing([[{x:53,y:53}]],reference).shape).toBeLessThan(25);
    expect(gradeDrawing([],reference)).toMatchObject({shape:0,order:0,direction:0});
  });
  it('penalizes extra strokes and leaves the matched shapes intact',()=>{
    const grade=gradeDrawing([...reference,[{x:2,y:2},{x:9,y:9}]],reference);
    expect(grade).toMatchObject({shape:67,order:67,direction:67});
    expect(grade.strokes[2].expected).toBeNull();
  });
});
