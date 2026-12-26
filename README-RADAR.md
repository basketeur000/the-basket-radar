# Basket Radar — bandeja diaria de fichajes

Esta versión añade **Admin → Radar diario de fichajes** al proyecto original. No cambia la configuración de Firebase, las reglas de seguridad ni los endpoints de Vercel.

## Instalación

Haz una copia de tu proyecto. Reemplaza `index.html`, `app.js` y `style.css` y añade el nuevo archivo `radar.js` en la raíz del repositorio. Los demás archivos de la carpeta `api/` y `vercel.json` no han cambiado. Si tu web se despliega desde GitHub/Vercel, sube los cuatro archivos y espera a que termine el despliegue. Mantén las variables de entorno que ya tenías. No hace falta introducir una clave nueva ni abrir permisos de Firestore.

## Uso diario

1. Descarga el archivo JSON de propuestas que recibirás en el chat del radar cuando haya novedades (también puedes copiar y pegar el JSON).
2. Inicia sesión en la web con tu cuenta de administrador. Abre **Admin → Radar diario de fichajes** y pulsa **Cargar JSON diario**.
3. Comprueba fuente, jugador, origen, destino, fecha y contrato. El radar informa si encuentra una coincidencia en la base. Puedes descartar o marcar como ya registrado.
4. Pulsa **Revisar y editar** para abrir el formulario habitual, corregir cualquier dato y pulsar **Aprobar y publicar** (movimientos) o **Aprobar como rumor** (rumores). Solo ese paso explícito cambia la base de datos. Cancelar o descartar no toca jugadores, plantillas, ni rumores públicos.
5. Si Firebase no confirma la subida, la tarjeta queda en **Por sincronizar**. Reintenta la subida sin volver a crear el movimiento. No se inventan salarios.

La bandeja de propuestas y decisiones es local a la cuenta de admin y al navegador. No se sincroniza sola entre dispositivos; conserva los JSON diarios. Los movimientos aprobados sí se guardan por el mecanismo Firebase existente, que conserva las plantillas, la carrera y los salarios.

## Formato de importación

```json
{
  "formato": "basket-radar-transfers-v1",
  "generado": "2026-12-26",
  "propuestas": []
}
```

Cada propuesta incluye `jugador`, `tipo` (Alta, Baja, Traspaso, Cesión, Retorno cesión o Renovación), `origen`, `destino`, `fecha` (AAAA-MM-DD), `estado` (confirmado o rumor), `contrato` (año de fin u opción, si consta), `competicion`, `pais`, `fuente`, `url` (HTTPS), `nota` y `fechaEfectiva` (opcional). Usa una cadena vacía para datos no conocidos. La importación no acepta la copia general de la base de datos; es un esquema deliberadamente independiente.

**Validación:** sintaxis de ambos scripts, importación de datos válidos e inválidos y pruebas integradas con persistencia simulada (deduplicación, cancelación, edición, aprobación oficial/rumor y reintento de sincronización). No se ha conectado al Firestore de producción ni probado visualmente el navegador de tu cuenta.
