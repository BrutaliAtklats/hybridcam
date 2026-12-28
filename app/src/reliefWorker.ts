import {
  computeBaseMask,
  PictureLayer,
  processReliefLayers,
  ReliefSettings,
} from "./reliefProcessor";

export interface ReliefWorkerRequest {
  seq: number;
  enablePictureMode: boolean;
  layers: PictureLayer[];
  gridW: number;
  gridH: number;
  settings: ReliefSettings;
  widthMm: number;
  depthMm: number;
  sculptDelta?: Float32Array;
}

export interface ReliefWorkerResponse {
  seq: number;
  gridW: number;
  gridH: number;
  heights: Float32Array;
  baseMask: Uint8Array | undefined;
}

self.onmessage = (ev: MessageEvent<ReliefWorkerRequest>) => {
  const req = ev.data;
  const heights = req.enablePictureMode
    ? processReliefLayers(
        req.layers,
        req.gridW,
        req.gridH,
        req.settings,
        req.widthMm,
        req.depthMm,
        req.sculptDelta
      )
    : new Float32Array(req.gridW * req.gridH);

  const baseMask =
    heights.length === 0 ? undefined : computeBaseMask(heights, req.gridW, req.gridH, req.settings);

  const resp: ReliefWorkerResponse = {
    seq: req.seq,
    gridW: req.gridW,
    gridH: req.gridH,
    heights,
    baseMask,
  };

  const transfer: Transferable[] = [heights.buffer];
  if (baseMask) transfer.push(baseMask.buffer);
  (self as unknown as Worker).postMessage(resp, transfer);
};
