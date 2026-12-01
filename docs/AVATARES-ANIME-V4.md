# Avatares anime de medio cuerpo

Solicitud del 1 de diciembre de 2026. Dirección artística en `assets/avatars/v4-concept/direccion-anime.png`. Implementado: compositor de capas anime, editor visual de licencia, ropa superior e inferior, poses compatibles, validación, persistencia y publicación desde `asset_manager`.

## Uso en el juego

Las cuentas nuevas comienzan con el formato anime. Al abrir una licencia anterior sin formato explícito, el editor prepara una propuesta anime con las selecciones compatibles. Al guardar se actualiza el retrato. El selector «Clásico · inventario anterior» conserva el acceso a los cosméticos hechos para el rig previo; sus PNG no se superponen a una base anime de coordenadas distintas. Las compras conservan sus identificadores e inventarios.

Las categorías Superior e Inferior se editan por separado. Jeans, cargo y las otras prendas inferiores iniciales son gratuitas también para los pilotos existentes. Un mono de piloto o un vestido ocupa ambas prendas; cambiar a una chaqueta recupera la selección inferior anterior. Los artículos de pago siguen requiriendo su compra.

Las tres poses iniciales —Serena, Segura y Relajada— mantienen hombros y brazos; cambian sutilmente la inclinación de todo el grupo de cabeza, ojos, boca, maquillaje y pelo. No incluyen brazos cruzados ni manos ante el rostro.

## Recursos de producción y ampliación

- `assets/avatars/v4/source/`: maestros originales generados y `prompts.json` con las especificaciones enviadas a la herramienta integrada de imágenes. No se descargan al jugar.
- `assets/avatars/v4/layers/male/` y `female/`: 46 PNG transparentes de producción, con lienzo 512 × 640. Se conservan sombras, reflejos y contornos.
- `assets/avatars/v4/registration.json`: anclajes y familia de pose.
- `scripts/export-anime-avatars.mjs`: exportación reproducible; recorta atlas, escala y registra capas. Ejecutar `node scripts/export-anime-avatars.mjs` tras modificar deliberadamente los maestros. Los recortes de cada atlas están registrados explícitamente: no se presume que la generación produce celdas perfectamente iguales.
- `js/avatar-editor.js`: miniaturas, pestañas, selección, paletas y poses.
- `tests/anime-avatars.test.mjs`: composición, seguridad, separación de rigs, prendas completas y persistencia.
- `tests/anime-avatar-flow.mjs`: comprobación de interfaz de escritorio y móvil con base de datos en memoria.

En el gestor, crear Cosmético → Formato «Anime · medio cuerpo», elegir base y categoría y subir un PNG transparente de **512 × 640**, ya alineado con el rig correspondiente. La imagen usa el lienzo completo; no se ajusta automáticamente al tamaño de su contenido. Es conveniente comparar con la capa nativa equivalente sobre fondos claro y oscuro. Para maquillaje se dibuja únicamente el detalle sobre transparencia. Para una prenda completa, activar «ocupa superior e inferior». El gestor asigna ID, manifiesto y rutas, valida la imagen y conserva respaldos.

Formato de un artículo nuevo, guardado bajo `assets/shop/packs/<paquete>/<articulo>/item.json` y declarado en el `pack.json` habitual:

```json
{
  "id": "female.bottom.night-jeans",
  "base": "female",
  "slot": "bottom",
  "rig": "portrait-v4-female",
  "poseFamily": "relaxed-front",
  "name": "Jeans nocturnos",
  "price": 300,
  "rarity": "rare",
  "layers": { "image": "image.png" }
}
```

Ranuras: `hair`, `eyes`, `mouth`, `outfit`, `bottom`, `makeup`, `accessory`. Para `outfit` se puede añadir `"occupiesBottom": true`. El rig masculino es `portrait-v4-male`. Los PNG y el catálogo se validan en el servidor; mezclar rigs o usar una pose no compatible se rechaza.

El juego sigue consumiendo un retrato ya compuesto mediante su URL de perfil. No añade modelos 3D ni composición por fotograma a la carrera. Los PNG se guardan en caché en el servidor; las miniaturas del editor se solicitan bajo demanda.

## Dirección visual

Personajes adultos originales con acabado anime dibujado, líneas finas, ojos detallados, labios definidos y sombras de color suaves. Encuadre desde el cabello hasta la cintura. Dos bases iniciales, masculina y femenina, con coordenadas y proporciones propias. La muestra explora una expresión serena y otra más sonriente por base.

