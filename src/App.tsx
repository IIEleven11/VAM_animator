import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, GizmoHelper, GizmoViewport, Line, TransformControls } from '@react-three/drei';
import { deserializeCurve, BezierAnimationCurve } from './utils/vam-serializer';
import * as THREE from 'three';
import { Play, Pause, SkipBack, SkipForward, Plus, Trash2, Move, Rotate3D } from 'lucide-react';

interface ControllerData {
  name: string;
  x: BezierAnimationCurve;
  y: BezierAnimationCurve;
  z: BezierAnimationCurve;
  rotX: BezierAnimationCurve;
  rotY: BezierAnimationCurve;
  rotZ: BezierAnimationCurve;
  rotW: BezierAnimationCurve;
}

interface AnimationClip {
  name: string;
  length: number;
  controllers: ControllerData[];
}

// Helper to update or add a keyframe
const updateCurveKeyframe = (curve: BezierAnimationCurve, time: number, value: number) => {
  const newCurve = { ...curve, keys: [...curve.keys] };
  // Find keyframe within 0.01s
  const existingIndex = newCurve.keys.findIndex(k => Math.abs(k.time - time) < 0.01);
  
  if (existingIndex !== -1) {
    newCurve.keys[existingIndex] = { ...newCurve.keys[existingIndex], value };
  } else {
    newCurve.keys.push({ time, value, curveType: 0 });
    newCurve.keys.sort((a, b) => a.time - b.time);
  }
  return newCurve;
};

const deleteCurveKeyframe = (curve: BezierAnimationCurve, time: number) => {
   const newCurve = { ...curve, keys: curve.keys.filter(k => Math.abs(k.time - time) >= 0.01) };
   return newCurve;
}

function evaluateCurve(curve: BezierAnimationCurve, time: number): number {
  if (!curve.keys || curve.keys.length === 0) return 0;
  if (curve.keys.length === 1) return curve.keys[0].value;

  // Find keyframe before and after time
  let prevKey = curve.keys[0];
  let nextKey = curve.keys[curve.keys.length - 1];

  if (time <= prevKey.time) return prevKey.value;
  if (time >= nextKey.time) return nextKey.value;

  for (let i = 0; i < curve.keys.length - 1; i++) {
    if (time >= curve.keys[i].time && time < curve.keys[i+1].time) {
      prevKey = curve.keys[i];
      nextKey = curve.keys[i+1];
      break;
    }
  }

  // Linear interpolation for now (Bezier requires more math)
  const t = (time - prevKey.time) / (nextKey.time - prevKey.time);
  return prevKey.value + (nextKey.value - prevKey.value) * t;
}

