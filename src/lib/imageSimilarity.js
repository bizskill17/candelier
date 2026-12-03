// Compare small pixel grids. Coordinates are relative to the detected object's bounds.
const SIDE = 64;
const GRID = 12;
const meanDifference = (a, b) => a.reduce((sum, n, i) => sum + Math.abs(n - b[i]), 0) / a.length;

export function describePixels(pixels) {
  const border = [[], [], []];
  const rgb = new Uint8Array(SIDE * SIDE * 3);
  for (let i = 0; i < SIDE * SIDE; i++) {
    const alpha = pixels[4*i+3] / 255;
    for (let c = 0; c < 3; c++) {
      const value = Math.round(pixels[4*i+c] * alpha + 255 * (1-alpha));
      rgb[3*i+c] = value;
      if (i < SIDE || i >= SIDE*(SIDE-1) || i % SIDE === 0 || i % SIDE === SIDE-1) border[c].push(value);
    }
  }
  const background = border.map(values => values.sort((a,b) => a-b)[Math.floor(values.length/2)]);
  const mask = new Uint8Array(SIDE*SIDE);
  let left = SIDE, right = -1, top = SIDE, bottom = -1, count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (Math.max(...background.map((v,c) => Math.abs(v-rgb[3*i+c]))) < 32) continue;
    const x = i % SIDE, y = Math.floor(i/SIDE);
    mask[i] = 1;
    count++;
    left = Math.min(left,x); right = Math.max(right,x);
    top = Math.min(top,y); bottom = Math.max(bottom,y);
  }
  const hasShape = count >= 12 && count < mask.length * 0.9;
  if (!hasShape) { left=0; top=0; right=SIDE-1; bottom=SIDE-1; }
  const width=right-left+1, height=bottom-top+1;
  const shape=[], tone=[], colour=[0,0,0];
  let colourCount=0;
  for (let y=0; y<GRID; y++) for (let x=0; x<GRID; x++) {
    let ink=0, light=0, samples=0;
    const x0=left+Math.floor(x*width/GRID), y0=top+Math.floor(y*height/GRID);
    for (let py=y0; py<Math.max(y0+1,top+Math.floor((y+1)*height/GRID)); py++) {
      for (let px=x0; px<Math.max(x0+1,left+Math.floor((x+1)*width/GRID)); px++) {
        const i=py*SIDE+px;
        ink+=mask[i]; samples++;
        light+=(0.299*rgb[3*i]+0.587*rgb[3*i+1]+0.114*rgb[3*i+2])/255;
        if (mask[i] || !hasShape) {
          colourCount++;
          for (let c=0;c<3;c++) colour[c]+=rgb[3*i+c]/255;
        }
      }
    }
    shape.push(ink/samples); tone.push(light/samples);
  }
  return {shape,tone,colour:colour.map(v=>v/Math.max(1,colourCount)),hasShape,aspect:Math.log(width/height)};
}

export function visualDistance(a,b) {
  const appearance=meanDifference(a.tone,b.tone);
  const colour=meanDifference(a.colour,b.colour);
  if (!a.hasShape || !b.hasShape) return 0.8*appearance + 0.2*colour + (a.hasShape!==b.hasShape ? 0.25 : 0);
  return 0.55*meanDifference(a.shape,b.shape) + 0.2*Math.min(1,Math.abs(a.aspect-b.aspect)) + 0.2*appearance + 0.05*colour;
}

export async function describePhoto(url) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width=SIDE; canvas.height=SIDE;
  const ctx=canvas.getContext('2d');
  // Extend boundary pixels into the padding so a non-square photo keeps its proportions.
  const scale=Math.min(SIDE/image.naturalWidth,SIDE/image.naturalHeight);
  const w=Math.max(1,Math.round(image.naturalWidth*scale)), h=Math.max(1,Math.round(image.naturalHeight*scale));
  const x=Math.floor((SIDE-w)/2), y=Math.floor((SIDE-h)/2);
  ctx.drawImage(image,x,y,w,h);
  if (x || w<SIDE) {
    ctx.drawImage(image,0,0,1,image.naturalHeight,0,y,x,h);
    ctx.drawImage(image,image.naturalWidth-1,0,1,image.naturalHeight,x+w,y,SIDE-w-x,h);
  }
  if (y || h<SIDE) {
    ctx.drawImage(image,0,0,image.naturalWidth,1,x,0,w,y);
    ctx.drawImage(image,0,image.naturalHeight-1,image.naturalWidth,1,x,y+h,w,SIDE-h-y);
  }
  return describePixels(ctx.getImageData(0,0,SIDE,SIDE).data);
}
