export interface AxeAim {angle:number;reach:number;height:number;weight:number}
export interface RigPose { clip:string; time:number; loop?:boolean; facing:number; scale:number; flash?:number; hiddenEquipment?: ('axe'|'shield'|'spear')[]; aim?:AxeAim|null }
export interface RigModel { phase?:string; clips:Map<string,{name:string;dur:number}> }
export interface IllfangRigRenderer { model:RigModel; canvas:HTMLCanvasElement; render(pose:RigPose):boolean; dispose():void }
export function parseIllfangGlb(buffer:ArrayBuffer):RigModel;
export function sampleIllfangRig(model:RigModel,clip:string,time:number,loop?:boolean,aim?:AxeAim|null):{joints:Float32Array;worlds:Float32Array[]};
export function rigProjection(facing:number,px:number,w:number,h:number,footX:number,footY:number,heightScale?:number):Float32Array;
export function axeEdge(model:RigModel,worlds:Float32Array[]):[number,number,number];
export const RIG_FOOT_Y: number;
export function createIllfangRigRenderer(buffer:ArrayBuffer):IllfangRigRenderer;