## Compatibilidad entre poses y ropa

Cada base debe conservar la silueta del torso, cintura, hombros y brazos en sus poses compatibles. Las variaciones iniciales se concentran en una inclinación pequeña de la cabeza y la expresión. La cabeza completa, con ojos, boca, maquillaje y pelo, comparte una transformación alrededor del cuello. Hay que comprobar que la unión del cuello quede cubierta correctamente y que el pelo largo se separe detrás y delante del torso.

Las poses con manos en la cintura, brazos cruzados o mano delante del rostro necesitan variantes de mangas, brazos y oclusión. Se incorporarán como familias de pose con ropa compatible explícita. Una misma imagen de ropa no puede cubrir esas siluetas diferentes con precisión.

## Composición implementada

| Capa | Uso |
| --- | --- |
| Cuerpo | Piel de torso y brazos; máscaras de mangas y prendas para evitar ropa base visible. |
| Cabeza | Rostro, orejas, nariz y cuello, sin ojos ni labios integrados. |
| Ropa inferior | Jeans, cargo, falda o shorts/chinos según base. |
| Ropa superior | Chaqueta, hoodie, prenda básica o conjunto completo. |
| Ojos y cejas | Tres conjuntos iniciales por base. |
| Labios | Tres expresiones por base. |
| Maquillaje | Detalle independiente sobre ojos/labios, bajo el cabello. |
| Cabello | Cuatro peinados por base, con hueco de rostro transparente. |
| Accesorios | Gafas y pendientes alineados con el grupo de cabeza. |

Cada capa usa el lienzo 512 × 640. El recoloreado anime usa matrices que conservan la variación de luz y las sombras del original. La prenda básica tiene su propia máscara de color para no adoptar el tono de piel. Las matrices y las transformaciones se construyen exclusivamente a partir de paletas y poses validadas.

Los artículos externos de ropa pueden declarar `sleeves`: `long`, `short` o `sleeveless`. El gestor ofrece el selector de mangas y registra su valor; el compositor elige la máscara de brazos correspondiente. La ropa debe respetar la silueta y los anclajes del rig, incluso cuando una manga cubre el cuerpo.

Los recursos clásicos siguen usando su compositor anterior y sus capas de color/líneas. El registro y la familia de pose de un paquete anime se validan antes de publicar. Las nuevas opciones del perfil se guardan como campos de su JSON, de igual forma en SQLite y MongoDB, sin cambiar tablas ni colecciones.

## Generación de la muestra

Generada con la herramienta integrada de imágenes. Prompt utilizado, en inglés para conservar exactamente la especificación enviada.

> Use case: stylized-concept. Create one polished art-direction concept sheet for original adult anime player avatars in a Japanese mountain racing game. This is a proposal for a modular 2D waist-up avatar system. Landscape sheet with four equally sized portrait panels, on a muted warm gray studio backdrop, no scenery. First two panels show the SAME original adult woman (age 25) in two very subtly different relaxed poses. Last two show the SAME original adult man (age 26) in two subtle relaxed poses. Each character visible from top of hair through waistband, lots of head detail, heads at same position and scale. Both are attractive expressive modern anime, elegant thin ink contours, beautiful detailed eyes with iris highlights, delicately shaped lips, clean cel shaded skin with gentle blush and subtle gradient accents, carefully drawn hair strands with satin highlights, stylish yet practical street racing clothes. Woman has dark charcoal medium length layered hair, hazel gray eyes, fitted opaque cream crew neck tee beneath an open charcoal cropped motorsport jacket, high-waisted dark jeans, adult proportions. Man has dark subtly spiked layered hair, blue gray eyes, charcoal tee beneath open slate racer jacket, dark jeans. Restrained sage and warm copper trim. Poses keep head frontal, same shoulders and arm silhouettes with arms relaxed at sides, tiny difference only head tilt and facial expression, designed to reuse clothing across poses. No hands touching the face, no crossing arms, no exaggerated torso twisting. Professional original anime visual novel character sprites at high quality, with genuine anatomy and attractive individual faces. Choose a refined hand-drawn anime finish with dimensional shading, comparable polish to contemporary anime avatar art. No 3D plastic look. No text, numbers, logos or watermarks. Full opaque clothing, clear adult characters. All four panels evenly composed, no cropped hair or missing waist.
