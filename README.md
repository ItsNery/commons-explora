# Commons Explora

Commons Explora es una forma visual de descubrir imágenes de [Wikimedia Commons](https://commons.wikimedia.org/). Combina una galería, un mapa y la información de cada archivo para explorar el contenido y sus conexiones.

## Qué puedes hacer

- Descubrir la imagen del día y una selección de imágenes destacadas.
- Buscar imágenes por palabras, explorar categorías y subcategorías, o consultar archivos de un usuario.
- Recorrer los resultados en una galería o en un mapa con las imágenes que tienen coordenadas.
- Filtrar y ordenar los resultados cargados, cambiar el tamaño de las miniaturas y mezclarlos.
- Abrir una imagen para consultar su descripción, autoría, licencia y categorías; navegar entre imágenes y compartir el enlace a Commons.
- Guardar imágenes en el navegador y elegir entre tema claro, oscuro o automático.

Los filtros se aplican a los resultados cargados, no a todos los archivos disponibles en Commons. La búsqueda por usuario identifica a quien subió la versión más reciente del archivo, por lo que puede omitir archivos reemplazados posteriormente por otra persona. Las coordenadas proceden de Commons y no siempre indican el lugar desde el que se tomó la fotografía.

## Tecnología

El proyecto está construido con React y Vite. Consulta la API de Wikimedia Commons para obtener los archivos y sus metadatos, y utiliza Leaflet y OpenStreetMap para la vista de mapa.

## Desarrollo local

Necesitas Node.js 20.19 o superior y conexión a Internet.

```sh
npm install
npm run dev
```

Abre la dirección que muestra Vite. Para generar la versión de producción, ejecuta `npm run build`.

## Licencia

El código de Commons Explora se distribuye bajo la [licencia MIT](LICENSE). Los archivos de Wikimedia Commons tienen sus propias licencias y condiciones de atribución; consulta la ficha de cada uno. El logotipo de Wikimedia Commons y las dependencias del proyecto están sujetos a sus respectivos términos.
