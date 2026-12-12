# Producción de modelos propios

31 de octubre de 2026.

## Mirador del menú

El mirador muestra el coche seleccionado. Al volver al menú cambia la decoración y puede amanecer despejado, nublado o con lluvia.

## Modelos de carrera propios

Validación final de esta entrega: **182 pruebas aprobadas**, comprobación de sintaxis y flujo del menú. El flujo adicional de rendimiento de carrera a 1920 × 1080 obtuvo aproximadamente 60 FPS, 16,67 ms por imagen, P95 de 16,8 ms y resolución al 100 % en este equipo; también verificó seis configuraciones de retrovisor sin lecturas de GPU durante su dibujo.

Acabado elegido: **semirrealista estilizado**, con silueta y proporciones reconocibles, superficies limpias y detalles selectivos. La calidad debe funcionar desde la cámara de carrera, no solamente en una vista de estudio.

Puedo recopilar referencias de fabricantes y fotografías del vehículo real, contrastando frontal, lateral, trasera y tres cuartos. El catálogo y la lista de pilotos del proyecto determinan las carrocerías necesarias. El usuario no necesita reunir imágenes de todos los coches. Para una preparación especial que no quede definida en el catálogo, será útil indicar versión, año, etapa del anime o kit concreto, y aportar una imagen si quiere una modificación muy específica.

Referencias oficiales iniciales consultadas:

| Familia | Referencia | Utilidad |
| --- | --- | --- |
| AE86 Sprinter Trueno | [Historia y ficha de Toyota](https://www.toyota-global.com/company/history_of_toyota/75years/vehicle_lineage/car/id60009032/) | Diferenciar dos y tres puertas; medidas y proporciones de fábrica. |
| RX-7 FD | [Galería histórica de Mazda](https://www2.mazda.com/en/100th/cars/detail_025_rx7.html) | Silueta y detalles de la tercera generación. |
| Skyline GT-R BNR32 | [Nissan Heritage Collection](https://www.nissan-global.com/EN/HERITAGE_COLLECTION/skyline_gt-r_1989.html) | Fotografías y dimensiones de la carrocería. |

Estas referencias no autorizan reutilizar texturas o geometría ajenas. Se construirá una malla y unas texturas propias a partir de la observación de las formas. Las partes que no se vean deberán contrastarse con más vistas o resolverse de forma aproximada.

Orden propuesto:

1. Primer prototipo: **AE86 Trueno de tres puertas**, base común y preparación Project D separada para capó, ruedas y detalles.
2. Modelar en Blender carrocería, ruedas con pivotes, cristales, faros escamoteables y puntos de montaje del garaje. UV y texturas originales.
3. Presupuesto inicial: 10.000–20.000 triángulos cerca, LOD de 2.000–5.000 lejos y texturas hasta 2K. Ajustarlo con mediciones, sin prometer FPS por el número de polígonos.
4. Preparar una importación para vehículos móviles que conserve piezas y materiales. La ruta estática del menú no resuelve dirección, giro de ruedas ni animación de faros.
5. Validar pintura, luces, ruedas, personalización y lectura de silueta en carrera. Medir cuatro coches simultáneos y retrovisor antes de extender la producción al resto del catálogo.

La primera etapa de modelos propios incluye la familia AE86 en carrera y garaje. Consulta `MODELOS-CARRERA-AE86.md`.
