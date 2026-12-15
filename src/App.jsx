import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import { createLayerComponent, createElementObject, extendContext, useLeafletContext } from "@react-leaflet/core";
import { divIcon } from "leaflet";
import { MarkerClusterGroup } from "leaflet.markercluster";
import {
  cargarPagina,
  cargarDetalle,
  cargarFuentesMedio,
  cargarSubcategorias,
  cargarCategoriasSuperiores,
  sugerirBusqueda,
  cargarCreditos,
  cargarImagenDelDia,
} from "./commons.js";
import { imagenesCercanas } from "./geo.js";
import {
  siFacebook,
  siWhatsapp,
  siX,
  siTelegram,
  siReddit,
  siPinterest,
} from "simple-icons";

const tieneCoordenadas = (foto) =>
  Number.isFinite(foto.lat) && Number.isFinite(foto.lon);
const nombreFoto = (titulo) =>
  titulo.replace(/\.[^.]+$/, "").replace(/_/g, " ");
const CATEGORIA_INICIAL = "Featured pictures on Wikimedia Commons";
function posicionAleatoria(id, semilla) {
  let valor = (id ^ semilla) >>> 0;
  valor = Math.imul(valor ^ (valor >>> 16), 0x45d9f3b);
  valor = Math.imul(valor ^ (valor >>> 16), 0x45d9f3b);
  return (valor ^ (valor >>> 16)) >>> 0;
}
const TEMAS = [
  {
    nombre: "Naturaleza",
    categoria: "Nature",
    descripcion: "Vida silvestre, paisajes y el mundo natural",
  },
  {
    nombre: "Patrimonio",
    categoria: "Cultural heritage",
    descripcion: "Lugares, objetos y memoria cultural",
  },
  {
    nombre: "Ciudades",
    categoria: "Cities",
    descripcion: "Calles, edificios y vida urbana",
  },
];

