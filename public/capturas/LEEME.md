# Capturas de referencia

Pongan aquí las imágenes que muestran cómo se ve cada página oficial.
Tómenlas desde el celular (formato vertical) y **tapen RUT, nombre y correo** antes de guardarlas.

| Archivo | Qué debe mostrar | Paso |
|---|---|---|
| `recuperar-1.png` | claveunica.gob.cl/restaurar recién abierta | Recuperar · paso 1 |
| `recuperar-2.png` | Recuadro del RUT y la casilla «No soy un robot» | Recuperar · paso 2 |
| `recuperar-3.png` | Opciones para recibir el código (correo marcado) | Recuperar · paso 3 |
| `sacar-1.png` | Registro Civil con «Obtener ClaveÚnica» / «Iniciar trámite» | Sacar · paso 1 |
| `sacar-2.png` | Formulario: RUN, número de documento, correo, celular | Sacar · paso 2 |
| `sacar-3.png` | Calendario para agendar la videollamada | Sacar · paso 3 |
| `activar-1.png` | claveunica.gob.cl/activar | Sacar · paso 7 |

- Mientras falten, en `npm run dev` se ve un recuadro «Falta la captura»; en la versión publicada simplemente no se muestra nada.
- Si cambian el nombre de un archivo, cámbienlo también en `public/flows/*.json` (campo `imagen`).
- Si una página oficial usa otro nombre de botón, corrijan el texto del paso en el JSON (`texto` y `pista`).
