# Himnario Iglesia de Cristo

Aplicación para celular con los cantos y alabanzas que se cantan en la Iglesia de Cristo: **la letra y un audio de
cómo se canta**, para que cada persona que llega al culto los tenga en su teléfono.

**Abrir la app:** https://kikepysql.github.io/himnario/

Es una **PWA** (aplicación web instalable). No pasa por Play Store ni App Store, no pide cuentas ni datos personales,
y después de abrirla una vez **funciona sin internet**.

## Cómo instalarla

1. Abrir el enlace o escanear el QR con la cámara del celular.
2. Instalarla:
   - **Android (Chrome):** menú ⋮ → «Instalar app» o «Agregar a pantalla principal».
   - **iPhone (Safari):** botón Compartir → «Agregar a inicio».
3. Con internet, tocar **«Guardar para escuchar sin internet»** para dejar los audios en el teléfono.

El QR no cambia nunca: guarda solo la dirección, y las actualizaciones llegan solas a cada celular.

## Qué hace

- Buscador por número o por cualquier frase, sin importar las tildes.
- Los cantos se dividen en dos grupos, cada uno con su color. Arriba se elige Todos, Alabanza o Adoración, y se puede combinar con los filtros de audio.

  | Grupo | Qué tiene | Color |
  |---|---|---|
  | Alabanza (239) | Habla de Dios o invita a alabarlo: celebración, testimonio, invitación, lucha y esperanza. Suelen ser los movidos. | dorado |
  | Adoración (123) | Le habla directo a Dios, en tono íntimo o reverente: entrega, súplica, gratitud, la cruz. Suelen ser los lentos. | azul |

- **362 cantos**: los 358 del himnario de diapositivas de la Iglesia de Cristo de Itagüí, más coros sin número.
- Lista de **cantos de hoy** para el culto.
- Pestaña **Dúo y coral**, aparte del himnario, con dos apartados. Dúo: cantos para hombre y mujer (por ahora vacío). Coral: las grabaciones de la coral y, cuando las hay, cada voz por separado (tenor, bajo…) para ensayar la parte propia.
- Pestaña **Escuchar**: reproduce en secuencia todos los audios, los favoritos, los de alabanza, los de adoración o los de dúo y coral, con anterior/siguiente, **aleatorio** y **repetir** (nada, toda la lista o un canto). Muestra la lista de reproducción; se puede saltar a un canto, quitarlo o agregar otro «a continuación» desde su página. Sigue sonando al cambiar de vista (barra fija abajo) y responde a los botones de la pantalla bloqueada.
- **Favoritos** con un corazón; se guardan solo en el celular y tienen su propio filtro.
- Cada canto dice si tiene **audio** o es **solo letra**, y hay filtros para cada caso.
- Algunos cantos traen dos audios: la coral (armonía completa) y la melodía sola grabada en la iglesia.
- Reproductor de audio. Cada audio se guarda en el celular la primera vez que se escucha.
- Las estrofas van numeradas y el coro en cursiva. Las repeticiones se marcan con «×2», y el coro, una vez mostrado,
  se puede desplegar de nuevo con un botón.
- Tamaño de letra ajustable (A− / A+) y modo oscuro.

## Cómo está hecha

Es HTML, CSS y JavaScript puro, sin librerías ni servicios externos. Está alojada gratis en GitHub Pages.

```
index.html            la página
app.css               la apariencia (piel blanca con acentos por tipo de canto)
app.js                buscador, lista, pantalla de cada canto y reproductor
sw.js                 service worker: guarda la app y las letras para usarla sin internet
manifest.webmanifest  nombre, ícono y colores para instalarla
datos/himnos.json     el catálogo de cantos (compartido por todas las congregaciones)
datos/congregacion.json  lo propio de la congregación: su nombre y los cantos de hoy
audios/               un audio .m4a por canto
iconos/               ícono de la app
```

