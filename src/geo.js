export function distanciaKm(a, b) {
  const rad = (grados) => (grados * Math.PI) / 180;
  const dlat = rad(b.lat - a.lat);
  const dlon = rad(b.lon - a.lon);
  const valor =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dlon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, valor))));
}

export function imagenesCercanas(foto, imagenes, radioKm = 5) {
  return imagenes
    .filter((otra) => otra.id !== foto.id)
    .map((otra) => ({ foto: otra, distancia: distanciaKm(foto, otra) }))
    .filter((item) => item.distancia <= radioKm)
    .sort((a, b) => a.distancia - b.distancia);
}
