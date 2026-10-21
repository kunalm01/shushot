/**
 * Talks to the detection worker (src/worker/detect-worker.js) with promises. Each request
 * carries an id and resolves with the worker's reply for that id.
 */
export function createDetector(base) {
  const worker = new Worker(`${base}detect-worker.js`, { name: 'shushot-detect' });
  const pending = new Map();
  let nextId = 1;

  worker.addEventListener('message', ({ data }) => {
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (data.type === 'error') request.reject(new Error(data.message));
    else request.resolve(data);
  });
  worker.addEventListener('error', (event) => {
    for (const request of pending.values())
      request.reject(new Error(event.message || 'Detection worker failed'));
    pending.clear();
  });

  function send(message, transfer = []) {
    const id = nextId;
    nextId += 1;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ ...message, id }, transfer);
    });
  }

  return {
    /** Runs the text detectors over an OCR document. Resolves to findings. */
    async text(doc, options) {
      return (await send({ type: 'text', doc, options })).findings;
    },
    /**
     * Finds faces and codes. The bitmap is transferred to the worker and closed there, so
     * pass a copy. Resolves to { findings, warnings }.
     */
    async visual(bitmap) {
      const { findings, warnings } = await send({ type: 'visual', bitmap }, [bitmap]);
      return { findings, warnings };
    },
  };
}