function PortadaFotografica({ fotos, onDetalle }) {
  const [creditos, setCreditos] = useState({});
  const ids = fotos.map((foto) => foto.id).join("|");
  useEffect(() => {
    if (!ids) return;
    const actual = new AbortController();
    setCreditos({});
    cargarCreditos(ids.split("|"), actual.signal)
      .then((datos) => {
        if (!actual.signal.aborted) setCreditos(datos);
      })
      .catch(() => {});
    return () => actual.abort();
  }, [ids]);
  if (!fotos.length) return null;
  return (
    <div className="editorial-grid">
      {fotos.map((foto, indice) => (
        <article
          className={`editorial-item editorial-item-${indice + 1}`}
          key={`${foto.id}-${indice}`}
        >
          <button
            type="button"
            className="editorial-image"
            onClick={() => onDetalle(foto)}
            aria-label={`Ver detalles de ${nombreFoto(foto.titulo)}`}
          >
            <img src={foto.miniatura} alt={nombreFoto(foto.titulo)} />
          </button>
          <div className="editorial-caption">
            {foto.etiquetaDia && (
              <span className="potd-label">{foto.etiquetaDia}</span>
            )}
            <button type="button" onClick={() => onDetalle(foto)}>
              {nombreFoto(foto.titulo)}
            </button>
            <span>
              {textoMetadato(creditos[foto.id]) || "Autoría en Commons"} ·{" "}
              <a href={foto.url} target="_blank" rel="noreferrer">
                Ver archivo
              </a>
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

function TarjetaFoto({ foto, guardada, onDetalle, onGuardar }) {
  const [fallo, setFallo] = useState(false);
  useEffect(() => setFallo(false), [foto.miniatura]);
  const proporcion =
    Number.isFinite(foto.ancho) &&
    foto.ancho > 0 &&
    Number.isFinite(foto.alto) &&
    foto.alto > 0
      ? `${foto.ancho} / ${foto.alto}`
      : "4 / 3";
  return (
    <article className="photo-card">
      <div className="photo-frame">
        <button
          type="button"
          className="photo-button"
          data-foto-id={foto.id}
          style={{ aspectRatio: proporcion }}
          onClick={() => onDetalle(foto)}
          aria-label={`Ver detalles de ${nombreFoto(foto.titulo)}${tieneCoordenadas(foto) ? ", tiene ubicación" : ""}${fallo ? ", vista previa no disponible" : ""}`}
        >
          {!fallo && foto.miniatura ? (
            <img
              src={foto.miniatura}
              alt=""
              loading="lazy"
              onError={() => setFallo(true)}
            />
          ) : (
            <span className="photo-unavailable">
              {({ video: "Video", audio: "Audio", documento: "PDF", otro: "Archivo" })[foto.tipoMedio] || "Vista previa no disponible"}<span>{nombreFoto(foto.titulo)}</span>
            </span>
          )}
          {foto.tipoMedio && foto.tipoMedio !== "imagen" && <span className="media-badge">{({ video: "▶ Video", audio: "♫ Audio", documento: "PDF", otro: "Archivo" })[foto.tipoMedio]}</span>}
          {!fallo && foto.miniatura && (
            <span className="photo-overlay">
              <span className="photo-overlay-title">
                {nombreFoto(foto.titulo)}
              </span>
              <span className="photo-overlay-action">
                Ver archivo
                {tieneCoordenadas(foto) && <Icon name="pin" size={15} />}
              </span>
            </span>
          )}
        </button>
        <button
          type="button"
          className="save-photo"
          title={guardada ? "Quitar de guardados" : "Guardar imagen"}
          aria-pressed={guardada}
          aria-label={`${guardada ? "Quitar de guardados" : "Guardar"}: ${nombreFoto(foto.titulo)}`}
          onClick={() => onGuardar(foto)}
        >
          <Icon name="bookmark" size={16} />
        </button>
      </div>
    </article>
  );
}
const CLAVE_GUARDADOS = "commons-visual-guardados-v1";
const CLAVE_TEMA = "commons-visual-tema";
const CLAVE_USUARIO = "commons-visual-ultimo-usuario";

function leerUltimoUsuario() {
  try {
    return localStorage.getItem(CLAVE_USUARIO) || "";
  } catch {
    return "";
  }
}

function leerTema() {
  try {
    const tema = localStorage.getItem(CLAVE_TEMA);
    return ["claro", "oscuro", "automatico"].includes(tema)
      ? tema
      : "automatico";
  } catch {
    return "automatico";
  }
}

function leerGuardados() {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE_GUARDADOS) || "{}");
    return {
      fotos: Array.isArray(datos.fotos)
        ? datos.fotos.filter(
            (f) =>
              f &&
              Number.isFinite(f.id) &&
              typeof f.titulo === "string" &&
              typeof f.url === "string" &&
              (f.miniatura == null || typeof f.miniatura === "string"),
          )
        : [],
      categorias: Array.isArray(datos.categorias)
        ? datos.categorias.filter((c) => typeof c === "string")
        : [],
    };
  } catch {
    return { fotos: [], categorias: [] };
  }
}

function textoMetadato(valor) {
  if (typeof valor !== "string") return "";
  const doc = new DOMParser().parseFromString(valor, "text/html");
  doc.querySelectorAll("script, style").forEach((nodo) => nodo.remove());
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
}

function enlaceSeguro(valor) {
  try {
    const url = new URL(valor);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

const MarcadoresAgrupados = createLayerComponent((props, context) => {
  const grupo = new MarkerClusterGroup({
    maxClusterRadius: 55,
    showCoverageOnHover: false,
    iconCreateFunction: (cluster) => {
      const cantidad = cluster.getChildCount();
      return divIcon({ className: "map-cluster", html: `<span aria-label="${cantidad} imágenes">${cantidad}</span>`, iconSize: [44, 44] });
    },
  });
  return createElementObject(grupo, extendContext(context, { layerContainer: grupo }));
});

function AjustarVista({ fotos, punto, reencuadre }) {
  const map = useMap();
  const ajustado = useRef(false);
  const ultimoComando = useRef(reencuadre);
  const ultimoPunto = useRef(null);
  useEffect(() => {
    const registrarInteraccion = () => { ajustado.current = true; };
    map.on("dragstart zoomstart", registrarInteraccion);
    return () => map.off("dragstart zoomstart", registrarInteraccion);
  }, [map]);
  useEffect(() => {
    if (punto && ultimoPunto.current !== punto.id) {
      ultimoPunto.current = punto.id;
      ajustado.current = true;
      map.setView([punto.lat, punto.lon], 11);
      return;
    }
    if (punto || !fotos.length) return;
    ultimoPunto.current = null;
    if (ajustado.current && ultimoComando.current === reencuadre) return;
    ultimoComando.current = reencuadre;
    ajustado.current = true;
    if (fotos.length === 1) map.setView([fotos[0].lat, fotos[0].lon], 11);
    else
      map.fitBounds(
        fotos.map((f) => [f.lat, f.lon]),
        { padding: [35, 35], maxZoom: 12 },
      );
  }, [map, fotos, punto, reencuadre]);
  return null;
}

function PuntoFoto({ foto, destacado, cercanas, onActivar, onDetalle }) {
  const marcador = useRef(null);
  const popup = useRef(null);
  const contexto = useLeafletContext();
  useEffect(() => {
    if (!destacado || !marcador.current) return;
    const grupo = contexto.layerContainer;
    if (grupo?.zoomToShowLayer) grupo.zoomToShowLayer(marcador.current, () => marcador.current?.openPopup());
    else marcador.current.openPopup();
  }, [destacado, contexto]);
  useEffect(() => {
    if (destacado) popup.current?.update();
  }, [destacado, cercanas]);
  return (
    <CircleMarker
      ref={marcador}
      center={[foto.lat, foto.lon]}
      radius={destacado ? 10 : 7}
      pathOptions={{
        color: "#fff",
        weight: destacado ? 3 : 2,
        fillColor: destacado ? "#b32424" : "#006699",
        fillOpacity: 1,
      }}
      eventHandlers={{ click: () => onActivar(foto) }}
    >
      <Popup
        ref={popup}
        className="photo-popup"
        minWidth={240}
        maxWidth={260}
        autoPanPadding={[18, 18]}
      >
        <button
          className="popup-button"
          type="button"
          onClick={() => onDetalle(foto)}
        >
          {foto.miniatura && <img src={foto.miniatura} alt="" />}
          <span>{nombreFoto(foto.titulo)}</span>
          <small>Ver detalles</small>
        </button>
        {destacado && (
          <div className="nearby">
            <div className="nearby-heading">
              <strong>Cerca de aquí</strong>
              <span>Hasta 5 km</span>
            </div>
            {cercanas.length ? (
              <ul>
                {cercanas.slice(0, 3).map(({ foto: cercana, distancia }) => (
                  <li key={cercana.id}>
                    <button
                      type="button"
                      onClick={() => onDetalle(cercana)}
                      aria-label={`Ver ${nombreFoto(cercana.titulo)}, ${distancia < 0.1 ? "a menos de 100 metros" : `a ${distancia.toFixed(1)} kilómetros`}`}
                      title={nombreFoto(cercana.titulo)}
                    >
                      <img src={cercana.miniatura} alt="" loading="lazy" />
                      <small>
                        {distancia < 0.1
                          ? "< 100 m"
                          : `${distancia.toFixed(1)} km`}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                No hay otras imágenes cercanas entre los resultados cargados.
              </p>
            )}
            {cercanas.length > 3 && (
              <span className="nearby-more">
                Las 3 más cercanas de {cercanas.length} cargadas
              </span>
            )}
          </div>
        )}
      </Popup>
    </CircleMarker>
  );
}

function CargaAutomatica({ habilitada, onCargar }) {
  const centinela = useRef(null);
  const estado = useRef({ habilitada, onCargar });
  estado.current = { habilitada, onCargar };
  useEffect(() => {
    const medio = window.matchMedia(
      "(min-width: 900px) and (hover: hover) and (pointer: fine)",
    );
    if (!("IntersectionObserver" in window))
      return;
    const observador = new IntersectionObserver(
      (entradas) => {
        if (
          medio.matches &&
          !conexionReducida() &&
          entradas.some((entrada) => entrada.isIntersecting) &&
          estado.current.habilitada
        )
          estado.current.onCargar();
      },
      { rootMargin: "300px 0px" },
    );
    if (centinela.current) observador.observe(centinela.current);
    return () => observador.disconnect();
  }, []);
  return <div ref={centinela} aria-hidden="true" style={{ height: 1 }} />;
}

function conexionReducida() {
  const conexion = navigator.connection;
  return Boolean(conexion?.saveData || conexion?.type === "cellular" || ["slow-2g", "2g", "3g"].includes(conexion?.effectiveType));
}

function Icon({ name, size = 20 }) {
  const paths = {
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m16 16 4 4" />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    map: (
      <>
        <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
        <path d="M9 3v15m6-12v15" />
      </>
    ),
    pin: (
      <>
        <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
        <circle cx="12" cy="10" r="2" />
      </>
    ),
    close: <path d="m5 5 14 14M19 5 5 19" />,
    external: (
      <>
        <path d="M13 4h7v7m0-7-9 9" />
        <path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5" />
      </>
    ),
    bookmark: <path d="M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18l-6-4-6 4z" />,
    share: (
      <>
        <path d="M12 16V3m-4 4 4-4 4 4" />
        <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
      </>
    ),
    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
      </>
    ),
    moon: (
      <path d="M20.5 14.3A8.5 8.5 0 0 1 9.7 3.5a8.5 8.5 0 1 0 10.8 10.8Z" />
    ),
    system: (
      <>
        <rect x="3" y="4" width="18" height="13" rx="2" />
        <path d="M8 21h8m-4-4v4" />
      </>
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m4 7 8 6 8-6" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function IconoMarca({ marca }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={marca.path} />
    </svg>
  );
}

function CampoBusqueda({
  tipo,
  entrada,
  onEntrada,
  sugerencias,
  onElegir,
  inputRef,
}) {
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);
  const visible = abierto && sugerencias.length > 0;
  useEffect(() => {
    setActivo(-1);
  }, [sugerencias]);
  useEffect(() => {
    if (visible && activo >= 0)
      document
        .getElementById(`sugerencia-${activo}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [activo, visible]);
  function elegir(nombre) {
    const valor =
      tipo === "categoria" && /^Category:/i.test(entrada)
        ? `Category:${nombre}`
        : tipo === "imagenes" && /^File:/i.test(entrada)
          ? `File:${nombre}`
          : nombre;
    onElegir(valor);
    setAbierto(false);
    setActivo(-1);
    inputRef.current?.focus();
  }
  function manejarTecla(evento) {
    if (evento.nativeEvent.isComposing) return;
    if (evento.key === "Escape" && visible) {
      evento.preventDefault();
      setAbierto(false);
      setActivo(-1);
    } else if (evento.key === "ArrowDown" && sugerencias.length) {
      evento.preventDefault();
      setAbierto(true);
      setActivo((i) => Math.min(i + 1, sugerencias.length - 1));
    } else if (evento.key === "ArrowUp" && visible) {
      evento.preventDefault();
      setActivo((i) => Math.max(i - 1, 0));
    } else if (evento.key === "Enter" && visible && activo >= 0) {
      evento.preventDefault();
      elegir(sugerencias[activo]);
    }
  }
  const etiqueta =
    tipo === "imagenes"
      ? "Palabras para buscar archivos"
      : tipo === "categoria"
        ? "Nombre de categoría"
        : "Nombre de usuario";
  return (
    <div className="search-field">
      <label className="sr-only" htmlFor="busqueda">
        {etiqueta}
      </label>
      <input
        ref={inputRef}
        id="busqueda"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls="busqueda-sugerencias"
        aria-activedescendant={
          visible && activo >= 0 ? `sugerencia-${activo}` : undefined
        }
        autoComplete="off"
        value={entrada}
        onChange={(e) => {
          onEntrada(e.target.value);
          setAbierto(true);
          setActivo(-1);
        }}
        onFocus={() => setAbierto(true)}
        onBlur={() => {
          setAbierto(false);
          setActivo(-1);
        }}
        onKeyDown={manejarTecla}
        placeholder={
          tipo === "usuario"
            ? "Usuario de Commons"
            : tipo === "categoria"
              ? "Categoría de Commons"
              : "Busca imágenes por palabras"
        }
        required
      />
      {visible && (
        <ul
          id="busqueda-sugerencias"
          className="search-suggestions"
          role="listbox"
          aria-label="Sugerencias de búsqueda"
        >
          {sugerencias.map((nombre, indice) => (
            <li
              id={`sugerencia-${indice}`}
              key={nombre}
              role="option"
              aria-selected={activo === indice}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => elegir(nombre)}
              onMouseMove={() => setActivo(indice)}
            >
              {nombre}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Detalle({
  foto,
  onClose,
  onMap,
  onCategoria,
  guardada,
  onGuardar,
  errorGuardado,
  anterior,
  siguiente,
  posicion,
  total,
}) {
  const dialog = useRef(null);
  const compartirRef = useRef(null);
  const botonCompartir = useRef(null);
  const toque = useRef(null);
  const medioController = useRef(null);
  const imagenRef = useRef(null);
  const pellizco = useRef(null);
  const arrastre = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [desplazamiento, setDesplazamiento] = useState({ x: 0, y: 0 });
  const [arrastrando, setArrastrando] = useState(false);
  const [detalle, setDetalle] = useState(null);
  const [errorDetalle, setErrorDetalle] = useState(false);
  const [compartirAbierto, setCompartirAbierto] = useState(false);
  const [estadoCompartir, setEstadoCompartir] = useState("");
  const [categoriasExpandidas, setCategoriasExpandidas] = useState(false);
  const [detallesAbiertos, setDetallesAbiertos] = useState(false);
  const [fuentesMedio, setFuentesMedio] = useState(null);
  const [errorMedio, setErrorMedio] = useState(false);
  useEffect(() => {
    if (!compartirAbierto) return;
    function cerrarFuera(evento) {
      if (!compartirRef.current?.contains(evento.target))
        setCompartirAbierto(false);
    }
    function cerrarEscape(evento) {
      if (evento.key === "Escape") {
        evento.preventDefault();
        evento.stopPropagation();
        setCompartirAbierto(false);
        botonCompartir.current?.focus();
      }
    }
    document.addEventListener("pointerdown", cerrarFuera);
    document.addEventListener("keydown", cerrarEscape, true);
    return () => {
      document.removeEventListener("pointerdown", cerrarFuera);
      document.removeEventListener("keydown", cerrarEscape, true);
    };
  }, [compartirAbierto]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const imagen = imagenRef.current;
    if (!imagen) return;
    function rueda(evento) {
      if (evento.ctrlKey || evento.metaKey) return;
      evento.preventDefault();
      setZoom((actual) => {
        const siguiente = Math.max(1, Math.min(3, actual * Math.exp(-evento.deltaY * 0.002)));
        if (siguiente === 1) setDesplazamiento({ x: 0, y: 0 });
        return siguiente;
      });
    }
    imagen.addEventListener("wheel", rueda, { passive: false });
    return () => imagen.removeEventListener("wheel", rueda);
  }, [foto.id]);
  useEffect(() => {
    const raiz = document.documentElement;
    const cuerpo = document.body;
    const overflowRaiz = raiz.style.overflow;
    const overflowCuerpo = cuerpo.style.overflow;
    raiz.style.overflow = "hidden";
    cuerpo.style.overflow = "hidden";
    return () => {
      raiz.style.overflow = overflowRaiz;
      cuerpo.style.overflow = overflowCuerpo;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    medioController.current?.abort();
    setDetalle(null);
    setErrorDetalle(false);
    setCompartirAbierto(false);
    setEstadoCompartir("");
    setCategoriasExpandidas(false);
    setFuentesMedio(null);
    setErrorMedio(false);
    setZoom(1);
    setDesplazamiento({ x: 0, y: 0 });
    arrastre.current = null;
    setArrastrando(false);
    cargarDetalle(foto.id, controller.signal)
      .then((datos) => {
        if (!controller.signal.aborted) setDetalle(datos);
      })
      .catch(() => {
        if (!controller.signal.aborted) setErrorDetalle(true);
      });
    return () => { controller.abort(); medioController.current?.abort(); };
  }, [foto.id]);
  function navegarTeclado(evento) {
    if (
      compartirAbierto ||
      evento.altKey ||
      evento.ctrlKey ||
      evento.metaKey ||
      evento.shiftKey ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(evento.target.tagName)
    )
      return;
    if (["+", "=", "-", "0"].includes(evento.key)) {
      evento.preventDefault();
      cambiarZoom(evento.key === "0" ? 1 : zoom + (evento.key === "-" ? -0.5 : 0.5));
      return;
    }
    if (evento.key === "ArrowLeft" && anterior) {
      evento.preventDefault();
      anterior();
    }
    if (evento.key === "ArrowRight" && siguiente) {
      evento.preventDefault();
      siguiente();
    }
  }
  function iniciarDeslizamiento(evento) {
    if (evento.touches.length === 2) {
      const [a, b] = evento.touches;
      pellizco.current = { distancia: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom };
      toque.current = null;
      return;
    }
    if (zoom > 1 && evento.touches.length === 1) {
      toque.current = { x: evento.touches[0].clientX, y: evento.touches[0].clientY, origen: desplazamiento, mover: true };
      return;
    }
    if (evento.touches.length === 1)
      toque.current = {
        x: evento.touches[0].clientX,
        y: evento.touches[0].clientY,
      };
  }
  function terminarDeslizamiento(evento) {
    if (pellizco.current) { if (evento.touches.length < 2) pellizco.current = null; toque.current = null; return; }
    if (zoom > 1) { toque.current = null; return; }
    if (!toque.current || !evento.changedTouches.length) return;
    const dx = evento.changedTouches[0].clientX - toque.current.x;
    const dy = evento.changedTouches[0].clientY - toque.current.y;
    toque.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0) siguiente?.();
    else anterior?.();
  }
  const meta = detalle?.metadatos || {};
  const descripcion = textoMetadato(meta.ImageDescription?.value);
  const autor = textoMetadato(meta.Artist?.value);
  const fecha = textoMetadato(
    meta.DateTimeOriginal?.value || meta.DateTime?.value,
  );
  const licencia = textoMetadato(
    meta.LicenseShortName?.value || meta.UsageTerms?.value,
  );
  const enlaceLicencia = enlaceSeguro(meta.LicenseUrl?.value);
  const urlCompartir = enlaceSeguro(foto.url);
  const tituloCompartir = nombreFoto(foto.titulo);
  const tipoArchivo = foto.tipoMedio || "imagen";
  async function prepararReproduccion() {
    const controller = new AbortController();
    medioController.current?.abort();
    medioController.current = controller;
    setFuentesMedio([]);
    setErrorMedio(false);
    try {
      const fuentes = await cargarFuentesMedio(foto.id, controller.signal);
      const compatibles = fuentes.filter((f) => document.createElement(tipoArchivo === "audio" ? "audio" : "video").canPlayType(f.type));
      if (tipoArchivo === "video") {
        const alturaDeseada = conexionReducida() ? 360 : 720;
        compatibles.sort((a, b) => {
          const distancia = (fuente) => {
            const altura = Number(fuente.height);
            return altura > 0 ? Math.abs(alturaDeseada - altura) : Infinity;
          };
          return distancia(a) - distancia(b);
        });
      }
      if (!compatibles.length) throw new Error("Sin versión compatible");
      setFuentesMedio(compatibles);
    } catch {
      if (controller.signal.aborted) return;
      setErrorMedio(true);
      setFuentesMedio(null);
    }
  }
  function cambiarZoom(valor) {
    const siguienteZoom = Math.max(1, Math.min(3, valor));
    setZoom(siguienteZoom);
    if (siguienteZoom === 1) setDesplazamiento({ x: 0, y: 0 });
  }
  function iniciarArrastre(evento) {
    if (zoom <= 1 || evento.pointerType !== "mouse" || evento.button !== 0) return;
    evento.preventDefault();
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrastre.current = { x: evento.clientX, y: evento.clientY, origen: desplazamiento };
    setArrastrando(true);
  }
  function moverImagen(evento) {
    if (!arrastre.current) return;
    const limiteX = evento.currentTarget.clientWidth * (zoom - 1) / 2;
    const limiteY = evento.currentTarget.clientHeight * (zoom - 1) / 2;
    const limitar = (valor, limite) => Math.max(-limite, Math.min(limite, valor));
    setDesplazamiento({
      x: limitar(arrastre.current.origen.x + evento.clientX - arrastre.current.x, limiteX),
      y: limitar(arrastre.current.origen.y + evento.clientY - arrastre.current.y, limiteY),
    });
  }
  function terminarArrastre() {
    arrastre.current = null;
    setArrastrando(false);
  }
  async function copiarEnlace() {
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Portapapeles no disponible");
      await navigator.clipboard.writeText(urlCompartir);
      setEstadoCompartir("Enlace copiado.");
    } catch {
      setEstadoCompartir(
        "No se pudo copiar. Selecciona el enlace y cópialo manualmente.",
      );
    }
  }
  async function compartirSistema() {
    try {
      await navigator.share({ title: tituloCompartir, url: urlCompartir });
      setEstadoCompartir("");
    } catch (error) {
      if (error.name !== "AbortError")
        setEstadoCompartir(
          "No se pudo abrir el menú de compartir. Usa otra opción.",
        );
    }
  }
  return (
    <dialog
      ref={dialog}
      className="detail"
      aria-labelledby="detalle-titulo"
      aria-describedby={tipoArchivo === "imagen" ? "ayuda-zoom" : undefined}
      onKeyDown={navegarTeclado}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <p id="ayuda-zoom" className="sr-only">Usa la rueda sobre la imagen o las teclas más y menos para cambiar el zoom; pulsa cero para restablecerlo. En pantallas táctiles, pellizca la imagen.</p>
      <button
        className="close-detail"
        type="button"
        aria-label="Cerrar detalle"
        onClick={() => dialog.current.close()}
      >
        <Icon name="close" />
      </button>
      <div className="detail-layout">
        <div
          className="detail-image"
          onTouchStart={iniciarDeslizamiento}
          onTouchMove={(evento) => {
            if (pellizco.current && evento.touches.length === 2) {
              const [a, b] = evento.touches;
              const distancia = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
              cambiarZoom(pellizco.current.zoom * distancia / pellizco.current.distancia);
            } else if (toque.current?.mover && evento.touches.length === 1) {
              const imagen = imagenRef.current;
              if (!imagen) return;
              const limitar = (valor, limite) => Math.max(-limite, Math.min(limite, valor));
              setDesplazamiento({
                x: limitar(toque.current.origen.x + evento.touches[0].clientX - toque.current.x, imagen.clientWidth * (zoom - 1) / 2),
                y: limitar(toque.current.origen.y + evento.touches[0].clientY - toque.current.y, imagen.clientHeight * (zoom - 1) / 2),
              });
            }
          }}
          onTouchEnd={terminarDeslizamiento}
          onTouchCancel={() => {
            toque.current = null;
            pellizco.current = null;
          }}
        >
          {tipoArchivo === "imagen" ? <img
            ref={imagenRef}
            key={foto.id}
            src={detalle?.miniatura || foto.miniatura}
            alt={nombreFoto(foto.titulo)}
            draggable="false"
            className={zoom > 1 ? (arrastrando ? "is-dragging" : "is-zoomed") : ""}
            style={{ transform: `translate(${desplazamiento.x}px, ${desplazamiento.y}px) scale(${zoom})` }}
            onPointerDown={iniciarArrastre}
            onPointerMove={moverImagen}
            onPointerUp={terminarArrastre}
            onPointerCancel={terminarArrastre}
          /> : <div className="media-viewer" key={foto.id}>
            {foto.miniatura && tipoArchivo !== "audio" && !(tipoArchivo === "video" && fuentesMedio?.length > 0) && <img className="media-cover" src={foto.miniatura} alt="" />}
            {(tipoArchivo === "video" || tipoArchivo === "audio") && (fuentesMedio?.length ? (
              tipoArchivo === "video" ? <video controls preload="none" playsInline poster={foto.miniatura || undefined}>{fuentesMedio.map((f) => <source key={f.src} src={f.src} type={f.type} />)}</video> : <audio controls preload="none">{fuentesMedio.map((f) => <source key={f.src} src={f.src} type={f.type} />)}</audio>
            ) : <button className="primary-action" type="button" disabled={Array.isArray(fuentesMedio)} onClick={prepararReproduccion}>{Array.isArray(fuentesMedio) ? "Preparando…" : tipoArchivo === "video" ? "Abrir video" : "Abrir audio"}</button>)}
            {tipoArchivo === "documento" && detalle?.archivoUrl && <a className="primary-action" href={detalle.archivoUrl} target="_blank" rel="noreferrer">Abrir PDF</a>}
            {(errorMedio || tipoArchivo === "otro") && <p>No hay vista previa disponible. Consulta el archivo en Commons.</p>}
            <a href={foto.url} target="_blank" rel="noreferrer">Ver en Commons</a>
          </div>}
          {total > 1 && (
            <nav
              className="detail-navigation"
              aria-label="Navegar entre imágenes"
            >
              <button
                type="button"
                onClick={anterior}
                disabled={!anterior}
                aria-label="Imagen anterior"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m15 5-7 7 7 7" />
                </svg>
              </button>
              <span aria-live="polite">
                {posicion} / {total}
              </span>
              <button
                type="button"
                onClick={siguiente}
                disabled={!siguiente}
                aria-label="Imagen siguiente"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m9 5 7 7-7 7" />
                </svg>
              </button>
            </nav>
          )}
        </div>
        <div className="detail-summary">
          <div className="detail-summary-text">
            <h2 id="detalle-titulo">{nombreFoto(foto.titulo)}</h2>
            <p>{autor || (detalle ? "Autoría no disponible" : "Cargando información…")}{licencia && <> · {enlaceLicencia ? <a href={enlaceLicencia} target="_blank" rel="noreferrer">{licencia}</a> : licencia}</>}</p>
          </div>
          <button type="button" className="detail-more" aria-expanded={detallesAbiertos} aria-controls="informacion-imagen" onClick={() => setDetallesAbiertos(!detallesAbiertos)}>
            {detallesAbiertos ? "Ocultar detalles" : "Más detalles"}
          </button>
        </div>
          <div className="detail-toolbar">
            <button
              className="detail-save"
              type="button"
              aria-pressed={guardada}
              aria-label={guardada ? "Quitar de guardados" : "Guardar imagen"}
              title={guardada ? "Quitar de guardados" : "Guardar imagen"}
              onClick={() => onGuardar(foto)}
            >
              <Icon name="bookmark" size={17} />
            </button>
            {urlCompartir && (
              <div className="share-anchor" ref={compartirRef}>
                <button
                  ref={botonCompartir}
                  className="detail-share"
                  type="button"
                  aria-label="Compartir imagen"
                  title="Compartir imagen"
                  aria-expanded={compartirAbierto}
                  aria-controls="opciones-compartir"
                  onClick={() => {
                    setCompartirAbierto(!compartirAbierto);
                    setEstadoCompartir("");
                  }}
                >
                  <Icon name="share" size={17} />
                </button>
                {compartirAbierto && (
                  <section
                    id="opciones-compartir"
                    className="share-panel"
                    aria-label="Compartir imagen"
                  >
                    <h3>Compartir imagen</h3>
                    <p>Comparte el enlace al archivo original de Commons.</p>
                    <label htmlFor="enlace-compartir">
                      Enlace de la imagen
                    </label>
                    <div className="share-copy">
                      <input
                        id="enlace-compartir"
                        readOnly
                        value={urlCompartir}
                        onFocus={(e) => e.target.select()}
                      />
                      <button type="button" onClick={copiarEnlace}>
                        Copiar
                      </button>
                    </div>
                    <div
                      className="share-options"
                      aria-label="Destinos para compartir"
                    >
                      {typeof navigator.share === "function" && (
                        <button
                          type="button"
                          aria-label="Más opciones para compartir"
                          title="Más opciones"
                          onClick={compartirSistema}
                        >
                          <Icon name="share" size={19} />
                        </button>
                      )}
                      <a
                        aria-label="Compartir en WhatsApp"
                        title="WhatsApp"
                        href={`https://wa.me/?text=${encodeURIComponent(`${tituloCompartir} ${urlCompartir}`)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <IconoMarca marca={siWhatsapp} />
                      </a>
                      <a
                        aria-label="Compartir en Telegram"
                        title="Telegram"
                        href={`https://t.me/share/url?${new URLSearchParams({ url: urlCompartir, text: tituloCompartir })}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <IconoMarca marca={siTelegram} />
                      </a>
                      <a
                        aria-label="Compartir en Facebook"
                        title="Facebook"
                        href={`https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: urlCompartir })}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <IconoMarca marca={siFacebook} />
                      </a>
                      <a
                        aria-label="Compartir en X"
                        title="X"
                        href={`https://twitter.com/intent/tweet?${new URLSearchParams({ text: tituloCompartir, url: urlCompartir })}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <IconoMarca marca={siX} />
                      </a>
                      <a
                        aria-label="Compartir en Reddit"
                        title="Reddit"
                        href={`https://www.reddit.com/submit?${new URLSearchParams({ url: urlCompartir, title: tituloCompartir })}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <IconoMarca marca={siReddit} />
                      </a>
                      <a
                        aria-label="Compartir en Pinterest"
                        title="Pinterest"
                        href={`https://pinterest.com/pin/create/button/?${new URLSearchParams({ url: urlCompartir, media: foto.miniatura, description: tituloCompartir })}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <IconoMarca marca={siPinterest} />
                      </a>
                      <a
                        aria-label="Compartir por correo"
                        title="Correo"
                        href={`mailto:?subject=${encodeURIComponent(tituloCompartir)}&body=${encodeURIComponent(urlCompartir)}`}
                      >
                        <Icon name="mail" size={19} />
                      </a>
                    </div>
                    <p className="share-status" role="status">
                      {estadoCompartir}
                    </p>
                  </section>
                )}
              </div>
            )}
          </div>
        <div id="informacion-imagen" className="detail-info" hidden={!detallesAbiertos}>
          <h2>Información de la imagen</h2>
          {!detalle && !errorDetalle && (
            <p role="status">Cargando información de la imagen…</p>
          )}
          {errorDetalle && (
            <p role="status">
              No se pudieron cargar los datos. Puedes consultarlos en Commons.
            </p>
          )}
          {detalle && (
            <>
              <p className="detail-description">
                {descripcion || "Descripción no disponible."}
              </p>
              <dl className="detail-metadata">
                <div>
                  <dt>Autoría</dt>
                  <dd>{autor || "No disponible"}</dd>
                </div>
                <div>
                  <dt>Fecha</dt>
                  <dd>{fecha || "No disponible"}</dd>
                </div>
                <div>
                  <dt>Licencia</dt>
                  <dd>
                    {licencia ? (
                      enlaceLicencia ? (
                        <a
                          href={enlaceLicencia}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {licencia}
                        </a>
                      ) : (
                        licencia
                      )
                    ) : (
                      "Consulta el archivo en Commons"
                    )}
                  </dd>
                </div>
              </dl>
            </>
          )}
          {tieneCoordenadas(foto) && (
            <p className="coordinates">
              <Icon name="pin" size={17} /> {foto.lat.toFixed(5)},{" "}
              {foto.lon.toFixed(5)}
            </p>
          )}
          <div className="detail-actions">
            <a
              className="primary-action"
              href={foto.url}
              target="_blank"
              rel="noreferrer"
            >
              Ver en Commons <Icon name="external" size={16} />
            </a>
            {tieneCoordenadas(foto) && (
              <button
                className="secondary-action"
                type="button"
                onClick={() => {
                  onMap(foto);
                  dialog.current.close();
                }}
              >
                Ver en el mapa
              </button>
            )}
          </div>
          {detalle?.categorias?.length > 0 && (
            <section
              className="detail-categories"
              aria-label="Categorías de la imagen"
            >
              <h3>Explorar categorías</h3>
              <div className="detail-category-list">
                {detalle.categorias
                  .slice(0, categoriasExpandidas ? undefined : 6)
                  .map((categoria) => (
                    <button
                      type="button"
                      key={categoria.title}
                      onClick={() => {
                        dialog.current.close();
                        onCategoria(categoria.title);
                      }}
                    >
                      {categoria.title
                        .replace(/^Category:/i, "")
                        .replace(/_/g, " ")}
                    </button>
                  ))}
              </div>
              {detalle.categorias.length > 6 && (
                <button
                  type="button"
                  className="detail-category-more"
                  onClick={() => setCategoriasExpandidas(!categoriasExpandidas)}
                >
                  {categoriasExpandidas
                    ? "Mostrar menos"
                    : `Ver ${detalle.categorias.length - 6} categorías más`}
                </button>
              )}
              {categoriasExpandidas && detalle.masCategorias && (
                <p>
                  Hay más categorías en{" "}
                  <a href={foto.url} target="_blank" rel="noreferrer">
                    la ficha de Commons
                  </a>
                  .
                </p>
              )}
            </section>
          )}
          {errorGuardado && (
            <p className="storage-error" role="alert">
              No se pudo guardar en este navegador. Revisa el almacenamiento
              local.
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}

export default function App() {
  const [tipo, setTipo] = useState("imagenes");
  const [entrada, setEntrada] = useState("");
  const [ultimoUsuario, setUltimoUsuario] = useState(leerUltimoUsuario);
  const [fuente, setFuente] = useState(null);
  const [archivos, setArchivos] = useState([]);
  const [imagenesDelDia, setImagenesDelDia] = useState([null, null, null]);
  const [fechaDia, setFechaDia] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [tema, setTema] = useState(leerTema);
  const [sistemaOscuro, setSistemaOscuro] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const [estado, setEstado] = useState("inicial");
  const [error, setError] = useState("");
  const [espera, setEspera] = useState(null);
  const [continuacion, setContinuacion] = useState(null);
  const [vista, setVista] = useState("galeria");
  const [portada, setPortada] = useState(true);
  const [verGuardados, setVerGuardados] = useState(false);
  const [guardados, setGuardados] = useState(leerGuardados);
  const [errorGuardado, setErrorGuardado] = useState(false);
  const [seleccion, setSeleccion] = useState(null);
  const [secuencia, setSecuencia] = useState([]);
  const [punto, setPunto] = useState(null);
  const [reencuadreMapa, setReencuadreMapa] = useState(0);
  const [puntoActivo, setPuntoActivo] = useState(null);
  const [formato, setFormato] = useState("todos");
  const [tipoMedio, setTipoMedio] = useState("imagen");
  const [orden, setOrden] = useState("aleatorio");
  const [semilla, setSemilla] = useState(() =>
    Math.floor(Math.random() * 0x100000000),
  );
  const [tamano, setTamano] = useState("medio");
  const [soloUbicacion, setSoloUbicacion] = useState(false);
  const [subcategorias, setSubcategorias] = useState([]);
  const [subCursor, setSubCursor] = useState(null);
  const [estadoSub, setEstadoSub] = useState("inicial");
  const [ruta, setRuta] = useState([]);
  const [superiores, setSuperiores] = useState([]);
  const [superiorCursor, setSuperiorCursor] = useState(null);
  const [estadoSuperior, setEstadoSuperior] = useState("inicial");
  const [sugerencias, setSugerencias] = useState([]);
  const [textoSugerencia, setTextoSugerencia] = useState("");
  const [historial, setHistorial] = useState([]);
  const [versionRestauracion, setVersionRestauracion] = useState(0);
  const controller = useRef(null);
  const cargaEnCurso = useRef(false);
  const subController = useRef(null);
  const superiorController = useRef(null);
  const mapaRef = useRef(null);
  const busquedaRef = useRef(null);
  const encabezadoResultados = useRef(null);
  const origenDetalle = useRef(null);
  const restauracion = useRef(null);
  const posicionPendiente = useRef(null);
  useLayoutEffect(() => {
    const posicion = posicionPendiente.current;
    if (!posicion) return;
    posicionPendiente.current = null;
    requestAnimationFrame(() => {
      window.scrollTo({ top: posicion.scrollY, behavior: "instant" });
      const destino = posicion.fotoId
        ? document.querySelector(`[data-foto-id="${posicion.fotoId}"]`)
        : null;
      (destino || encabezadoResultados.current)?.focus({ preventScroll: true });
    });
  }, [versionRestauracion]);
  useEffect(() => {
    function actualizarFecha() {
      setFechaDia(new Date().toISOString().slice(0, 10));
    }
    const timer = setInterval(actualizarFecha, 60000);
    document.addEventListener("visibilitychange", actualizarFecha);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", actualizarFecha);
    };
  }, []);
  useEffect(() => {
    const actual = new AbortController();
    setImagenesDelDia([null, null, null]);
    const ancho = window.matchMedia("(max-width: 700px)").matches ? 480 : 800;
    const etiquetas = [
      "Imagen del día",
      "Imagen de ayer",
      "Imagen de anteayer",
    ];
    etiquetas.forEach((etiquetaDia, indice) => {
      const fecha = new Date(`${fechaDia}T00:00:00Z`);
      fecha.setUTCDate(fecha.getUTCDate() - indice);
      cargarImagenDelDia(fecha.toISOString().slice(0, 10), ancho, actual.signal)
        .then((foto) => {
          if (!actual.signal.aborted)
            setImagenesDelDia((previas) =>
              previas.map((previa, i) =>
                i === indice ? { ...foto, etiquetaDia } : previa,
              ),
            );
        })
        .catch(() => {});
    });
    return () => actual.abort();
  }, [fechaDia]);
  useEffect(() => {
    const preferencia = window.matchMedia("(prefers-color-scheme: dark)");
    const aplicar = () => {
      setSistemaOscuro(preferencia.matches);
      document.documentElement.dataset.theme =
        tema === "oscuro" || (tema === "automatico" && preferencia.matches)
          ? "dark"
          : "light";
    };
    aplicar();
    try {
      localStorage.setItem(CLAVE_TEMA, tema);
    } catch {
      /* La elección sigue vigente durante esta visita. */
    }
    preferencia.addEventListener("change", aplicar);
    return () => preferencia.removeEventListener("change", aplicar);
  }, [tema]);
  useEffect(() => {
    if (vista === "mapa" && punto)
      mapaRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [vista, punto]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    iniciar({ tipo: "categoria", valor: CATEGORIA_INICIAL, desde: String.fromCharCode(65 + Math.floor(Math.random() * 26)) });
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    subController.current?.abort();
    if (
      restauracion.current?.fuente === fuente &&
      restauracion.current.subCompleta
    )
      return;
    setSubcategorias([]);
    setSubCursor(null);
    setEstadoSub("inicial");
    if (fuente?.tipo !== "categoria") return;
    const actual = new AbortController();
    subController.current = actual;
    obtenerSubcategorias(fuente.valor, null, actual);
    return () => actual.abort();
  }, [fuente]);

  useEffect(() => {
    superiorController.current?.abort();
    if (
      restauracion.current?.fuente === fuente &&
      restauracion.current.superiorCompleta
    )
      return;
    setSuperiores([]);
    setSuperiorCursor(null);
    setEstadoSuperior("inicial");
    if (fuente?.tipo !== "categoria") return;
    const actual = new AbortController();
    superiorController.current = actual;
    obtenerSuperiores(fuente.valor, null, actual);
    return () => actual.abort();
  }, [fuente]);

  useEffect(() => {
    setSugerencias([]);
    if (textoSugerencia.replace(/^(Category|File):/i, "").trim().length < 2)
      return;
    const actual = new AbortController();
    const timer = setTimeout(() => {
      sugerirBusqueda(tipo, textoSugerencia, actual.signal)
        .then((resultados) => {
          if (!actual.signal.aborted) setSugerencias(resultados);
        })
        .catch(() => {});
    }, 400);
    return () => {
      clearTimeout(timer);
      actual.abort();
    };
  }, [textoSugerencia, tipo]);

  async function obtenerSuperiores(categoria, cursor, actual) {
    setEstadoSuperior("cargando");
    try {
      const resultado = await cargarCategoriasSuperiores(
        categoria,
        cursor,
        actual.signal,
      );
      if (!actual.signal.aborted) {
        setSuperiores((previas) =>
          cursor ? [...previas, ...resultado.categorias] : resultado.categorias,
        );
        setSuperiorCursor(resultado.continuation);
        setEstadoSuperior("listo");
      }
    } catch {
      if (!actual.signal.aborted) setEstadoSuperior("error");
    }
  }

  async function obtenerSubcategorias(categoria, cursor, actual) {
    setEstadoSub("cargando");
    try {
      const resultado = await cargarSubcategorias(
        categoria,
        cursor,
        actual.signal,
      );
      if (!actual.signal.aborted) {
        setSubcategorias((previas) =>
          cursor ? [...previas, ...resultado.categorias] : resultado.categorias,
        );
        setSubCursor(resultado.continuation);
        setEstadoSub("listo");
      }
    } catch {
      if (!actual.signal.aborted) setEstadoSub("error");
    }
  }

  function abrirCategoria(nombre, rutaNueva) {
    setHistorial((previo) => [
      ...previo,
      {
        tipo,
        entrada,
        fuente,
        archivos,
        estado,
        error,
        continuacion,
        vista,
        portada,
        verGuardados,
        punto,
        puntoActivo,
        formato,
        tipoMedio,
        orden,
        semilla,
        tamano,
        soloUbicacion,
        ruta,
        subcategorias,
        subCursor,
        estadoSub,
        superiores,
        superiorCursor,
        estadoSuperior,
        scrollY: window.scrollY,
        fotoId: origenDetalle.current,
      },
    ]);
    origenDetalle.current = null;
    restauracion.current = null;
    const valor = nombre.replace(/^Category:/i, "");
    setTipo("categoria");
    setEntrada(valor);
    setTextoSugerencia("");
    setRuta(rutaNueva);
    setVista("galeria");
    setPortada(false);
    iniciar({ tipo: "categoria", valor });
    requestAnimationFrame(() =>
      window.scrollTo({ top: 0, behavior: "instant" }),
    );
  }

  function volverResultados() {
    const anterior = historial[historial.length - 1];
    if (!anterior) return;
    controller.current?.abort();
    subController.current?.abort();
    superiorController.current?.abort();
    cargaEnCurso.current = false;
    restauracion.current = {
      fuente: anterior.fuente,
      subCompleta:
        anterior.estadoSub === "listo" || anterior.estadoSub === "error",
      superiorCompleta:
        anterior.estadoSuperior === "listo" ||
        anterior.estadoSuperior === "error",
    };
    setTipo(anterior.tipo);
    setEntrada(anterior.entrada);
    setTextoSugerencia("");
    setFuente(anterior.fuente);
    setArchivos(anterior.archivos);
    setEstado(anterior.estado === "cargando" ? "listo" : anterior.estado);
    setError(anterior.error);
    setEspera(null);
    setContinuacion(anterior.continuacion);
    setVista(anterior.vista);
    setPortada(anterior.portada);
    setVerGuardados(anterior.verGuardados);
    setPunto(anterior.punto);
    setPuntoActivo(anterior.puntoActivo);
    setFormato(anterior.formato);
    setTipoMedio(anterior.tipoMedio || "imagen");
    setOrden(anterior.orden);
    setSemilla(anterior.semilla);
    setTamano(anterior.tamano);
    setSoloUbicacion(anterior.soloUbicacion);
    setRuta(anterior.ruta);
    setSubcategorias(anterior.subcategorias);
    setSubCursor(anterior.subCursor);
    setEstadoSub(anterior.estadoSub);
    setSuperiores(anterior.superiores);
    setSuperiorCursor(anterior.superiorCursor);
    setEstadoSuperior(anterior.estadoSuperior);
    setHistorial((previo) => previo.slice(0, -1));
    posicionPendiente.current = {
      scrollY: anterior.scrollY,
      fotoId: anterior.fotoId,
    };
    setVersionRestauracion((v) => v + 1);
    if (
      anterior.estado === "cargando" &&
      anterior.archivos.length === 0 &&
      anterior.fuente &&
      !anterior.verGuardados
    )
      cargarGrupo(anterior.fuente, null, true);
  }

  function abrirPortada() {
    setHistorial([]);
    restauracion.current = null;
    setTipo("imagenes");
    setEntrada("");
    setTextoSugerencia("");
    setRuta([]);
    setVista("galeria");
    setPortada(true);
    setFormato("todos");
    setTipoMedio("imagen");
    setSoloUbicacion(false);
    setOrden("aleatorio");
    setSemilla(Math.floor(Math.random() * 0x100000000));
    iniciar({ tipo: "categoria", valor: CATEGORIA_INICIAL, desde: String.fromCharCode(65 + Math.floor(Math.random() * 26)) });
  }

  async function buscar(event) {
    event.preventDefault();
    const nombre = entrada.trim();
    if (!nombre) return;
    setHistorial([]);
    restauracion.current = null;
    if (tipo === "usuario") {
      setUltimoUsuario(nombre);
      try {
        localStorage.setItem(CLAVE_USUARIO, nombre);
      } catch {
        /* Se recuerda durante esta visita. */
      }
    }
    setTextoSugerencia("");
    setRuta([]);
    setPortada(false);
    setVista("galeria");
    setFormato("todos");
    setSoloUbicacion(false);
    setOrden("original");
    iniciar({ tipo, valor: nombre, ...(tipo === "imagenes" ? { contenido: tipoMedio } : {}) });
  }

  function abrirColeccion() {
    setHistorial([]);
    restauracion.current = null;
    setTipo("usuario");
    setTextoSugerencia("");
    setEntrada(ultimoUsuario);
    if (!ultimoUsuario) {
      busquedaRef.current?.focus();
      return;
    }
    setPortada(false);
    setRuta([]);
    setVista("galeria");
    setFormato("todos");
    setSoloUbicacion(false);
    setOrden("original");
    iniciar({ tipo: "usuario", valor: ultimoUsuario });
  }

  function iniciar(nuevaFuente) {
    controller.current?.abort();
    subController.current?.abort();
    superiorController.current?.abort();
    setVerGuardados(false);
    setArchivos([]);
    setContinuacion(null);
    setFuente(nuevaFuente);
    setPunto(null);
    setPuntoActivo(null);
    cargarGrupo(nuevaFuente, null, true);
  }

  async function cargarGrupo(fuenteActual, cursor, nuevaBusqueda = false) {
    if (!nuevaBusqueda && cargaEnCurso.current) return;
    cargaEnCurso.current = true;
    const actual = new AbortController();
    controller.current = actual;
    setEstado("cargando");
    setError("");
    setEspera(null);
    try {
      const ancho = window.matchMedia("(max-width: 700px)").matches || conexionReducida() ? 240 : 400;
      const resultado = await cargarPagina(
        fuenteActual,
        cursor,
        ancho,
        actual.signal,
        setEspera,
      );
      if (!actual.signal.aborted) {
        setArchivos((previos) => {
          const porId = new Map(
            (nuevaBusqueda ? [] : previos).map((f) => [f.id, f]),
          );
          resultado.archivos.forEach((f) =>
            porId.set(f.id, { ...porId.get(f.id), ...f }),
          );
          return [...porId.values()];
        });
        setContinuacion(resultado.continuation);
        setEspera(null);
        setEstado("listo");
      }
    } catch (e) {
      if (!actual.signal.aborted) {
        setError(e.message);
        setEstado("error");
      }
    } finally {
      if (controller.current === actual) cargaEnCurso.current = false;
    }
  }

  function actualizarGuardados(nuevos) {
    try {
      localStorage.setItem(CLAVE_GUARDADOS, JSON.stringify(nuevos));
      setGuardados(nuevos);
      setErrorGuardado(false);
    } catch {
      setErrorGuardado(true);
    }
  }
  function alternarFoto(foto) {
    const existe = guardados.fotos.some((f) => f.id === foto.id);
    actualizarGuardados({
      ...guardados,
      fotos: existe
        ? guardados.fotos.filter((f) => f.id !== foto.id)
        : [foto, ...guardados.fotos],
    });
  }
  function alternarCategoria(nombre) {
    const valor = nombre
      .replace(/^Category:/i, "")
      .replace(/_/g, " ")
      .trim();
    const existe = guardados.categorias.includes(valor);
    actualizarGuardados({
      ...guardados,
      categorias: existe
        ? guardados.categorias.filter((c) => c !== valor)
        : [valor, ...guardados.categorias],
    });
  }
  const categoriaActual =
    fuente?.tipo === "categoria"
      ? fuente.valor
          .replace(/^Category:/i, "")
          .replace(/_/g, " ")
          .trim()
      : "";
  const imagenes = useMemo(() => {
    const resultado = (verGuardados ? guardados.fotos : archivos).filter(
      (f) =>
        (tipoMedio === "todos" || (f.tipoMedio || (f.esImagen ? "imagen" : "otro")) === tipoMedio) &&
        f.url &&
        (!soloUbicacion || tieneCoordenadas(f)) &&
        (formato === "todos" ||
          (formato === "otros"
            ? !["image/jpeg", "image/png", "image/svg+xml"].includes(f.mime)
            : f.mime === formato)),
    );
    if (orden === "alfabetico")
      resultado.sort((a, b) => a.titulo.localeCompare(b.titulo, "es"));
    if (orden === "reciente")
      resultado.sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
    if (orden === "aleatorio")
      resultado.sort(
        (a, b) =>
          posicionAleatoria(a.id, semilla) - posicionAleatoria(b.id, semilla) ||
          a.id - b.id,
      );
    return resultado;
  }, [
    archivos,
    guardados.fotos,
    verGuardados,
    formato,
    tipoMedio,
    orden,
    soloUbicacion,
    semilla,
  ]);
  const destacadas = useMemo(() => {
    const idsDiarios = new Set(imagenesDelDia.filter(Boolean).map((f) => f.id));
    const candidatas = archivos.filter(
      (f) => f.esImagen && f.miniatura && f.url && !idsDiarios.has(f.id),
    );
    return imagenesDelDia
      .map((foto) => foto || candidatas.shift())
      .filter(Boolean);
  }, [archivos, imagenesDelDia]);
  const geolocalizadas = useMemo(
    () => imagenes.filter(tieneCoordenadas),
    [imagenes],
  );
  const cercanas = useMemo(
    () => (puntoActivo ? imagenesCercanas(puntoActivo, geolocalizadas) : []),
    [puntoActivo, geolocalizadas],
  );
  const mostrarEnMapa = (foto) => {
    setPunto(foto);
    setPuntoActivo(foto);
    setVista("mapa");
  };
  function abrirDetalle(foto, fotos) {
    origenDetalle.current = document.activeElement?.dataset?.fotoId || null;
    setSecuencia(
      fotos.some((elemento) => elemento.id === foto.id) ? [...fotos] : [foto],
    );
    setSeleccion(foto);
  }
  const indiceDetalle = seleccion
    ? secuencia.findIndex((foto) => foto.id === seleccion.id)
    : -1;

  return (
    <div className="app-shell">
      <header className="topbar">
        <a
          className="brand"
          href="#inicio"
          onClick={abrirPortada}
          aria-label="Commons Explora, inicio"
        >
          <img
            className="brand-mark"
            src="https://commons.wikimedia.org/static/images/icons/commonswiki.svg"
            alt=""
          />
          <span>
            Commons <b>Explora</b>
          </span>
        </a>
        <form className="search" onSubmit={buscar}>
          <label className="sr-only" htmlFor="tipo">
            Buscar por
          </label>
          <select
            id="tipo"
            value={tipo}
            onChange={(e) => {
              const valor = e.target.value;
              setTipo(valor);
              setTextoSugerencia("");
              setEntrada("");
            }}
          >
            <option value="imagenes">Archivos</option>
            <option value="categoria">Categoría</option>
            <option value="usuario">Usuario</option>
          </select>
          <Icon name="search" />
          <CampoBusqueda
            tipo={tipo}
            entrada={entrada}
            inputRef={busquedaRef}
            sugerencias={sugerencias}
            onEntrada={(valor) => {
              setEntrada(valor);
              setTextoSugerencia(valor);
            }}
            onElegir={(valor) => {
              setEntrada(valor);
              setTextoSugerencia("");
            }}
          />
          <button type="submit">Buscar</button>
        </form>
        <div
          className="theme-switcher"
          role="group"
          aria-label="Tema de apariencia"
        >
          <label
            className="theme-toggle"
            title="Cambiar entre tema claro y oscuro"
          >
            <input
              type="checkbox"
              role="switch"
              aria-label="Tema oscuro"
              checked={
                tema === "oscuro" || (tema === "automatico" && sistemaOscuro)
              }
              onChange={(e) => setTema(e.target.checked ? "oscuro" : "claro")}
            />
            <span className="theme-track" aria-hidden="true">
              <span className="theme-knob">
                <Icon
                  name={
                    tema === "oscuro" ||
                    (tema === "automatico" && sistemaOscuro)
                      ? "moon"
                      : "sun"
                  }
                  size={17}
                />
              </span>
            </span>
          </label>
          <button
            type="button"
            className="theme-auto"
            aria-pressed={tema === "automatico"}
            onClick={() => setTema("automatico")}
            title="Seguir el tema del sistema"
          >
            Auto
          </button>
        </div>
        <a
          className="commons-link"
          href="https://commons.wikimedia.org/"
          target="_blank"
          rel="noreferrer"
          aria-label="Ir a Wikimedia Commons (abre en otra pestaña)"
          title="Ir a Wikimedia Commons"
        >
          <span>Ir a Commons</span>
          <Icon name="external" size={15} />
        </a>
      </header>
      <main id="inicio" className="main">
        <nav className="explore-nav" aria-label="Explorar">
          <button
            type="button"
            aria-current={portada && !verGuardados ? "page" : undefined}
            onClick={abrirPortada}
          >
            Inicio
          </button>
          <button type="button" onClick={abrirColeccion}>
            Mi colección
          </button>
          <button
            type="button"
            aria-current={verGuardados ? "page" : undefined}
            onClick={() => {
              setHistorial([]);
              restauracion.current = null;
              controller.current?.abort();
              subController.current?.abort();
              superiorController.current?.abort();
              setPortada(false);
              setVerGuardados(true);
              setEstado("listo");
              setVista("galeria");
              setPunto(null);
              setPuntoActivo(null);
            }}
          >
            Guardados
          </button>
        </nav>
        {historial.length > 0 && (
          <button
            type="button"
            className="back-results"
            onClick={volverResultados}
          >
            <svg
              viewBox="0 0 24 24"
              width="17"
              height="17"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 12H5m7-7-7 7 7 7" />
            </svg>
            Volver a resultados
          </button>
        )}
        {portada && !verGuardados && (
          <section className="discover" aria-labelledby="discover-title">
            <div className="discover-heading">
              <div>
                <h1 id="discover-title">Descubre Wikimedia Commons</h1>
                <p>
                  Una ventana a imágenes compartidas por personas de todo el
                  mundo.
                </p>
              </div>
            </div>
            <PortadaFotografica
              fotos={destacadas}
              onDetalle={(foto) => abrirDetalle(foto, destacadas)}
            />
            <div className="discover-topics" aria-label="Explorar por tema">
              <span>Explora por tema</span>
              {TEMAS.map((tema) => (
                <button
                  type="button"
                  key={tema.categoria}
                  onClick={() => {
                    setFormato("todos");
                    setSoloUbicacion(false);
                    setOrden("original");
                    abrirCategoria(tema.categoria, []);
                  }}
                >
                  {tema.nombre}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPortada(false);
                  setVista("galeria");
                  setFormato("todos");
                  setSoloUbicacion(false);
                  setOrden("original");
                  setRuta([]);
                  iniciar({ tipo: "recientes", valor: "" });
                }}
              >
                Subidas recientes
              </button>
            </div>
          </section>
        )}
        {errorGuardado && (
          <p className="storage-error" role="alert">
            No se pudo guardar en este navegador. Revisa si el almacenamiento
            local está disponible.
          </p>
        )}
        <div className="collection-header">
          <div ref={encabezadoResultados} tabIndex={-1}>
            {portada && !verGuardados ? (
              <h2 className="collection-title">Imágenes destacadas</h2>
            ) : (
              <h1>
                {verGuardados
                  ? "Guardados"
                  : fuente?.tipo === "usuario"
                    ? "Tu colección"
                    : fuente?.tipo === "recientes"
                      ? "Subidas recientes"
                      : fuente?.tipo === "imagenes"
                        ? "Resultados de búsqueda"
                        : "Explorar Commons"}
              </h1>
            )}
            <p>
              {verGuardados
                ? "Tus imágenes y categorías guardadas en este navegador."
                : portada
                  ? "Una selección de imágenes destacadas de Commons."
                  : fuente?.tipo === "recientes"
                    ? "Archivos de imagen ordenados por su actualización más reciente."
                    : fuente?.tipo === "imagenes"
                      ? `Archivos para «${fuente.valor}» en Commons`
                      : fuente
                        ? `${fuente.tipo === "usuario" ? "Imágenes de" : "Categoría:"} ${fuente.valor.replace(/^Category:/i, "")}`
                        : "Descubre imágenes de Wikimedia Commons."}
            </p>
          </div>
          <div className="view-switch" aria-label="Cambiar vista">
            <button
              type="button"
              className={vista === "galeria" ? "active" : ""}
              aria-pressed={vista === "galeria"}
              onClick={() => setVista("galeria")}
            >
              <Icon name="grid" size={17} /> Galería
            </button>
            <button
              type="button"
              className={vista === "mapa" ? "active" : ""}
              aria-pressed={vista === "mapa"}
              onClick={() => {
                setPunto(null);
                setPuntoActivo(null);
                setVista("mapa");
              }}
            >
              <Icon name="map" size={17} /> Mapa
            </button>
          </div>
        </div>
        {verGuardados && (
          <section
            className="saved-categories"
            aria-label="Categorías guardadas"
          >
            <h2>Categorías guardadas</h2>
            {guardados.categorias.length ? (
              <div className="saved-category-list">
                {guardados.categorias.map((categoria) => (
                  <div className="saved-category" key={categoria}>
                    <button
                      type="button"
                      onClick={() => abrirCategoria(categoria, [])}
                    >
                      {categoria}
                    </button>
                    <button
                      type="button"
                      aria-label={`Quitar ${categoria} de guardados`}
                      onClick={() => alternarCategoria(categoria)}
                    >
                      <Icon name="close" size={15} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p>Aún no has guardado categorías.</p>
            )}
          </section>
        )}
        {!portada && !verGuardados && fuente?.tipo === "categoria" && (
          <section
            className="subcategory-section"
            aria-label="Navegación de categorías"
          >
            <button
              type="button"
              className="save-category"
              aria-pressed={guardados.categorias.includes(categoriaActual)}
              onClick={() => alternarCategoria(categoriaActual)}
            >
              <Icon name="bookmark" size={16} />{" "}
              {guardados.categorias.includes(categoriaActual)
                ? "Quitar categoría de guardados"
                : "Guardar categoría"}
            </button>
            {ruta.length > 0 && (
              <nav className="category-path" aria-label="Ruta de categorías">
                {ruta.map((nombre, indice) => (
                  <React.Fragment key={`${nombre}-${indice}`}>
                    <button
                      type="button"
                      onClick={() =>
                        abrirCategoria(nombre, ruta.slice(0, indice))
                      }
                    >
                      {nombre.replace(/^Category:/i, "")}
                    </button>
                    <span aria-hidden="true">/</span>
                  </React.Fragment>
                ))}
                <span aria-current="page">
                  {fuente.valor.replace(/^Category:/i, "")}
                </span>
              </nav>
            )}
            <div className="subcategory-heading">
              <h2>Categorías superiores</h2>
              {estadoSuperior === "cargando" && (
                <span role="status">Cargando…</span>
              )}
            </div>
            {estadoSuperior === "listo" && superiores.length === 0 && (
              <p className="subcategory-message">
                No hay categorías superiores visibles.
              </p>
            )}
            {estadoSuperior === "error" && (
              <p className="subcategory-message">
                No se pudieron cargar las categorías superiores.{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    const actual = new AbortController();
                    superiorController.current = actual;
                    obtenerSuperiores(fuente.valor, superiorCursor, actual);
                  }}
                >
                  Reintentar
                </button>
              </p>
            )}
            <div className="subcategory-list parent-list">
              {superiores.map((categoria) => (
                <button
                  key={categoria.title}
                  type="button"
                  onClick={() => abrirCategoria(categoria.title, [])}
                >
                  {categoria.title.replace(/^Category:/i, "")}
                </button>
              ))}
              {superiorCursor && (
                <button
                  type="button"
                  className="subcategory-more"
                  disabled={estadoSuperior === "cargando"}
                  onClick={() => {
                    const actual = new AbortController();
                    superiorController.current = actual;
                    obtenerSuperiores(fuente.valor, superiorCursor, actual);
                  }}
                >
                  Ver más categorías superiores
                </button>
              )}
            </div>
            <div className="subcategory-heading">
              <h2>Subcategorías</h2>
              {estadoSub === "cargando" && <span role="status">Cargando…</span>}
            </div>
            {estadoSub === "error" && (
              <p className="subcategory-message">
                No se pudieron cargar las subcategorías.{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    const actual = new AbortController();
                    subController.current = actual;
                    obtenerSubcategorias(fuente.valor, subCursor, actual);
                  }}
                >
                  Reintentar
                </button>
              </p>
            )}
            {estadoSub === "listo" && subcategorias.length === 0 && (
              <p className="subcategory-message">
                Esta categoría no tiene subcategorías disponibles.
              </p>
            )}
            <div className="subcategory-list">
              {subcategorias.map((categoria) => (
                <button
                  key={categoria.pageid}
                  type="button"
                  onClick={() =>
                    abrirCategoria(categoria.title, [...ruta, fuente.valor])
                  }
                >
                  {categoria.title.replace(/^Category:/i, "")}
                </button>
              ))}
              {subCursor && (
                <button
                  type="button"
                  className="subcategory-more"
                  disabled={estadoSub === "cargando"}
                  onClick={() => {
                    const actual = new AbortController();
                    subController.current = actual;
                    obtenerSubcategorias(fuente.valor, subCursor, actual);
                  }}
                >
                  Ver más subcategorías
                </button>
              )}
            </div>
          </section>
        )}
        <section
          className="filters"
          aria-label="Filtros de resultados cargados"
        >
          <label>Tipo
            <select value={tipoMedio} onChange={(e) => {
              const valor = e.target.value;
              setTipoMedio(valor);
              setFormato("todos");
              if (!verGuardados && fuente?.tipo === "imagenes") iniciar({ ...fuente, contenido: valor });
            }}>
              <option value="todos">Todos</option>
              <option value="imagen">Imágenes</option>
              <option value="video">Videos</option>
              <option value="audio">Audio</option>
              <option value="documento">PDF</option>
            </select>
          </label>
          <label>
            Formato{" "}
            <select
              value={formato}
              onChange={(e) => setFormato(e.target.value)}
            >
              <option value="todos">Todos</option>
              {(tipoMedio === "imagen" || tipoMedio === "todos") && <><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option><option value="image/svg+xml">SVG</option></>}
              {(tipoMedio === "video" || tipoMedio === "todos") && <><option value="video/webm">WebM</option><option value="video/ogg">OGV</option></>}
              {(tipoMedio === "audio" || tipoMedio === "todos") && <><option value="audio/ogg">Ogg audio</option><option value="audio/mpeg">MP3</option></>}
              {(tipoMedio === "documento" || tipoMedio === "todos") && <option value="application/pdf">PDF</option>}
            </select>
          </label>
          <label>
            Orden{" "}
            <select
              value={orden}
              onChange={(e) => {
                setOrden(e.target.value);
                if (e.target.value === "aleatorio")
                  setSemilla(Math.floor(Math.random() * 0x100000000));
              }}
            >
              <option value="original">Orden de Commons</option>
              <option value="alfabetico">Nombre A–Z</option>
              <option value="reciente">Más recientes</option>
              <option value="aleatorio">Aleatorio</option>
            </select>
          </label>
          {orden === "aleatorio" && (
            <button
              type="button"
              className="shuffle-button"
              aria-label="Mezclar imágenes de nuevo"
              title="Mezclar imágenes de nuevo"
              disabled={imagenes.length < 2}
              onClick={() =>
                setSemilla((anterior) => (anterior + 0x9e3779b9) >>> 0)
              }
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 3h3v3M3 17h2c5 0 7-10 12-10h4M18 21h3v-3M3 7h2c2 0 3.5 1.5 4.8 3.4M14.2 15.6C15 16.5 15.9 17 17 17h4" />
              </svg>
            </button>
          )}
          <label>
            Tamaño{" "}
            <select value={tamano} onChange={(e) => setTamano(e.target.value)}>
              <option value="pequeno">Pequeño</option>
              <option value="medio">Mediano</option>
              <option value="grande">Grande</option>
            </select>
          </label>
          <label className="location-filter">
            <input
              type="checkbox"
              checked={soloUbicacion}
              onChange={(e) => setSoloUbicacion(e.target.checked)}
            />{" "}
            Con ubicación
          </label>
          <span>{fuente?.tipo === "imagenes" && !verGuardados ? "Tipo consultado en Commons; demás filtros aplicados a resultados cargados" : "Filtros aplicados a los resultados cargados"}</span>
        </section>
        <div className="collection-meta" role="status" aria-live="polite">
          {verGuardados &&
            `${imagenes.length} archivos guardados visibles · ${geolocalizadas.length} con ubicación`}
          {!verGuardados &&
            estado === "inicial" &&
            "Busca una categoría o un usuario para comenzar."}
          {!verGuardados &&
            estado === "cargando" &&
            (espera !== null
              ? `Commons pidió una pausa. Reintentaremos en ${espera} segundos · ${imagenes.length} imágenes cargadas`
              : `Cargando archivos… ${imagenes.length} disponibles`)}
          {!verGuardados &&
            estado === "error" &&
            `La carga quedó incompleta: ${error}`}
          {!verGuardados &&
            estado === "listo" &&
            `${imagenes.length} archivos cargados · ${geolocalizadas.length} con ubicación${continuacion ? " · hay más disponibles" : ""}`}
        </div>
        {vista === "galeria" && (
          <section aria-label="Galería de imágenes">
            {estado === "listo" && imagenes.length === 0 && (
              <div className="empty">
                <h2>
                  {verGuardados && guardados.fotos.length === 0
                    ? "Aún no has guardado imágenes"
                    : "No hay imágenes en estos resultados"}
                </h2>
                <p>
                  {verGuardados && guardados.fotos.length === 0
                    ? "Usa el botón de guardar en una imagen para encontrarla aquí."
                    : `Prueba otros filtros${!verGuardados && continuacion ? " o carga más imágenes" : " o revisa la búsqueda"}.`}
                </p>
              </div>
            )}
            <div className={`masonry size-${tamano}`}>
              {imagenes.map((foto) => (
                <TarjetaFoto
                  key={foto.id}
                  foto={foto}
                  guardada={guardados.fotos.some((f) => f.id === foto.id)}
                  onDetalle={(fotoActual) => abrirDetalle(fotoActual, imagenes)}
                  onGuardar={alternarFoto}
                />
              ))}
            </div>
          </section>
        )}
        {vista === "mapa" && (
          <section
            ref={mapaRef}
            className="map-section"
            aria-label="Mapa de imágenes"
          >
            <div className="map-heading">
              <div>
                <h2>Explora el mapa</h2>
                <p>{geolocalizadas.length} de {imagenes.length} imágenes cargadas tienen ubicación. Selecciona un punto para explorarlas.</p>
              </div>
                <button
                  type="button"
                  className="text-button"
                  disabled={!geolocalizadas.length}
                  onClick={() => {
                    setPunto(null);
                    setPuntoActivo(null);
                    setReencuadreMapa((valor) => valor + 1);
                  }}
                >
                  Ver todos los puntos
                </button>
            </div>
            <MapContainer center={[23.6, -102.5]} zoom={4} scrollWheelZoom>
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <AjustarVista fotos={geolocalizadas} punto={punto} reencuadre={reencuadreMapa} />
              <MarcadoresAgrupados>
              {geolocalizadas.map((foto) => (
                <PuntoFoto
                  key={foto.id}
                  foto={foto}
                  destacado={puntoActivo?.id === foto.id}
                  cercanas={puntoActivo?.id === foto.id ? cercanas : []}
                  onActivar={setPuntoActivo}
                  onDetalle={(fotoActual) =>
                    abrirDetalle(fotoActual, geolocalizadas)
                  }
                />
              ))}
              </MarcadoresAgrupados>
            </MapContainer>
            {estado === "listo" && geolocalizadas.length === 0 && (
              <p className="map-empty">
                No hay imágenes con coordenadas en los resultados cargados.
              </p>
            )}
          </section>
        )}
        {!verGuardados && continuacion && (
          <div className="more-results">
            {vista === "galeria" && (
              <CargaAutomatica
                habilitada={estado === "listo"}
                onCargar={() => cargarGrupo(fuente, continuacion)}
              />
            )}
            <button
              className="secondary-action"
              type="button"
              disabled={estado === "cargando"}
              onClick={() => cargarGrupo(fuente, continuacion)}
            >
              {estado === "cargando"
                ? "Cargando…"
                : estado === "error"
                  ? "Reintentar carga"
                  : "Cargar más archivos"}
            </button>
            <p>La galería y el mapa muestran solo los resultados cargados.</p>
          </div>
        )}
        {verGuardados ? (
          <p className="footnote">
            Los guardados se conservan en este navegador y pueden perderse si se
            borran sus datos. Las imágenes siguen alojadas en Commons.
          </p>
        ) : (
          estado === "listo" && (
            <p className="footnote">
              {fuente?.tipo === "usuario"
                ? `Se muestran los archivos cuya versión más reciente fue subida por ${fuente.valor}. `
                : fuente?.tipo === "categoria"
                  ? "Se muestran archivos que pertenecen directamente a la categoría, sin incluir subcategorías. "
                  : fuente?.tipo === "imagenes"
                    ? "Resultados de la búsqueda de Commons. "
                    : "Se muestran las versiones de archivos actualizadas más recientemente. "}
              Las licencias y la autoría se consultan en cada archivo de
              Commons.
            </p>
          )
        )}
      </main>
      {seleccion && (
        <Detalle
          foto={seleccion}
          onClose={() => {
            setSeleccion(null);
            origenDetalle.current = null;
          }}
          onMap={mostrarEnMapa}
          onCategoria={(nombre) => {
            setFormato("todos");
            setSoloUbicacion(false);
            setOrden("original");
            abrirCategoria(nombre, []);
          }}
          guardada={guardados.fotos.some((f) => f.id === seleccion.id)}
          onGuardar={alternarFoto}
          errorGuardado={errorGuardado}
          posicion={indiceDetalle + 1}
          total={secuencia.length}
          anterior={
            indiceDetalle > 0
              ? () => setSeleccion(secuencia[indiceDetalle - 1])
              : undefined
          }
          siguiente={
            indiceDetalle >= 0 && indiceDetalle < secuencia.length - 1
              ? () => setSeleccion(secuencia[indiceDetalle + 1])
              : undefined
          }
        />
      )}
    </div>
  );
}
