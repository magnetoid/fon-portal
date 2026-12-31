/** A small picture of a photo or a film, drawn in the browser of whoever uploads it. The original stays as it is. */
const EDGE = 960, WAIT = 15_000;

async function frameOf(file: File): Promise<HTMLVideoElement> {
  const film = document.createElement("video"), address = URL.createObjectURL(file);
  film.muted = true; film.playsInline = true; film.preload = "auto";
  try {
    await new Promise<void>((done, no) => {
      const timer = setTimeout(() => no(new Error("too slow")), WAIT);
      film.onerror = () => { clearTimeout(timer); no(new Error("not a film for this browser")); };
      // The first moment of a film is often black.
      film.onloadeddata = () => { film.onseeked = () => { clearTimeout(timer); done(); }; film.currentTime = Math.min(2, (film.duration || 0) / 2); };
      film.src = address;
    });
    return film;
  } finally { setTimeout(() => URL.revokeObjectURL(address), 1000); }
}
/** Nothing when this browser cannot show the file. Then the upload goes on without it. */
export async function smallPicture(file: File): Promise<File | null> {
  try {
    const film = /\.(mp4|mov|webm)$/i.test(file.name), photo = /\.(jpe?g|png|gif|webp|avif|heic|tiff?)$/i.test(file.name);
    if (!film && !photo) return null;
    const from = film ? await frameOf(file) : await createImageBitmap(file);
    const [w, h] = from instanceof HTMLVideoElement ? [from.videoWidth, from.videoHeight] : [from.width, from.height];
    if (!w || !h) return null;
    const part = Math.min(1, EDGE / Math.max(w, h)), paper = document.createElement("canvas");
    paper.width = Math.max(1, Math.round(w * part)); paper.height = Math.max(1, Math.round(h * part));
    const pen = paper.getContext("2d");
    if (!pen) return null;
    // JPEG has no see-through parts.
    pen.fillStyle = "#fff"; pen.fillRect(0, 0, paper.width, paper.height);
    pen.drawImage(from, 0, 0, paper.width, paper.height);
    const bytes = await new Promise<Blob | null>((done) => paper.toBlob(done, "image/jpeg", 0.82));
    return bytes && new File([bytes], `${file.name.replace(/\.[^.]*$/, "").slice(0, 180)}-small.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch { return null; }
}