const ControllerVisualizer = ({ 
  controller, 
  currentTime, 
  isSelected, 
  onSelect,
  transformMode,
  onTransformEnd
}: { 
  controller: ControllerData, 
  currentTime: number, 
  isSelected: boolean, 
  onSelect: () => void,
  transformMode: 'translate' | 'rotate',
  onTransformEnd: (pos: THREE.Vector3, rot: THREE.Quaternion) => void
}) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const lastTimeRef = useRef<number>(currentTime);
  const isDraggingRef = useRef(false);

  useFrame(() => {
    if (meshRef.current && !isDraggingRef.current) {
      // Only update from animation if time changed or not dragging
      if (Math.abs(currentTime - lastTimeRef.current) > 0.0001 || !isSelected) {
          const x = evaluateCurve(controller.x, currentTime);
          const y = evaluateCurve(controller.y, currentTime);
          const z = evaluateCurve(controller.z, currentTime);
          
          // Rotation (Quaternion)
          const rx = evaluateCurve(controller.rotX, currentTime);
          const ry = evaluateCurve(controller.rotY, currentTime);
          const rz = evaluateCurve(controller.rotZ, currentTime);
          const rw = evaluateCurve(controller.rotW, currentTime);

          meshRef.current.position.set(x, y, z);
          meshRef.current.quaternion.set(rx, ry, rz, rw);
          lastTimeRef.current = currentTime;
      }
    }
  });

  // Generate path points and colors
  const { points, vertexColors } = useMemo(() => {
    const points: THREE.Vector3[] = [];
    const colors: [number, number, number][] = [];
    const duration = Math.max(
        controller.x.keys[controller.x.keys.length-1]?.time || 0,
        controller.y.keys[controller.y.keys.length-1]?.time || 0,
        controller.z.keys[controller.z.keys.length-1]?.time || 0
    );
    
    // Sample every 0.05s for smoother curve
    for (let t = 0; t <= duration; t += 0.05) {
      points.push(new THREE.Vector3(
        evaluateCurve(controller.x, t),
        evaluateCurve(controller.y, t),
        evaluateCurve(controller.z, t)
      ));
      
      // Gradient: Red (Start) -> Green (Middle) -> Blue (End)
      const progress = t / (duration || 1);
      let r = 0, g = 0, b = 0;
      if (progress < 0.5) {
          r = 1 - (progress * 2);
          g = progress * 2;
      } else {
          g = 1 - ((progress - 0.5) * 2);
          b = (progress - 0.5) * 2;
      }
      colors.push([r, g, b]);
    }
    return { points, vertexColors: colors };
  }, [controller]);

  return (
    <group>
      <mesh 
        ref={meshRef} 
        onClick={(e) => { e.stopPropagation(); onSelect(); }}
      >
        <boxGeometry args={[0.05, 0.05, 0.05]} />
        <meshStandardMaterial color={isSelected ? "yellow" : "orange"} />
      </mesh>
      {points.length > 1 && (
        <Line points={points} vertexColors={vertexColors} lineWidth={isSelected ? 3 : 1} />
      )}
      {isSelected && (
        <TransformControls 
            object={meshRef.current || undefined} 
            mode={transformMode}
            onMouseDown={() => { isDraggingRef.current = true; }}
            onMouseUp={() => { 
                isDraggingRef.current = false; 
                if (meshRef.current) {
                    onTransformEnd(meshRef.current.position, meshRef.current.quaternion);
                }
            }}
        />
      )}
    </group>
  );
};

