// Prepara las letras y el logo con los que el servidor dibuja la vista previa de cada oferta (servidor/oferta.js).
// Solo hay que repetirlo si cambian la letra o el logo: node herramientas/letras-imagen.cjs
// Formato: longitud del índice (4 bytes), índice en JSON y puntos con opacidad de 0 a 15.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const web = path.join(__dirname, "..", "web"), b64 = f => fs.readFileSync(path.join(web, f)).toString("base64");
const TEXTO = " " + Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join("") + "ÁÉÍÓÚÜÑÇÀÈÒÏáéíóúüñçàèòï€·…ºª¡¿–’";
const TAMANOS = { g: [206, "0123456789.€ "], m: [62, TEXTO], p: [46, TEXTO], n: [30, TEXTO] };
(async () => {
  const logo = fs.readFileSync(path.join(web, "index.html"), "utf8").match(/<g id="marca">.*?<\/svg>/s)[0].replace("</svg>", "").replace(/var\(--l2\)/g, "#fff").replace(/var\(--l[13]\)/g, "#000");
  const n = await chromium.launch(), p = await n.newPage();
  const { indice, datos } = await p.evaluate(async ({ TAMANOS, letra, logo }) => {
    document.fonts.add(await new FontFace("G", `url(data:font/woff2;base64,${letra})`, { weight: "700" }).load());
    const indice = {}, datos = [];
    const recorta = (g, w, h, ox, oy, blanco) => {
      const d = g.getImageData(0, 0, w, h).data, v = i => Math.round((blanco ? 255 - d[i * 4] : d[i * 4 + 3]) / 17);
      let x0 = w, x1 = -1, y0 = h, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (v(y * w + x)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 < 0) return [0, 0, 0, 0, 0];
      const r = [x0 - ox, y0 - oy, x1 - x0 + 1, y1 - y0 + 1, datos.length];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) datos.push(v(y * w + x));
      return r;
    };
    const lienzo = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d", { willReadFrequently: true }); };
    for (const [k, [px, letras]] of Object.entries(TAMANOS)) {
      const w = px * 2, h = px * 2, g = lienzo(w, h); g.font = `700 ${px}px G`; indice[k] = {};
      for (const c of new Set(letras)) { g.clearRect(0, 0, w, h); g.fillText(c, px / 2, px * 1.4); indice[k][c] = [Math.round(g.measureText(c).width * 10) / 10, ...recorta(g, w, h, px / 2, Math.round(px * 1.4))]; }
    }
    const im = new Image(); im.src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="352" height="72" viewBox="0 0 978 200">${logo}</svg>`); await im.decode();
    const g = lienzo(352, 72); g.fillStyle = "#fff"; g.fillRect(0, 0, 352, 72); g.drawImage(im, 0, 0); indice.logo = [352, ...recorta(g, 352, 72, 0, 0, true)];
    return { indice, datos };
  }, { TAMANOS, letra: b64("letras/gabarito-700.woff2"), logo });
  await n.close();
  const j = Buffer.from(JSON.stringify(indice)), l = Buffer.alloc(4); l.writeUInt32LE(j.length);
  fs.writeFileSync(path.join(web, "letras", "imagen.bin"), Buffer.concat([l, j, Buffer.from(datos)]));
  console.log("letras/imagen.bin", 4 + j.length + datos.length);
})();
