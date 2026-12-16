// Reads text out of a resume file inside the browser. Nothing is uploaded anywhere.
export type ReadOptions = { onProgress?: (note: string, fraction: number) => void; signal?: AbortSignal };
export type ReadResult = { text: string; scanned: boolean };

// Reads text from a photo or scanned page on this device. The engine and English data are served from /ocr, so nothing leaves the phone.
async function ocr(images: (Blob | HTMLCanvasElement)[], opts: ReadOptions): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  let page = 0;
  const worker = await createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/ocr", gzip: true, workerBlobURL: false,
    logger: m => { if (m.status === "recognizing text") opts.onProgress?.(`Reading page ${page} of ${images.length}`, (page - 1 + m.progress) / images.length); },
  });
  try {
    const out: string[] = [];
    for (const img of images) {
      if (opts.signal?.aborted) throw new Error("Cancelled.");
      page++; opts.onProgress?.(`Reading page ${page} of ${images.length}`, (page - 1) / images.length);
      out.push((await worker.recognize(img)).data.text);
    }
    return out.join("\n");
  } finally { await worker.terminate(); }
}

export async function extractResumeText(file: File, opts: ReadOptions = {}): Promise<string> {
  return (await readResume(file, opts)).text;
}

export async function readResume(file: File, opts: ReadOptions = {}): Promise<ReadResult> {
  const name = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
    const pages: string[] = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 6); p++) {
      const content = await (await pdf.getPage(p)).getTextContent();
      const rows = new Map<number, { x: number; s: string }[]>();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 3);
        (rows.get(y) ?? rows.set(y, []).get(y)!).push({ x: item.transform[4], s: item.str });
      }
      pages.push([...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, r]) => r.sort((a, b) => a.x - b.x).map(i => i.s).join(" ")).join("\n"));
    }
    const text = pages.join("\n");
    if (text.replace(/\s/g, "").length < 30) {
      const canvases: HTMLCanvasElement[] = [];
      for (let p = 1; p <= Math.min(pdf.numPages, 3); p++) {
        const pg = await pdf.getPage(p), vp = pg.getViewport({ scale: 2 });
        const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
        await pg.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise; canvases.push(c);
      }
      const t = await ocr(canvases, opts);
      if (t.replace(/\s/g, "").length < 30) throw new Error("We could not read this scan. Please try a clearer photo, or fill your details by hand.");
      return { text: t, scanned: true };
    }
    return { text, scanned: false };
  }
  if (name.endsWith(".docx") || file.type.includes("wordprocessingml")) {
    const mammoth = await import("mammoth/mammoth.browser");
    return { text: (await mammoth.extractRawText({ arrayBuffer: buffer })).value, scanned: false };
  }
  if (name.endsWith(".doc")) throw new Error("Old .doc files cannot be read. Save it as PDF or DOCX and upload again.");
  if (file.type.startsWith("image/") || /\.(jpe?g|png)$/.test(name)) {
    const t = await ocr([file], opts);
    if (t.replace(/\s/g, "").length < 30) throw new Error("We could not read this photo. Please try a clearer, straight, well-lit photo, or fill your details by hand.");
    return { text: t, scanned: true };
  }
  throw new Error("This file type cannot be read. Upload a PDF, DOCX, JPG or PNG.");
}
