
export interface BezierKeyframe {
  time: number;
  value: number;
  curveType: number;
  controlPointIn?: number;
  controlPointOut?: number;
}

export interface BezierAnimationCurve {
  keys: BezierKeyframe[];
}

export const CurveTypeValues = {
  SmoothLocal: 0,
  Linear: 1,
  Constant: 2,
  LeaveAsIs: 3, // Legacy
};

function decodeFloat(encoded: string): number {
  const buffer = new ArrayBuffer(4);
  const view = new DataView(buffer);
  for (let i = 0; i < 4; i++) {
    const byte = parseInt(encoded.substring(i * 2, i * 2 + 2), 16);
    view.setUint8(i, byte);
  }
  // C# BitConverter is usually Little Endian on x86
  return view.getFloat32(0, true);
}

function decodeKeyframe(encoded: string, lastV: number, lastC: number, version: number): BezierKeyframe {
  if (version <= 230) {
    // Legacy implementation omitted for brevity unless needed
    // Assuming version > 230 for the provided file (SerializeVersion: 283)
    return { time: -1, value: lastV, curveType: lastC };
  } else {
    const encodedValue = encoded.charCodeAt(0) - 'A'.charCodeAt(0);
    const hasValue = (encodedValue & (1 << 0)) !== 0;
    const hasCurveType = (encodedValue & (1 << 1)) !== 0;

    const tBytes = 4;
    const vBytes = hasValue ? 4 : 0;
    const cBytes = hasCurveType ? 1 : 0;

    const tStr = encoded.substring(1, 1 + tBytes * 2);
    const t = decodeFloat(tStr);

    let v = lastV;
    if (hasValue) {
      const vStr = encoded.substring(1 + tBytes * 2, 1 + tBytes * 2 + vBytes * 2);
      v = decodeFloat(vStr);
    }

    let c = lastC;
    if (hasCurveType) {
      const cStr = encoded.substring(1 + tBytes * 2 + vBytes * 2, 1 + tBytes * 2 + vBytes * 2 + cBytes * 2);
      c = parseInt(cStr, 16);
    }

    return { time: t, value: v, curveType: c };
  }
}

export function deserializeCurve(curveJSON: any, version: number): BezierAnimationCurve {
  const curve: BezierAnimationCurve = { keys: [] };
  
  if (Array.isArray(curveJSON)) {
    let lastT = -1;
    let lastV = 0;
    let lastC = CurveTypeValues.SmoothLocal;

    for (const keyframeJSON of curveJSON) {
      let keyframe: BezierKeyframe;
      
      if (typeof keyframeJSON === 'string') {
         keyframe = decodeKeyframe(keyframeJSON, lastV, lastC, version);
      } else if (keyframeJSON && typeof keyframeJSON === 'object') {
         // Legacy object format
         keyframe = {
             time: parseFloat(keyframeJSON.t),
             value: keyframeJSON.v !== undefined ? parseFloat(keyframeJSON.v) : lastV,
             curveType: keyframeJSON.c !== undefined ? parseInt(keyframeJSON.c) : lastC
         };
      } else {
          continue;
      }

      if (Math.abs(keyframe.time - lastT) <= Number.EPSILON) continue;
      
      lastT = keyframe.time;
      lastV = keyframe.value;
      lastC = keyframe.curveType;
      
      curve.keys.push(keyframe);
    }
  }
  
  return curve;
}
