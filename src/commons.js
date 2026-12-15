const ENDPOINT = "https://commons.wikimedia.org/w/api.php";
const MAX_REINTENTOS = 5;

function esperar(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancelar);
      resolve();
    }, ms);
    function cancelar() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener("abort", cancelar, { once: true });
  });
}

function esperaReintento(response, intento) {
  const valor = response.headers.get("Retry-After");
  if (valor) {
    const segundos = Number(valor);
    if (Number.isFinite(segundos) && segundos >= 0) return segundos * 1000;
    const fecha = Date.parse(valor);
    if (Number.isFinite(fecha)) return Math.max(0, fecha - Date.now());
  }
  return Math.min(60000, 5000 * 2 ** intento) + Math.random() * 1000;
}

async function consultar(params, signal, alEsperar) {
  for (let intento = 0; ; intento++) {
    const response = await fetch(`${ENDPOINT}?${params}`, {
      signal,
      headers: {
        "Api-User-Agent":
          "CommonsExplora/0.1 (https://github.com/ItsNery/commons-explora)",
      },
    });
    if (response.status === 429 || response.status === 503) {
      if (intento >= MAX_REINTENTOS)
        throw new Error(
          "Commons sigue limitando las solicitudes. Conservamos las imágenes cargadas; espera unos minutos antes de volver a buscar",
        );
      const demora = esperaReintento(response, intento);
      alEsperar(Math.ceil(demora / 1000));
      await esperar(demora, signal);
      continue;
    }
    if (!response.ok) throw new Error(`Error HTTP ${response.status}`);
    const data = await response.json();
    if (data.error) throw new Error(data.error.info || data.error.code);
    return data;
  }
}

export async function cargarPagina(
  fuente,
  continuation,
  ancho,
  signal,
  alEsperar = () => {},
) {
  const base = {
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    ...(fuente.tipo === "categoria"
      ? {
          generator: "categorymembers",
          gcmtitle: `Category:${fuente.valor.replace(/^Category:/i, "").trim()}`,
          gcmtype: "file",
          gcmlimit: "50",
          ...(fuente.desde ? { gcmstartsortkeyprefix: fuente.desde } : {}),
        }
      : fuente.tipo === "imagenes"
        ? {
            generator: "search",
            gsrsearch: `${({ imagen: "filetype:bitmap|drawing -fileres:0", video: "filetype:video", audio: "filetype:audio", documento: "filemime:pdf", todos: "" })[fuente.contenido || "imagen"]} ${fuente.valor}`,
            gsrnamespace: "6",
            gsrlimit: "50",
            uselang: "es",
          }
        : {
            generator: "allimages",
            ...(fuente.tipo === "usuario" ? { gaiuser: fuente.valor } : {}),
            gaisort: "timestamp",
            gaidir: "older",
            gailimit: "50",
          }),
    prop: "coordinates|imageinfo",
    iiprop: "url|size|mime|mediatype|timestamp",
    iiurlwidth: String(ancho),
    colimit: "max",
  };
  const params = new URLSearchParams({ ...base, ...(continuation || {}) });
  const data = await consultar(params, signal, alEsperar);
  const archivos = [];
  for (const page of [...(data.query?.pages || [])].sort(
    (a, b) => (a.index ?? 0) - (b.index ?? 0),
  )) {
    const info = page.imageinfo?.[0];
    const coord = page.coordinates?.find(
      (c) =>
        Number.isFinite(c.lat) &&
        Number.isFinite(c.lon) &&
        (c.globe === undefined || c.globe === "earth"),
    );
    archivos.push({
      id: page.pageid,
      titulo: page.title.replace(/^File:/, ""),
      ...(info && {
        esImagen: info.mime?.startsWith("image/"),
        mime: info.mime,
        tipoMedio: info.mediatype === "VIDEO" ? "video" : info.mediatype === "AUDIO" ? "audio" : info.mime === "application/pdf" ? "documento" : info.mime?.startsWith("image/") ? "imagen" : "otro",
        fecha: info.timestamp,
        url: info.descriptionurl,
        miniatura: info.thumburl,
        ancho: info.thumbwidth || info.width,
        alto: info.thumbheight || info.height,
      }),
      ...(coord && { lat: coord.lat, lon: coord.lon }),
    });
  }
  return { archivos, continuation: data.continue || null };
}

