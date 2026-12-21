# Materiales de las pistas

Las nueve láminas PNG de esta carpeta se crearon con el generador de imágenes integrado. [prompts.json](prompts.json) conserva los textos utilizados. Estas fuentes quedan fuera del paquete de escritorio. El juego usa los WebP de [assets/environment](../../assets/environment/).

Para reconstruir los materiales, ejecuta `npm run assets:materials` desde la raíz. Si se cambia el paquete de escenarios original, ejecuta antes `npm run assets:scenery`. El atlas original de 64 celdas conserva su función de respaldo. El compilador reemplaza las celdas de vegetación, fondos, fachadas, terreno y barreras en una copia. El asfalto combina la textura original y el nuevo material generado, añade fisuras y empaqueta la luminosidad en verde y las pendientes de la superficie en rojo y azul.

| Detalle del entorno | Asfalto | Atlas adicional de vegetación y roca | Descarga total aproximada | Memoria gráfica estimada |
| --- | --- | --- | --- | --- |
| Bajo | 512² | Ninguno | 1,10 MB | 22,7 MiB |
| Medio | 1024² | 1024² | 1,95 MB | 32 MiB |
| Alto | 2048² | 2048² | 3,84 MB | 64 MiB |

La estimación incluye el atlas principal de 2048² y mipmaps en RGBA8. Excluye coches, cielo, efectos, modelos extra y memoria temporal de decodificación. El atlas adicional contiene 12 siluetas de árboles y cuatro materiales de terreno. Las copas principales usan celdas de 512 × 1024 en Alto. La vegetación complementaria usa siete celdas en la hoja base. Las variantes de altura, color, orientación y reflejo se calculan al construir el tramo.

En Automático, los equipos con puntero táctil grueso o poca memoria usan las texturas de Bajo y el resto usa Medio. Las distancias y la densidad siguen adaptándose. Así, los cambios de detalle durante una carrera no fuerzan otra descarga. Las hojas se reutilizan entre pistas.

## Clima e iluminación

El cielo de tormenta se carga al entrar en una carrera con lluvia. La fuente [storm.png](storm.png) se convierte en [storm.webp](../../assets/environment/storm.webp) de 2048 × 1024 y 67,6 kB. Si no está disponible se usa el cielo anterior de la pista. Las gotas se dibujan a partir de cuatro imágenes pequeñas creadas en memoria. Su densidad depende del área de pantalla y del detalle del entorno. Las ruedas levantan agua al ganar velocidad. La lluvia exterior desaparece progresivamente durante los primeros nueve metros de túnel.

| Detalle del entorno | Día seco | Lluvia | Dispersión de la luz |
| --- | --- | --- | --- |
| Bajo | Sombra de contacto de vehículos y sombreado de vegetación | Cielo y luces en el asfalto | Bruma de distancia |
| Medio | Añade sombras del entorno a 512² | Añade ondas en los charcos | Añade volúmenes de faros y farolas |
| Alto | Sombras del entorno a 1024² | Añade reflejos de los sectores cercanos a 384² | Añade rayos solares en seco |

En Automático se usa el nivel de detalle adaptativo. La cámara principal reutiliza un único destino de renderizado RGBA8 con profundidad de 16 bits. Su coste aproximado es de 1,5 MiB a 512², 6 MiB a 1024² o 0,84 MiB con reflejos. Bajo y la noche seca prescinden de él. El retrovisor omite esta pasada. El mapa solar cubre 96 m de lado y se actualiza al cambiar de escena o desplazar el centro más de 10 m. Los reflejos siguen la pendiente local y pueden perder precisión en los cambios de rasante. En curvas y pendientes, las sombras de los vehículos son proyecciones suavizadas que siguen su orientación, la pendiente y la luz, con una silueta simplificada.

Los modelos de farolas, coches estacionados, casas, comercios y pórticos se generan una vez por variante. Se insertan en los mismos sectores que las piezas originales. Conservan las reservas de espacio, los datos de posición y las reglas de carga de la pista.

