# Avatares Estudio

En **Tu licencia**, elige **Mujer** u **Hombre** en el mismo editor. Cada expresión tiene su propia combinación de facciones y color de iris. Los tres tonos conservan la geometría de la base. Al abrir una licencia anterior, el juego selecciona las capas de Estudio más cercanas a su aspecto guardado.

La base femenina tiene 70 piezas iniciales y la masculina, 39. Cada base tiene otras 10 prendas que se compran con monedas en **Tienda → Ropa**. La tienda muestra la colección de la base guardada en la licencia. Las prendas compradas aparecen en el editor de esa base y también se pueden equipar desde la tienda.

## Lienzo y orden

Usa `assets/avatar_lab/female/body_01.png` o `assets/avatar_lab/male/body01.png` como referencia de registro. Diseña sobre **1728 × 2304** o **480 × 640**. Exporta cada capa como PNG RGBA con transparencia y sin recortar los márgenes. El juego usa la versión de **480 × 640** y la centra dentro del retrato de **512 × 640** de la licencia.

| Orden desde el fondo | Capa | Qué debe contener |
| --- | --- | --- |
| 1 | Cuerpo | Cabeza y cuello de la base registrada. El límite inferior del torso queda tapado por la ropa |
| 2 | Ropa | Prenda y cuello, con la abertura de piel transparente |
| 3 | Expresión | Ojos, cejas y boca sobre transparencia, con rubor si corresponde |
| 4 | Accesorio | Gafas o pendientes. La opción «Sin accesorio» omite esta capa |
| 5 | Cabello | Peinado con abertura para el rostro. El flequillo y los mechones tapan las patillas de las gafas o los pendientes cuando pasan por delante |

## Añadir una pieza

1. Abre el laboratorio de avatares, selecciona **Femenina** o **Masculina** y pulsa **Cargar avatar del juego**. Carga tu PNG desde la biblioteca de `assets/avatar_lab` y usa **Sustituir** sobre la capa que corresponda.
2. Alinea la pieza en el lienzo completo, al 100 % y en X = 0, Y = 0. Para ropa, revisa la unión de cuello y hombros. Para cabello y gafas, cambia la expresión y comprueba el contorno de los ojos, el puente y las patillas.
3. Guarda el PNG de la capa aislada en la subcarpeta de la base correspondiente en `assets/avatars/studio`. Añade su identificador y nombre en ambos idiomas a `js/studio-avatar-catalog.mjs` para la base femenina o a `js/studio-male-catalog.mjs` para la masculina. Conserva el identificador después de publicar la pieza, porque los perfiles guardan la selección por identificador.

Los PNG de este catálogo se generaron con ImageGen sobre las referencias del laboratorio. [Prompts de las piezas](PROMPTS-AVATAR-ESTUDIO.md).

## Prendas de tienda

El catálogo de prendas de pago está en `js/studio-shop.mjs`. Sus PNG de juego están a **480 × 640** con transparencia en la carpeta `outfit` de cada base. El editor y el laboratorio usan la capa de cuerpo con brazos completos al montar una prenda femenina sin mangas. Los archivos fuente de la colección femenina están en `assets/avatar_lab/female-boutique`. [Hoja de prendas](estudio-prendas-boutique.jpg) · [Prompts del segundo lote](PROMPTS-AVATAR-ESTUDIO-LOTE-2.md).

## Fondos de licencia

Pulsa el nombre del fondo debajo de tu retrato para abrir la galería. Los 15 paisajes nuevos se guardan en `assets/license-backgrounds` y cada perfil recuerda el que eligió. [Prompts de Estudio masculino y fondos](PROMPTS-ESTUDIO-MASCULINO-Y-FONDOS.md).
