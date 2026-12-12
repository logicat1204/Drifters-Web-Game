# Migrar a MongoDB Atlas

## Servidor online

El servidor Node mantiene las sesiones, las salas y los resultados verificados. Atlas almacena los datos online y los respaldos privados de la campaña. El portable conserva SQLite en el equipo del jugador.

En el servidor, configura `DB_BACKEND=mongodb`, `MONGODB_DB`, `MONGODB_URI` y `PUBLIC_URL`. Agrega a Network Access de Atlas la IP de salida de ese servidor. Para empezar con una base vacía, inicia el servicio con `npm start`. Configura en el portable el mismo origen HTTPS en `servidor-online.json`.

## Preparar la conexión

1. En Atlas, abre **Connect → Drivers** y elige **Node.js**. Crea un usuario de base de datos con permiso `readWrite` sobre una base nueva dedicada al juego y añade tu IP a la lista de acceso de Atlas. [Conexión desde el controlador Node.js](https://www.mongodb.com/docs/drivers/node/current/connect/connection-targets/).
2. En el `.env` de la raíz, pega la URI completa de Atlas en `MONGODB_URI`, entre comillas dobles. Sustituye los marcadores de credenciales. Si el usuario o la contraseña contienen caracteres reservados como `@`, `#` o `%`, aplica codificación URL a esos componentes. El `.env` está excluido de Git. Puedes recrearlo con `.env.example`. [Configuración de la URI](https://www.mongodb.com/docs/drivers/node/current/connect/connection-troubleshooting/).
3. Define `MONGODB_DB` con el nombre de esa base, por ejemplo `touge_after_hours`. Conserva `DB_BACKEND=sqlite` durante la preparación.

## Importar y activar

Desde la raíz del proyecto con Node.js 24 y las dependencias instaladas, verifica la conexión y el contenido de la SQLite por separado.

```powershell
npm run db:migrate -- --check
npm run db:migrate -- --dry-run
```

El segundo comando solo lee la SQLite y muestra conteos. Toma la ruta de `DB_PATH`, `DATA_DIR` o `data/touge.sqlite`. Para usar una copia explícita, añade `--source "ruta/a/touge.sqlite"` a los comandos `--dry-run` y `--apply`. Admite los esquemas SQLite v6 a v8.

Si `--check` falla, el mensaje distingue la resolución DNS, la autenticación, los permisos y la conexión TLS. Para una falla DNS con `mongodb+srv://`, desactiva **SRV Connection String** en el diálogo de Atlas y copia la URI estándar completa que genera. Para un problema de conexión desde tu PC, revisa **Network Access** y agrega tu IP pública actual. [Diagnóstico de conexiones a Atlas](https://www.mongodb.com/docs/atlas/troubleshoot-connection/).

Detén el servidor de origen antes de la importación y conserva una copia consistente de su SQLite. Usa `--source` si la copia está fuera de la ruta predeterminada.

```powershell
npm run db:migrate -- --apply
```

El importador conserva IDs, contraseñas con su hash y salt, sesiones vigentes, perfiles y retratos, coches, mejoras, inventario, música, progreso, monedas, historial de movimientos y récords. Lee SQLite sin modificarla y usa una transacción para importar a Atlas. Rechaza destinos con datos del juego o una importación previa.

Después de importar, cambia `DB_BACKEND=mongodb` y reinicia el servidor. El arranque comprueba que la importación esté registrada. Comprueba que puedes entrar con una cuenta existente y ver su garaje y récords. Para entornos local y de producción independientes, usa bases distintas en Atlas.
