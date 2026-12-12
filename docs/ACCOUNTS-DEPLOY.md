# Cuentas, datos y despliegue

## Entorno

Usar **Node.js 24 LTS**. El servidor utiliza `node:sqlite` y `DatabaseSync`, sin módulos nativos de SQLite que haya que compilar. Node puede mostrar el aviso de SQLite experimental de esa versión; no impide ejecutar el juego.

La base se crea automáticamente al primer arranque. La prioridad de rutas es `DB_PATH`, después `DATA_DIR/touge.sqlite`, y por defecto `data/touge.sqlite`. `server/migrations/001-accounts.sql` crea el esquema inicial; `002-avatar-rigs.sql` actualiza los avatares a v2; `003-campaign-economy.sql` añade campaña y economía; `004-vehicle-garage.sql` añade preparaciones, y `005-music.sql` incorpora canciones compradas y eleva a `PRAGMA user_version=5`. La segunda migración convierte los avatares anteriores y concede los catálogos separados de hombre y mujer dentro de una transacción, conservando cuentas, fotos y récords. Se usan claves foráneas, WAL y consultas parametrizadas. Una base con versión posterior se rechaza sin modificarla. Las siguientes versiones deben introducir migraciones ordenadas antes de modificar tablas existentes.

Git conserva el código, las fuentes SVG, PNG, catálogo y configuración. Se excluyen `data/`, `.env`, `*.sqlite`, WAL/SHM y copias `.db`. No incorporar una base real al repositorio: contiene identidades, hashes de contraseña, sesiones, fotos y partidas. Un clon nuevo empieza sin usuarios.

## Cuentas y sesiones

- Usuarios únicos de 3–24 letras ASCII y números. La unicidad no distingue mayúsculas: `TakumiFX24` y `takumifx24` son el mismo identificador. El nombre visible se guarda por separado y puede cambiar sin alterar el usuario.
- Contraseñas de al menos ocho caracteres, derivadas con scrypt, sal aleatoria por cuenta y comparación constante del hash. Nunca se devuelven hashes, sales o contraseñas al navegador.
- Cookie de sesión aleatoria HttpOnly y SameSite=Lax, con caducidad de treinta días. Solo se almacena un hash del token en SQLite. Con `PUBLIC_URL` HTTPS se marca también Secure. Cerrar sesión invalida el token y desconecta las partidas de ese piloto.
- Las operaciones que escriben datos validan origen y el token CSRF de la sesión. Registro, login, disponibilidad, subidas y guardado de partidas tienen límites de frecuencia. WebSocket valida origen, sesión y perfil completo antes de admitir una conexión.
- Al primer registro es obligatorio confirmar nombre y elegir foto o avatar. Una licencia nueva recibe un coche al elegir entre AE86, RX-7 y Skyline GT-R. La tienda vende los demás. Las cuentas que ya tenían coches conservan su inventario. La cuenta guarda el coche predeterminado y la etapa de Arcade. Los ajustes de cámara, audio, transmisión y controles se guardan en el navegador.

Las fotos se reducen en el navegador a 512 × 640, y el servidor admite PNG, JPEG y WebP de hasta 500 KB y 2048 × 2048, con validación de cabeceras y dimensiones. No se admite SVG subido por el usuario. Los retratos son visibles en el juego a quienes vean al piloto en una sala o clasificación. El avatar por piezas y el modo foto se conservan por separado.

## Puntuaciones y récords

`runs` relaciona cada resultado con el ID inmutable del usuario, curso, coche, modalidad, transmisión, hora, asfalto y versión de física. Los puntos se acumulan como estadísticas de conducción, sin convertirlos aún en moneda. Los mejores tiempos y la clasificación usan consultas sobre resultados completados, con una sola mejor marca por piloto. Las partidas abandonadas no entran como tiempos de meta.

En individual, `/api/runs/start` emite un intento ligado al usuario y la configuración. El cliente registra controles compactados a 120 Hz, incluyendo marchas, faros, concentración y recuperación. `/api/runs/finish` reproduce el descenso con la simulación del servidor, limita tamaño/duración, verifica que termine y contrasta su duración con el reloj. Deriva tiempo y puntos de la simulación: no acepta el tiempo declarado por el cliente. Los envíos repetidos de un resultado son idempotentes. La pausa no añade ticks de juego y el tiempo real de la pausa no invalida un descenso. Reiniciar el servidor invalida los intentos individuales todavía sin guardar; los resultados confirmados ya están en SQLite.