export async function cargarImagenDelDia(fecha, ancho, signal) {
  const base = { format: "json", formatversion: "2", origin: "*" };
  const plantilla = await consultar(
    new URLSearchParams({
      ...base,
      action: "expandtemplates",
      prop: "wikitext",
      text: `{{Potd/${fecha}}}`,
    }),
    signal,
    () => {},
  );
  const nombre = (plantilla.expandtemplates?.wikitext || "")
    .trim()
    .replace(/^File:/i, "");
  if (!nombre || /[\[\]{}<>\n\r]/.test(nombre))
    throw new Error("Imagen del día no disponible");
  const datos = await consultar(
    new URLSearchParams({
      ...base,
      action: "query",
      titles: `File:${nombre}`,
      prop: "coordinates|imageinfo",
      iiprop: "url|size|mime|timestamp",
      iiurlwidth: String(ancho),
      colimit: "max",
    }),
    signal,
    () => {},
  );
  const page = datos.query?.pages?.[0];
  const info = page?.imageinfo?.[0];
  const coord = page?.coordinates?.find(
    (c) =>
      Number.isFinite(c.lat) &&
      Number.isFinite(c.lon) &&
      (c.globe === undefined || c.globe === "earth"),
  );
  if (
    !page?.pageid ||
    !info?.mime?.startsWith("image/") ||
    !info.thumburl ||
    !info.descriptionurl
  )
    throw new Error("Imagen del día no disponible");
  return {
    id: page.pageid,
    titulo: page.title.replace(/^File:/, ""),
    esImagen: true,
    mime: info.mime,
    fecha: info.timestamp,
    url: info.descriptionurl,
    miniatura: info.thumburl,
    ancho: info.thumbwidth || info.width,
    alto: info.thumbheight || info.height,
    ...(coord && { lat: coord.lat, lon: coord.lon }),
  };
}

export async function cargarDetalle(id, signal) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    pageids: String(id),
    prop: "imageinfo|categories",
    clshow: "!hidden",
    cllimit: "50",
    iiprop: "url|extmetadata",
    iiextmetadatalanguage: "es",
    iiextmetadatafilter:
      "ImageDescription|Artist|DateTimeOriginal|DateTime|LicenseShortName|UsageTerms|LicenseUrl",
    iiurlwidth: "960",
  });
  const data = await consultar(params, signal, () => {});
  const info = data.query?.pages?.[0]?.imageinfo?.[0];
  if (!info) throw new Error("No hay información disponible para este archivo");
  return {
    miniatura: info.thumburl,
    archivoUrl: info.url,
    metadatos: info.extmetadata || {},
    categorias: data.query?.pages?.[0]?.categories || [],
    masCategorias: Boolean(data.continue?.clcontinue),
  };
}

export async function cargarFuentesMedio(id, signal) {
  const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", pageids: String(id), prop: "videoinfo", viprop: "url|derivatives" });
  const data = await consultar(params, signal, () => {});
  const info = data.query?.pages?.[0]?.videoinfo?.[0];
  return (info?.derivatives || []).filter((fuente) => fuente.src && fuente.type);
}

export async function cargarCreditos(ids, signal) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    pageids: ids.join("|"),
    prop: "imageinfo",
    iiprop: "extmetadata",
    iiextmetadatalanguage: "es",
    iiextmetadatafilter: "Artist",
  });
  const data = await consultar(params, signal, () => {});
  return Object.fromEntries(
    (data.query?.pages || []).map((p) => [
      p.pageid,
      p.imageinfo?.[0]?.extmetadata?.Artist?.value || "",
    ]),
  );
}

export async function cargarSubcategorias(categoria, continuation, signal) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    list: "categorymembers",
    cmtitle: `Category:${categoria.replace(/^Category:/i, "").trim()}`,
    cmtype: "subcat",
    cmlimit: "50",
    ...(continuation || {}),
  });
  const data = await consultar(params, signal, () => {});
  return {
    categorias: data.query?.categorymembers || [],
    continuation: data.continue || null,
  };
}

export async function cargarCategoriasSuperiores(
  categoria,
  continuation,
  signal,
) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    prop: "categories",
    titles: `Category:${categoria.replace(/^Category:/i, "").trim()}`,
    clshow: "!hidden",
    cllimit: "50",
    ...(continuation || {}),
  });
  const data = await consultar(params, signal, () => {});
  return {
    categorias: data.query?.pages?.[0]?.categories || [],
    continuation: data.continue || null,
  };
}

export async function sugerirCategorias(prefijo, signal) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    list: "allcategories",
    acprefix: prefijo.replace(/^Category:/i, "").trim(),
    aclimit: "10",
  });
  const data = await consultar(params, signal, () => {});
  return (data.query?.allcategories || [])
    .map((c) => c.category ?? c["*"])
    .filter(Boolean);
}

export async function sugerirBusqueda(tipo, texto, signal) {
  if (tipo === "categoria") return sugerirCategorias(texto, signal);
  const consulta = texto.trim();
  const parametros =
    tipo === "usuario"
      ? {
          list: "allusers",
          auprefix: consulta.charAt(0).toLocaleUpperCase() + consulta.slice(1),
          aulimit: "10",
        }
      : {
          list: "prefixsearch",
          pssearch: consulta.replace(/^File:/i, ""),
          psnamespace: "6",
          pslimit: "10",
        };
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    ...parametros,
  });
  const data = await consultar(params, signal, () => {});
  return tipo === "usuario"
    ? (data.query?.allusers || [])
        .map((usuario) => usuario.name)
        .filter(Boolean)
    : (data.query?.prefixsearch || [])
        .map((archivo) => archivo.title?.replace(/^File:/i, ""))
        .filter(Boolean);
}
