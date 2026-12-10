// Runs the scan off the main thread so the page stays responsive on big servers.
import { runScan, type InputFile } from './scan.ts';

self.onmessage = (e: MessageEvent<{ files: InputFile[] }>) => {
  try {
    self.postMessage({ ok: true, report: runScan(e.data.files) });
  } catch (err) {
    self.postMessage({ ok: false, error: (err as Error)?.message ?? String(err) });
  }
};