### La lista de reproducción (`lista.js`)

Es una **lista doblemente enlazada circular**: cada nodo apunta al anterior y al siguiente, así que avanzar, retroceder, insertar «a continuación» o quitar cuesta O(1). «Repetir todo» cierra el círculo (la cola apunta a la cabeza). El aleatorio baraja con Fisher–Yates y vuelve a enlazar, por eso «anterior» regresa al canto que de verdad sonó antes. Los favoritos son un `Set` de ids (consulta O(1)) guardado en `localStorage`.

### Formato de un canto (`datos/himnos.json`)

```json
{
  "id": "en-la-cruz",
  "numero": 126,
  "titulo": "En la cruz",
  "categoria": "santa-cena",
  "partes": {
    "e1": ["Me hirió el pecado, fui a Jesús, mostréle mi dolor;", "perdido, errante, vi su luz; bendíjome en su amor."],
    "c":  ["En la cruz, en la cruz, do primero vi la luz, …"]
  },
  "orden": ["e1", "c", "e2", "c"],
  "audio": { "archivo": "audios/en-la-cruz.m4a", "cubre": "Estrofa 1 y coro." }
}
```

- **`id`:** un texto fijo, sin tildes ni espacios. Así cada congregación puede numerar los cantos a su manera.
- **`numero`:** el número del himnario impreso. Para los coros sin número se deja en `null`.
- **`partes`:** cada estrofa (`e1`, `e2`…) y el coro (`c`) se escriben **una sola vez**, línea por línea.
- **`orden`:** cómo se canta. `"c*2"` significa que esa parte se repite dos veces.
- **`borrador: true`:** muestra el aviso «Letra en revisión» mientras no se haya comprobado la letra.
- **`audio` / `audio2`:** grabación principal y una segunda opcional; `fuente` es la etiqueta que se muestra.
- **`voces`:** lista de `{ "voz": "Tenor", "archivo": "audios/…" }`, una por cuerda de la coral.
- **`coral: true`:** el canto aparece en el apartado Coral de la pestaña Dúo y coral.
- **`duo: true`:** el canto aparece en el apartado Dúo. Se marca en `herramientas/curados.json`.
- En la letra, lo que está entre barras `/ … /` se repite, como en las diapositivas.

`datos/himnos.json` no se edita a mano: lo genera `herramientas/construir_datos.py` (fuera de este repositorio) a partir del PDF y de una lista de cantos revisados a mano.

### Agregar o cambiar un canto

1. Convertir el audio a AAC mono de 64 kbps. El comando recorta los silencios y empareja el volumen:
   ```
   ffmpeg -i original.m4a -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11" -ac 1 -c:a aac -b:a 64k -movflags +faststart audios/<id>.m4a
   ```
2. Agregar el canto en `datos/himnos.json` y, si va en el culto, su `id` en `datos/congregacion.json` → `hoy`.
3. **Subir la versión en `sw.js`** (`himnario-app-v1` → `v2`…), para que los celulares sepan que hay algo nuevo.
4. Hacer commit y push a `main`. GitHub Pages publica en uno o dos minutos.

## Seguridad y privacidad

- No pide ni guarda datos personales. En el celular solo se recuerdan el tamaño de letra y el tema.
- No carga código de otros sitios. Una política de seguridad de contenido (CSP) solo permite lo que viene de este
  mismo dominio.
- Toda la letra se muestra como texto, nunca se interpreta como código.
- No es un APK: nunca hay que instalar archivos ni activar «fuentes desconocidas». Si a alguien le llega un
  «himnario» que pida eso, es falso.

## Planes

- Más cantos del himnario, con su audio.
- Completar las voces que faltan (soprano y contralto) y más audios.
- Una dirección por congregación, compartiendo el mismo catálogo.
- Aviso de «hay cantos nuevos» al abrir la app.

---

Los audios los grabaron los mismos hermanos de la congregación.
