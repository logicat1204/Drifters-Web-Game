# R-Dream Offline

Genera el ZIP portable para Windows x64 con `npm run build:windows:offline`. Descomprime la carpeta completa y abre `R-Dream.exe`. La primera vez, elige Español o English. Puedes cambiar el idioma desde **Opciones → Idioma**.

Después del título, elige un perfil guardado o crea uno con tu nombre de usuario. Cada perfil tiene su propia licencia, garaje, monedas, colección, récords y campaña en SQLite. **Cambiar perfil** está disponible en el menú principal. Si pasas de la edición híbrida a esta edición en el mismo equipo, el selector también muestra tus perfiles SQLite existentes. La lista se abre al arrancar el ejecutable. El menú de juego muestra Online como **Próximamente…**.

## Dónde poner las imágenes en inglés

`npm run assets:english` prepara las carpetas vacías del proyecto. El empaquetado offline también las incluye. Las rutas en el ZIP están dentro de `resources/app/`. Puedes probar los recursos en esa carpeta y luego volver a empaquetar desde el proyecto para distribuirlos.

| Recurso | Ejemplo de ruta |
| --- | --- |
| Prólogo y epílogo de un evento | `campaign_files/akina/takumi-initial/story_start_en/` y `story_end_en/` |
| Prólogo y epílogo de una región | `campaign_files/akina/_chapter/story_start_en/` y `story_end_en/` |
| Portada y mapa de eventos | `campaign_files/akina/_chapter/cover_en/` y `event_map_en/` |
| Prólogo y epílogo de un mundo | `campaign_files/_worlds/initial-d/story_start_en/` y `story_end_en/` |
| Portada y mapa de un mundo | `assets/campaing_miniworld/initial-d_en/cover.webp` y `map.webp` |
| Imagen de carta | `assets/cards_en/001.webp`, `001.png`, `001.jpg` o `001.jpeg` |

En lluvia y NG+, usa la misma estructura dentro de `rain/` o `ngplus/`. Numera las páginas como en la versión original para conservar el orden de lectura y los efectos de audio. Cuando una carpeta de historia tiene imágenes en inglés, se usa ese conjunto de páginas. Cuando está vacía, se usan las originales.

Los títulos y descripciones de las cartas existentes tienen traducción. Para añadir o sobrescribir el texto inglés de una carta, coloca un JSON con el mismo número, por ejemplo `assets/cards_en/001.json`, con las propiedades opcionales `title` y `description`. El ID, la rareza y el precio se leen del catálogo original. Puedes añadir `dialogue_en.json` junto al `dialogue.json` de un evento, capítulo o mundo, con las mismas listas `start` y `end`.
