/* In-app PDF preview using PDF.js (loaded on first use).
 * Android Chrome cannot render PDFs inside an <iframe>, so we draw pages to canvas. */
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174";
let libPromise;

function loadLib() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  libPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `${PDFJS}/pdf.min.js`;
    s.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.js`;
      resolve(window.pdfjsLib);
    };
    s.onerror = () => {
      libPromise = null;
      reject(new Error("Couldn't load the PDF viewer"));
    };
    document.head.appendChild(s);
  });
  return libPromise;
}

const dataUrlToBytes = (dataUrl) => {
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

/**
 * Render a PDF (data: URL) into `container`.
 * Returns a controller with zoomIn / zoomOut / destroy and the page count.
 */
export async function renderPdf(dataUrl, container, { onStatus } = {}) {
  const lib = await loadLib();
  const doc = await lib.getDocument({ data: dataUrlToBytes(dataUrl) }).promise;
  let zoom = 1;
  let token = 0;

  async function draw() {
    const my = ++token;
    const width = Math.max(240, container.clientWidth - 24);
    const frag = document.createDocumentFragment();
    for (let n = 1; n <= doc.numPages; n++) {
      if (my !== token) return;
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = (width / base.width) * zoom;
      const vp = page.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
      const canvas = document.createElement("canvas");
      canvas.width = vp.width;
      canvas.height = vp.height;
      canvas.style.width = `${Math.floor(base.width * scale)}px`;
      canvas.setAttribute("aria-label", `Page ${n} of ${doc.numPages}`);
      canvas.setAttribute("role", "img");
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      frag.appendChild(canvas);
      onStatus?.(`Page ${n} of ${doc.numPages}`);
    }
    if (my !== token) return;
    container.replaceChildren(frag);
  }
  await draw();
  return {
    pages: doc.numPages,
    zoomIn: () => ((zoom = Math.min(3, zoom + 0.25)), draw(), zoom),
    zoomOut: () => ((zoom = Math.max(0.5, zoom - 0.25)), draw(), zoom),
    destroy: () => {
      token++;
      doc.destroy();
    },
  };
}