## Pruebas

- `node --test tests/environment-materials.test.mjs` verifica el intercambio de calidades, el respaldo y los tamaños.
- `npm run test:materials` genera diez capturas en `data/materials/current` con el renderizador real. Se puede indicar una etiqueta con `npm run test:materials -- etiqueta`.
- `npm run test:performance` comprueba menú, carrera, descarte de sectores y retrovisor.
- `npm run bench:render -- etiqueta` mide fotogramas sincronizados. Para usar aceleración nativa, establece `RENDER_BACKEND=native`. Si Playwright no tiene un navegador instalado, `BROWSER_EXECUTABLE` acepta la ruta del ejecutable de Edge.
- [Comparativa de las diez escenas](../../screenshots/comparativa-materiales/index.html).

- `node --test tests/weather.test.mjs` comprueba los presupuestos gráficos, los túneles, la cámara reflejada, el uso de la caché, las gotas y las mallas.
- `npm run test:materials -- clima --weather` comprueba diez escenas de clima con capturas a 1280 × 720.
- `npm run bench:render -- clima --weather` mide nueve escenarios de 72 fotogramas cada uno.
- [Comparativa interactiva del clima y la iluminación](../../screenshots/comparativa-clima/index.html).

## Mediciones de clima e iluminación

Prueba local con Edge sin interfaz, Intel UHD Graphics, backend nativo y 960 × 600. Cada fila compara 72 fotogramas sincronizados antes y después de esta revisión del clima. Los tiempos incluyen la espera de la GPU. P95 indica el tiempo que cubre el 95 % de los fotogramas medidos. Las cifras varían entre ejecuciones y equipos.

| Escena | Mediana anterior (ms) | Mediana nueva (ms) | P95 anterior (ms) | P95 nuevo (ms) | Llamadas de dibujo antes → después |
| --- | ---: | ---: | ---: | ---: | ---: |
| Akina con lluvia en Bajo | 7,0 | 5,2 | 8,6 | 6,1 | 50 → 39 |
| Akina con lluvia en Medio | 11,0 | 7,6 | 15,1 | 9,0 | 54 → 44 |
| Akina con lluvia en Alto | 8,0 | 9,2 | 12,5 | 11,6 | 51 → 44 |
| Atami de noche con lluvia en Alto | 4,5 | 6,3 | 5,2 | 7,3 | 47 → 35 |
| Ashinoko con lluvia y niebla en Alto | 6,7 | 6,4 | 9,1 | 8,2 | 44 → 34 |

Los reflejos de Alto aumentaron la mediana en Akina y Atami. En el ensayo de descarte de sectores, las 40 comparaciones se mantuvieron dentro de la tolerancia de color en todos los píxeles. Las seis pruebas del retrovisor pasaron sin lecturas de píxeles por parte del juego.

## Mediciones anteriores de la primera revisión de materiales

Edge sin interfaz, Intel UHD Graphics, 960 × 600, detalle Alto, 72 fotogramas sincronizados por escena con el recorrido del benchmark ampliado desde 24 fotogramas. Los tiempos incluyen la espera a que termine la GPU y varían entre ejecuciones. La prueba con cuatro coches simula los oponentes localmente.

| Escena | Mediana anterior (ms) | Mediana nueva (ms) | P95 anterior (ms) | P95 nuevo (ms) |
| --- | ---: | ---: | ---: | ---: |
| Akina nocturna | 7,2 | 7,0 | 10,1 | 11,3 |
| Cabina nocturna | 10,2 | 7,1 | 12,8 | 10,1 |
| Ashinoko con niebla y lluvia | 4,3 | 6,8 | 5,5 | 11,5 |
| Manazuru | 8,9 | 9,9 | 19,6 | 14,0 |
| Cuatro coches | 9,2 | 13,9 | 22,6 | 22,0 |

En la última escena, el 5 % más lento aún supera los 16,7 ms por fotograma correspondientes a 60 FPS.