function App() {
  const [clip, setClip] = useState<AnimationClip | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedControllerIndex, setSelectedControllerIndex] = useState<number | null>(null);
  const [transformMode, setTransformMode] = useState<'translate' | 'rotate'>('translate');
  
  // Temporary state to hold transform changes before keyframing
  const [pendingTransform, setPendingTransform] = useState<{pos: THREE.Vector3, rot: THREE.Quaternion} | null>(null);

  useEffect(() => {
    let frameId: number;
    let lastTime = performance.now();

    const loop = (time: number) => {
      if (isPlaying && clip) {
        const delta = (time - lastTime) / 1000;
        setCurrentTime(prev => (prev + delta) % clip.length);
      }
      lastTime = time;
      frameId = requestAnimationFrame(loop);
    };

    if (isPlaying) {
      frameId = requestAnimationFrame(loop);
    }

    return () => cancelAnimationFrame(frameId);
  }, [isPlaying, clip]);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target?.result as string);
        const version = parseInt(json.SerializeVersion || "0");
        
        if (json.Clips && json.Clips.length > 0) {
          const clipJson = json.Clips[0]; // Just take the first clip for now
          const controllers: ControllerData[] = [];

          if (clipJson.Controllers) {
            for (const c of clipJson.Controllers) {
              controllers.push({
                name: c.Controller,
                x: deserializeCurve(c.X, version),
                y: deserializeCurve(c.Y, version),
                z: deserializeCurve(c.Z, version),
                rotX: deserializeCurve(c.RotX, version),
                rotY: deserializeCurve(c.RotY, version),
                rotZ: deserializeCurve(c.RotZ, version),
                rotW: deserializeCurve(c.RotW, version),
              });
            }
          }

          setClip({
            name: clipJson.AnimationName,
            length: parseFloat(clipJson.AnimationLength),
            controllers
          });
        }
      } catch (err) {
        console.error("Failed to parse file", err);
        alert("Failed to parse file");
      }
    };
    reader.readAsText(file);
  };

  const handleAddKeyframe = () => {
      if (!clip || selectedControllerIndex === null) return;
      
      // Use pending transform if available, otherwise evaluate current curves
      let pos: THREE.Vector3;
      let rot: THREE.Quaternion;

      if (pendingTransform) {
          pos = pendingTransform.pos;
          rot = pendingTransform.rot;
      } else {
          const c = clip.controllers[selectedControllerIndex];
          pos = new THREE.Vector3(
              evaluateCurve(c.x, currentTime),
              evaluateCurve(c.y, currentTime),
              evaluateCurve(c.z, currentTime)
          );
          rot = new THREE.Quaternion(
              evaluateCurve(c.rotX, currentTime),
              evaluateCurve(c.rotY, currentTime),
              evaluateCurve(c.rotZ, currentTime),
              evaluateCurve(c.rotW, currentTime)
          );
      }

      const newControllers = [...clip.controllers];
      const c = { ...newControllers[selectedControllerIndex] };
      
      c.x = updateCurveKeyframe(c.x, currentTime, pos.x);
      c.y = updateCurveKeyframe(c.y, currentTime, pos.y);
      c.z = updateCurveKeyframe(c.z, currentTime, pos.z);
      
      c.rotX = updateCurveKeyframe(c.rotX, currentTime, rot.x);
      c.rotY = updateCurveKeyframe(c.rotY, currentTime, rot.y);
      c.rotZ = updateCurveKeyframe(c.rotZ, currentTime, rot.z);
      c.rotW = updateCurveKeyframe(c.rotW, currentTime, rot.w);

      newControllers[selectedControllerIndex] = c;
      setClip({ ...clip, controllers: newControllers });
      setPendingTransform(null); // Clear pending
  };

  const handleDeleteKeyframe = () => {
      if (!clip || selectedControllerIndex === null) return;

      const newControllers = [...clip.controllers];
      const c = { ...newControllers[selectedControllerIndex] };
      
      c.x = deleteCurveKeyframe(c.x, currentTime);
      c.y = deleteCurveKeyframe(c.y, currentTime);
      c.z = deleteCurveKeyframe(c.z, currentTime);
      
      c.rotX = deleteCurveKeyframe(c.rotX, currentTime);
      c.rotY = deleteCurveKeyframe(c.rotY, currentTime);
      c.rotZ = deleteCurveKeyframe(c.rotZ, currentTime);
      c.rotW = deleteCurveKeyframe(c.rotW, currentTime);

      newControllers[selectedControllerIndex] = c;
      setClip({ ...clip, controllers: newControllers });
  };

  return (
    <div className="flex flex-col h-screen bg-gray-900 text-white">
      <div className="flex-1 relative">
        <Canvas camera={{ position: [0, 1.5, 2], fov: 50 }} onPointerMissed={() => setSelectedControllerIndex(null)}>
           <color attach="background" args={['#111']} />
           <Grid infiniteGrid cellColor="#444" sectionColor="#666" fadeDistance={30} />
           <ambientLight intensity={0.5} />
           <pointLight position={[10, 10, 10]} />
           <OrbitControls makeDefault target={[0, 1, 0]} />
           <GizmoHelper alignment="bottom-right" margin={[80, 80]}>
             <GizmoViewport axisColors={['#9d4b4b', '#2f7f4f', '#3b5b9d']} labelColor="white" />
           </GizmoHelper>
           
           {clip && clip.controllers.map((c, i) => (
             <ControllerVisualizer 
                key={i} 
                controller={c} 
                currentTime={currentTime} 
                isSelected={i === selectedControllerIndex}
                onSelect={() => setSelectedControllerIndex(i)}
                transformMode={transformMode}
                onTransformEnd={(pos, rot) => setPendingTransform({ pos, rot })}
             />
           ))}
        </Canvas>
        
        <div className="absolute top-4 left-4 bg-gray-800 p-4 rounded shadow bg-opacity-90 max-w-sm">
           <h1 className="text-xl font-bold mb-4">VAM Animator</h1>
           <div className="mb-4">
             <label className="block text-sm font-medium text-gray-400 mb-2">Import Animation JSON</label>
             <input type="file" onChange={handleFileUpload} accept=".json" className="block w-full text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"/>
           </div>
           {clip && (
             <div className="text-sm space-y-1">
               <p>Clip: <span className="font-semibold">{clip.name}</span></p>
               <p>Duration: <span className="font-semibold">{clip.length.toFixed(2)}s</span></p>
               <p>Controllers: <span className="font-semibold">{clip.controllers.length}</span></p>
             </div>
           )}
           
           {selectedControllerIndex !== null && clip && (
               <div className="mt-4 pt-4 border-t border-gray-700">
                   <h2 className="font-bold mb-2 text-yellow-400">{clip.controllers[selectedControllerIndex].name}</h2>
                   <div className="flex space-x-2 mb-2">
                       <button 
                        onClick={() => setTransformMode('translate')} 
                        className={`p-2 rounded ${transformMode === 'translate' ? 'bg-blue-600' : 'bg-gray-700'}`}
                        title="Translate"
                       >
                           <Move size={16} />
                       </button>
                       <button 
                        onClick={() => setTransformMode('rotate')} 
                        className={`p-2 rounded ${transformMode === 'rotate' ? 'bg-blue-600' : 'bg-gray-700'}`}
                        title="Rotate"
                       >
                           <Rotate3D size={16} />
                       </button>
                   </div>
                   <div className="flex space-x-2">
                       <button onClick={handleAddKeyframe} className="flex-1 bg-green-600 hover:bg-green-700 p-2 rounded flex items-center justify-center gap-2 text-sm">
                           <Plus size={16} /> Keyframe
                       </button>
                       <button onClick={handleDeleteKeyframe} className="flex-1 bg-red-600 hover:bg-red-700 p-2 rounded flex items-center justify-center gap-2 text-sm">
                           <Trash2 size={16} /> Delete
                       </button>
                   </div>
                   {pendingTransform && <p className="text-xs text-yellow-500 mt-1">Changes pending...</p>}
               </div>
           )}
        </div>
      </div>
      
      <div className="h-48 bg-gray-800 border-t border-gray-700 p-4 flex flex-col">
         <div className="flex items-center justify-center space-x-4 mb-4">
            <button onClick={() => setCurrentTime(0)} className="p-2 hover:bg-gray-700 rounded"><SkipBack size={20} /></button>
            <button onClick={() => setIsPlaying(!isPlaying)} className="p-2 hover:bg-gray-700 rounded bg-blue-600 hover:bg-blue-700">
              {isPlaying ? <Pause size={24} /> : <Play size={24} />}
            </button>
            <button onClick={() => setCurrentTime(clip?.length || 0)} className="p-2 hover:bg-gray-700 rounded"><SkipForward size={20} /></button>
         </div>
         
         <div className="relative h-8 bg-gray-900 rounded cursor-pointer" 
              onClick={(e) => {
                if (!clip) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = e.clientX - rect.left;
                const t = (x / rect.width) * clip.length;
                setCurrentTime(t);
              }}>
            <div className="absolute top-0 left-0 h-full bg-blue-600 opacity-30" style={{ width: `${(currentTime / (clip?.length || 1)) * 100}%` }}></div>
            <div className="absolute top-0 h-full w-1 bg-white" style={{ left: `${(currentTime / (clip?.length || 1)) * 100}%` }}></div>
            
            {/* Keyframe indicators for selected controller */}
            {selectedControllerIndex !== null && clip && clip.controllers[selectedControllerIndex].x.keys.map((k, i) => (
                <div 
                    key={i} 
                    className="absolute top-2 w-1 h-4 bg-yellow-400 rounded-full pointer-events-none" 
                    style={{ left: `${(k.time / clip.length) * 100}%` }}
                />
            ))}
         </div>
         <div className="flex justify-between text-xs text-gray-400 mt-1">
            <span>0.00s</span>
            <span>{currentTime.toFixed(2)}s</span>
            <span>{clip?.length.toFixed(2) || "10.00"}s</span>
         </div>
      </div>
    </div>
  );
}

export default App;
