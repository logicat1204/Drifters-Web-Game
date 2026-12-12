# Gestor de contenido de R-Dream

Desde la raíz del proyecto ejecuta `node asset_manager/server.mjs` y abre `http://127.0.0.1:4176`.

## Laboratorio de avatares

Abre [Laboratorio de avatares](http://127.0.0.1:4176/avatar-lab) desde el menú lateral. Elige la base masculina o femenina para montar las capas de Estudio o trabaja con los archivos de `assets/avatar_lab`. El tablero permite añadir, sustituir, aislar y ordenar capas, además de ajustar su posición, escala y opacidad. **Guardar borrador** conserva la composición en ese navegador y **Exportar PNG** guarda el resultado con transparencia.

Coloca los nuevos PNG, WebP o JPG en subcarpetas de `assets/avatar_lab` y pulsa **Actualizar carpeta**. Para que **Montar conjunto de la carpeta** agrupe tus piezas, usa prefijos como `body`, `clothes`, `expression`, `hair` y `accessory`. Las imágenes con otros nombres también se pueden añadir individualmente desde la biblioteca. La guía de la base de prueba está en [assets/avatar_lab](../assets/avatar_lab/README.md).

La interfaz organiza artículos por categorías. Pulsa **Editar** para modificar uno o el botón superior **Nuevo** para crearlo. El diálogo muestra un formulario, selectores de archivos y una vista previa. Los nombres de archivo, identificadores y manifiestos se generan al guardar.

| Pantalla | Acciones |
| --- | --- |
| Cartas | Crear con imagen, título, rareza y descripción. Editar, duplicar y eliminar. |
| Música de tienda | Subir audio, escuchar, editar título, artista y precio, duplicar o eliminar. El archivo se renombra automáticamente. |
| Cosméticos | Crear ropa, cabello, ojos, boca, maquillaje y accesorios. Elegir avatar, rareza, moneda y precio. Subir capas PNG y miniatura. Duplicar o eliminar con actualización automática de `pack.json`. |
| Cofres del mundo | Crear y editar el cofre de una región. Elegir evento de desbloqueo y premio de superconcentración, canción o cosmético para cada avatar. Eliminar cofres. |
| Cosméticos base | Cambiar nombre y precio de los cosméticos integrados. Los elementos iniciales conservan su condición gratuita. |
| Piezas de tienda | Editar nombres, descripciones y precios de piezas existentes. |
| Concesionaria | Editar el precio final de cada coche existente. |

Las capas cosméticas requieren PNG transparente de 512 × 640 píxeles. Los paquetes se validan con el lector del juego y los cambios se revierten si no son válidos. Las referencias de los paquetes se actualizan automáticamente. Las piezas y coches existentes tienen funcionalidad y modelos programados. Crear nuevos tipos de piezas o vehículos requiere integrar esa funcionalidad en el juego.

El formato **Anime · medio cuerpo** usa una imagen PNG alineada por artículo y permite ropa superior e inferior independientes. Un conjunto completo puede ocupar ambas prendas. Declara automáticamente la familia de pose `relaxed-front`. El formato **Clásico** mantiene los paquetes anteriores con sus capas de color y líneas. No se pueden intercambiar sus coordenadas. Consulta `docs/AVATARES-ANIME-V4.md` y `assets/avatars/v4/registration.json` para preparar nuevas piezas compatibles.

Las canciones conservan su identidad de compra al cambiar el precio. Cambiar el título o el artista genera una identidad nueva según el formato actual del juego.

Las cartas y cosméticos duplicados conservan su ilustración o capas hasta que subas otras. Al eliminar un artículo, se retira su entrada del catálogo. Sus imágenes permanecen disponibles para otras referencias.

## Aplicar y recuperar cambios

Los cambios afectan los recursos del proyecto local. Reinicia el servidor del juego y recarga el navegador después de modificar cofres, cosméticos base, piezas o precios de coches. Para Render, publica los recursos modificados con tu siguiente despliegue.

Cada reemplazo o eliminación guarda la versión anterior en `asset_manager/backups`, con su ruta original. Para restaurarla, copia el archivo de ese respaldo a la misma ruta en el proyecto. El gestor rechaza guardar sobre una versión que haya cambiado desde que abriste el formulario.

El servicio escucha en localhost. Usa `ASSET_MANAGER_PORT` para cambiar el puerto.