En online, el proceso ya es autoritativo: guarda la llegada de cada piloto inmediatamente, incluso si luego se desconecta, y registra el cierre o retirada del resto. Individual y online tienen clasificaciones separadas por sus distintas salidas; también se separan seco/mojado, noche/amanecer y AT/MT. Se puede filtrar por coche o consultar todos. Las marcas antiguas del almacenamiento local anónimo no se atribuyen automáticamente a ninguna cuenta.

La reproducción valida resultados físicamente posibles; no es una protección contra automatización de controles. No hay importación de marcas externas ni endpoint que permita asignar saldo o puntos directamente.

## Salas públicas y privadas

La API de listado solo devuelve salas públicas abiertas y con menos de cuatro jugadores. No muestra privadas, carreras iniciadas ni salas llenas. Entrar valida de nuevo cupo y estado, aunque el listado mostrado haya quedado desactualizado. Los enlaces conservan el formato `/?room=CODIGO`.

Una cuenta autenticada ocupa un solo puesto en las salas. En las salas casuales, el portable usa el nombre, el coche y la preparación de SQLite. Ranked usa la preparación verificada en el servidor si la cuenta ya tiene licencia online. Si la cuenta solo tiene licencia local, Ranked usa su coche inicial de serie. El coche queda fijado al salir. Antes de marcar listo, cambiarlo en Garaje guarda la preferencia y actualiza la sala. Solo el anfitrión configura, inicia y abre revancha. Las salas se cierran al reiniciar el servidor.

## Servidor online

Ejecuta una instancia Node persistente con `npm ci --omit=dev --ignore-scripts` y `npm start`. Configura `NODE_ENV=production`, `PORT` y `PUBLIC_URL` con el origen HTTPS público. Si terminas TLS en un proxy, reenvía HTTP y las conexiones WebSocket de `/online` a la misma instancia. La ruta de salud es `/api/health`.

Conecta el servidor a Atlas con `DB_BACKEND=mongodb` y su propia credencial. Usa la misma base de Atlas del despliegue anterior para conservar las cuentas y sus respaldos. El portable conserva SQLite para el perfil del jugador y se conecta al dominio público para las salas y el respaldo. Las salas viven en memoria de una sola instancia.

Escribe el origen del servidor en `servidor-online.json`, junto a `R-Dream.exe`. Por ejemplo, `{"url":"https://online.tu-dominio.com"}`. Con la URL vacía, el portable puede jugar y guardar en SQLite.

## Copias de seguridad

Copiar un archivo SQLite mientras está abierto en WAL puede omitir transacciones recientes. Usar la API de copia de SQLite (`Store.backup()` / `node:sqlite.backup`) o detener el servidor antes de copiar la base y conservar su estado completo. Guardar copias fuera del disco de la instancia. Las instantáneas de infraestructura no sustituyen una copia consistente de la base. No guardar las copias en Git.

## Pruebas

`npm test` utiliza bases temporales o en memoria: no escribe usuarios de prueba en la base del juego. Comprueba contraseñas, sesiones, unicidad concurrente, persistencia, permisos, fotos, catálogos separados de avatares, rechazo de piezas incompatibles y migración v1 → v2, replays, separación de récords y salas autenticadas. `npm run check` comprueba la sintaxis.

Para la prueba de navegador: `npm ci`, `npx playwright install chromium` y `npm run test:ui`. Alternativamente definir `BROWSER_EXECUTABLE` con un Chromium/Edge existente. `PLAYWRIGHT_MODULE` permite emplear un paquete proporcionado por el entorno. La prueba levanta un servidor efímero con SQLite en memoria y crea cuentas desechables; deja capturas en `screenshots/` y cierra sus conexiones al terminar.

## Fuentes oficiales

- [Node.js 24: SQLite](https://nodejs.org/download/release/v24.14.0/docs/api/sqlite.html).


## Actualización: campaña, colección y especialidades

El sistema incluye 24 duelos, tres especialidades desbloqueables, monedas verificadas, mejoras, música y cosméticos comprables. SQLite está en **v7**, con lectura de prólogos y epílogos por usuario; el avatar conserva sus dos rigs v2. El arranque migra sin borrar cuentas, sesiones, inventario, monedas o récords. Los paquetes se distribuyen como archivos en `assets/shop/packs/` y los cómics de campaña en `campaign_files/<campaña>/_chapter/`: incluirlos en Git/despliegue; no son el disco mutable de SQLite. Consulta [formatos y operación](AUDIO-LLUVIA-PAQUETES-CAMPANAS.md) y conserva el respaldo antes de desplegar.
