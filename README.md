# Prisma

Visor estático de modelos GLB 2.0, preparado para GitHub Pages. No requiere servidor de aplicación, base de datos ni Node.js. El código del visor es independiente de la aplicación estudiada; utiliza Three.js r160 y sus complementos de código abierto.

## Publicación en GitHub Pages

1. Crea un repositorio en GitHub (por ejemplo `Prisma`).
2. Descomprime este ZIP. Sube **el contenido** de `Prisma` a la raíz del repositorio, incluida la carpeta oculta `.github` y su workflow `workflows/pages.yml`.
3. En Settings → Pages, selecciona GitHub Actions como Source. La rama debe llamarse `main` (si tiene otro nombre, ajusta el workflow).
4. Ejecuta el workflow `Publicar Prisma` desde Actions si no se inicia automáticamente.
5. GitHub mostrará la URL del sitio al finalizar correctamente.

La carpeta `models/` contiene BajoMB09.glb, como modelo inicial. Añade todos los GLB autorizados que quieras a esa carpeta, incluso en subcarpetas. El workflow regenera `models.json` automáticamente antes de cada publicación. GitHub Pages no enumera directorios por sí solo. No necesitas editar el catálogo manualmente.

**Confidencialidad:** un GLB publicado en un sitio público se puede descargar. No publiques planos o geometría de propiedad industrial sin autorización. La aplicación también funciona con GLB locales que nunca se suben al servidor. Si el modelo inicial no debe publicarse, elimina `models/BajoMB09.glb` antes de subir los archivos.

## Uso

### Enlaces directos a modelos publicados

Añade `#NombreDelModelo` a la URL de Prisma (sin la extensión `.glb`). Ejemplos: `https://cemedinan.github.io/Prisma/#BajoMB09_rev1` y `https://cemedinan.github.io/Prisma/#Layout`. Para un modelo ubicado en una subcarpeta, utiliza `#Carpeta/NombreDelModelo`. Al seleccionar un modelo del catálogo, se actualiza la URL; el botón de enlace permite copiarla. Los archivos locales no generan enlaces compartibles. Sin fragmento se mantiene el modelo predeterminado.

- Selecciona un modelo en el catálogo, abre un archivo GLB local o selecciona una carpeta local. El visor lista los archivos GLB de la carpeta seleccionada. La disponibilidad del selector de carpetas depende del navegador.
- El panel derecho muestra los índices reales de glTF (Node, Mesh, Material) y el nombre si existe. Los nodos sin nombre conservan su identificación genérica. Cuando se abre un modelo, los nodos de su escena se hacen visibles por defecto.
- Selecciona una fila o pulsa una superficie del modelo. La geometría seleccionada se resalta en azul claro. El ojo cambia la visibilidad individual. En un árbol jerárquico, ocultar un padre también oculta sus hijos.
- Usa el lápiz de una fila o el campo de nombre del inspector para identificar el nodo. Escribe los nombres que quieras. Si se deja vacío, se retira el atributo name del nodo.
- Pulsa **Guardar GLB**. El navegador permite guardar un archivo si dispone de la API File System Access; en otros navegadores se descarga un archivo `nombre_editado.glb`. Puedes elegir el nombre o sobrescribir una copia local cuando el navegador lo permita. No se cambia automáticamente el archivo alojado en GitHub; debes cargar la nueva versión en `models/` si quieres publicarla.
- El guardado modifica solamente `nodes[i].name` en el JSON. Los índices y referencias, el bloque BIN comprimido, otros bloques GLB y las propiedades visuales originales se conservan. Las selecciones, colores de resaltado y visibilidad temporal no se escriben en el archivo. No se separan sólidos agrupados en una misma malla.
- El archivo BajoMB09.glb incluye una malla vacía en Node 14. Se conserva su ficha e identificación. Se omite únicamente su primitiva en la copia destinada al renderizado, para evitar límites geométricos inválidos. La exportación conserva el archivo fuente, incluida dicha malla.
- El inspector muestra cantidades declaradas de vértices y triángulos; las dimensiones son las de una caja envolvente en coordenadas de mundo, no dimensiones certificadas.

## Prueba local

Si ya tienes Python 3 disponible, abre una terminal en la carpeta del proyecto y ejecuta `python -m http.server 8000` (en Windows también puede funcionar `py -m http.server 8000`). Abre `http://localhost:8000`. No abras index.html directamente desde el explorador: los módulos JavaScript y el catálogo necesitan HTTP. No se requiere configurar PATH si ya puedes ejecutar Python desde tu entorno habitual. Si no tienes Python instalado, GitHub Pages es la alternativa sin instalación local.

Para actualizar localmente el catálogo después de añadir archivos, ejecuta `python scripts/catalog.py`.

## Compatibilidad y pruebas

- Three.js r160, Draco WebAssembly incluidos localmente. Para GLB que utilizan `KHR_texture_basisu` (por ejemplo Drone.glb), el visor carga KTX2Loader y el transcodificador Basis de jsDelivr, por lo que esa función necesita acceso a Internet. La ruta KTX2 no se ha probado en este entorno.
- Se comprobaron la sintaxis JavaScript, la estructura real de BajoMB09.glb y la decodificación Draco de las 34 mallas no vacías (465.647 caras triangulares). La edición de nombres se verificó con Node.js: los datos JSON restantes y el bloque BIN se mantienen intactos.
- La prueba integral de interfaz WebGL no se pudo ejecutar porque el navegador automatizado bloqueó la navegación. Tampoco se ha publicado el repositorio. Probar selección, visibilidad, guardado y carga en un navegador real antes de utilizar el visor en producción.
- Modelos con extensiones glTF adicionales no implementadas (por ejemplo Meshopt) pueden requerir otros decodificadores.
- La información gráfica PBR representa apariencia superficial, no material físico ni propiedades de ingeniería.