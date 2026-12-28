import { PictureLayer } from "./reliefProcessor";
import type { ReliefWorkerRequest, ReliefWorkerResponse } from "./reliefWorker";

type ReliefResultCallback = (res: ReliefWorkerResponse) => void;

/**
 * Latest-request-wins Web Worker dispatcher for heavy multi-megapixel relief heightfield
 * processing (bicubic resampling, bilateral de-banding, smoothing, unsharp mask, draft angle).
 * Never queues stale frames while dragging sliders: at most 1 job is in flight and 1 pending.
 */
export class ReliefWorkerClient {
  private worker: Worker | null = null;
  private busy = false;
  private seqCounter = 0;
  private pendingReq: Omit<ReliefWorkerRequest, "seq"> | null = null;
  private onResult: ReliefResultCallback;

  constructor(onResult: ReliefResultCallback) {
    this.onResult = onResult;
    if (typeof Worker !== "undefined") {
      try {
        this.worker = new Worker(new URL("./reliefWorker.ts", import.meta.url), {
          type: "module",
        });
        this.worker.onmessage = (ev: MessageEvent<ReliefWorkerResponse>) => {
          this.busy = false;
          if (this.pendingReq) {
            const next = this.pendingReq;
            this.pendingReq = null;
            this.dispatchNow(next);
          }
          this.onResult(ev.data);
        };
        this.worker.onerror = () => {
          this.busy = false;
        };
      } catch {
        this.worker = null;
      }
    }
  }

  get isAvailable(): boolean {
    return this.worker !== null;
  }

  request(req: Omit<ReliefWorkerRequest, "seq">): void {
    if (!this.worker) return;
    if (this.busy) {
      // Coalesce intermediate slider ticks so only the newest slider state runs next!
      this.pendingReq = req;
      return;
    }
    this.dispatchNow(req);
  }

  private dispatchNow(req: Omit<ReliefWorkerRequest, "seq">): void {
    if (!this.worker) return;
    this.busy = true;
    const seq = ++this.seqCounter;
    // Clone Float32Arrays only at worker dispatch boundary so caller state is never detached
    const clonedLayers: PictureLayer[] = req.layers.map((l) => ({
      ...l,
      source: {
        ...l.source,
        data: new Float32Array(l.source.data),
      },
    }));
    const clonedSculpt = req.sculptDelta ? new Float32Array(req.sculptDelta) : undefined;
    const transferables: Transferable[] = clonedLayers.map((l) => l.source.data.buffer);
    if (clonedSculpt) transferables.push(clonedSculpt.buffer);

    const payload: ReliefWorkerRequest = {
      ...req,
      seq,
      layers: clonedLayers,
      sculptDelta: clonedSculpt,
    };
    this.worker.postMessage(payload, transferables);
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pendingReq = null;
    this.busy = false;
  }
}
