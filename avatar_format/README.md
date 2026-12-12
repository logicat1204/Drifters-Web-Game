# Cómo dibujar cosméticos para R-Dream

Estas plantillas corresponden al editor **Clásico V2** que usa el juego. Cada pieza se dibuja sobre una de las dos bases y el juego la compone con la piel, el pelo, la ropa y la expresión elegidos por el jugador.

## Qué hay en esta carpeta

| Archivo o carpeta | Para qué sirve |
| --- | --- |
| [`lienzo-512x640.png`](lienzo-512x640.png) | Lienzo vacío y transparente para empezar una pieza. |
| [`plantillas/male/`](plantillas/male/) y [`plantillas/female/`](plantillas/female/) | Retrato de referencia, piel, líneas y guías para dibujar sobre la base elegida. |
| `referencias/` dentro de cada base | Capas reales del juego para comparar ropa, cabello, ojos, labios, maquillaje y accesorios. |
| [`ejemplo-paquete/`](ejemplo-paquete/) | Paquete funcional con un rubor y unas gafas de muestra, sus fichas y el manifiesto. |

Los dos rigs usan la misma resolución y tienen proporciones distintas. Usa la plantilla `male` con `portrait-v2-male` y la plantilla `female` con `portrait-v2-female`. Si quieres vender una pieza para ambas bases, dibuja y publica las dos variantes por separado.

## Lienzo y exportación

- Exporta cada capa en **PNG RGBA de 8 bits**, con transparencia, sin entrelazado y con lienzo **512 × 640 píxeles**. Evita la exportación con paleta indexada y los formatos JPG o SVG. Cada archivo admite hasta 2,5 MB.
- El origen es la esquina superior izquierda. Conserva el lienzo completo y el origen `(0, 0)` al exportar. Una imagen pequeña de gafas sigue ocupando un PNG de 512 × 640, con alfa cero en el resto del lienzo.
- Puedes usar Krita, GIMP, Photoshop o cualquier editor de capas. Abre el lienzo e importa `retrato-referencia.png`, `base-piel.png`, `base-lineas.png` o `guias.png` como capas auxiliares. Dibuja la pieza en capas nuevas y oculta todas las referencias antes de exportar.
- Prueba los bordes sobre fondos claros y oscuros. Revisa la pieza con distintos tonos de piel y peinados. Comprueba también cómo se lee en la licencia pequeña del menú.

| Base | Cara | Cuello | Hombros |
| --- | --- | --- | --- |
| `male` | `256, 224` | `256, 365` | `140, 392` y `372, 392` |
| `female` | `256, 220` | `256, 373` | `176, 394` y `336, 394` |

## Qué capas preparar por categoría

| Categoría | `slot` | PNG necesarios | Qué dibujar |
| --- | --- | --- | --- |
| Maquillaje | `makeup` | `image.png` | Solo rubor, delineado, brillo o pintura facial. Usa alfa parcial para que se vea la piel debajo. Aplica el color directamente en la imagen. |
| Accesorio | `accessory` | `image.png` | Gafas, pendientes, diadema o gorra alineados con la cara, las orejas o el cabello. Puedes usar alfa parcial en los cristales. |
| Ropa | `outfit` | `color.png`, `lines.png` | Dibuja la prenda sobre cuello, hombros y torso. Usa `color` para la silueta que recibe el tinte elegido y `lines` para costuras, contornos, luces, emblemas y detalles con color fijo. |
| Cabello | `hair` | `back.png`, `color.png`, `lines.png` | `back` queda detrás de la cara y el cuerpo. `color` contiene el pelo delantero que recibe el tinte. `lines` añade contornos, sombras y reflejos fijos. Deja el rostro despejado donde corresponda. |
| Ojos y cejas | `eyes` | `image.png` | Dibuja los dos ojos y, si el diseño lo necesita, las cejas. Conserva la separación y la altura de la referencia. |
| Labios | `mouth` | `image.png` | Dibuja los labios y el gesto dentro de la zona de la boca. |

El compositor coloca el cabello trasero, la piel y sus líneas, la ropa, los ojos y labios, el cabello delantero, los accesorios y el maquillaje, en ese orden. En `back` y `color` importa la forma que recorta el alfa, porque esas capas reciben el tinte de la paleta. Coloca sombras y detalles permanentes en `lines`. El editor activo encuadra el torso y admite las categorías de esta tabla. Los pantalones, los zapatos, el formato Anime V4 y las piezas 3D quedan fuera de este formato.

## Publicar la pieza en la tienda

1. Desde la raíz del proyecto, ejecuta `node asset_manager/server.mjs` y abre [el Gestor de contenido](http://127.0.0.1:4176).
2. Crea un cosmético y elige **Clásico · inventario anterior** en **Formato del avatar**. Selecciona la base y la categoría, carga sus PNG y asigna un nombre, precio entero y rareza. Mantén la opción de venta habilitada si quieres que aparezca en la tienda.
3. Abre el juego y revisa **Tienda → Miscelánea**. Elige la base correspondiente y abre la categoría de la pieza. La miniatura y la vista de licencia permiten comprobar posición, recorte y combinación con otros cosméticos antes de distribuirla.
4. Conserva la carpeta publicada en `assets/shop/packs/` y vuelve a generar el portable para incluirla en una versión distribuible.

### Publicación manual con JSON

Copia `ejemplo-paquete` a `assets/shop/packs/mi-paquete/` para probar su estructura. Cada ruta de `pack.json` apunta al archivo `item.json` de una pieza. Las rutas de `layers` se escriben con `/` y se resuelven desde el `item.json`.

```json
{
  "id": "female.makeup.rubor-cobre",
  "base": "female",
  "slot": "makeup",
  "rig": "portrait-v2-female",
  "name": "Rubor cobre",
  "price": 160,
  "rarity": "rare",
  "layers": { "image": "image.png" }
}
```

Para ropa usa `"layers": { "color": "color.png", "lines": "lines.png" }`. Para cabello añade `"back": "back.png"` al mismo objeto. Usa un ID único del tipo `base.slot.clave` con letras minúsculas, dígitos o guiones en la clave. Mantén ese ID al actualizar una pieza publicada para conservar las compras de los jugadores. Las rarezas de tienda son `common`, `rare` y `legendary`. Opcionalmente, puedes declarar un PNG o WebP de vista previa con `"preview": "preview.webp"`.

Si el juego omite un paquete, revisa la consola al arrancar. El cargador valida todo el paquete y muestra el motivo del rechazo si encuentra una capa inválida, una ruta incorrecta o un ID duplicado.
