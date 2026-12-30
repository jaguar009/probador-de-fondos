# Agregar vistas de perfil a FondoClub

**Este repositorio es público.** Nunca subas un fondo original, una carpeta de trabajo ni un ZIP de la colección. Quitar un archivo después de subirlo puede dejarlo en el historial de Git.

1. En el equipo de diseño abre **Preparar vistas.cmd**. Elige una categoría y tus JPG, PNG o WebP originales. El programa prepara una copia del recorte de perfil de 776 × 240 con la marca integrada y te muestra la carpeta de salida.
2. Abre [las categorías de FondoClub](https://github.com/jaguar009/probador-de-fondos/tree/main/public/catalogo/nuevos). Elige la categoría correspondiente y usa **Add file → Upload files**. Sube únicamente los WebP protegidos que generó el preparador.
3. Confirma los cambios en `main`. Tras [la publicación de Pages](https://github.com/jaguar009/probador-de-fondos/actions/workflows/pages.yml), visita [el catálogo](https://jaguar009.github.io/probador-de-fondos/catalogo/) y revisa ambas vistas.

Para fondos de estilo retro, usa la carpeta [Retro](https://github.com/jaguar009/probador-de-fondos/tree/main/public/catalogo/nuevos/Retro). Puedes comprobarlos en el [filtro Retro del catálogo](https://jaguar009.github.io/probador-de-fondos/catalogo/?categoria=Retro).

El archivo `Anime/luna-azul.webp` se mostrará como **Luna azul** en **Novedades**. Puedes añadir un nivel de subcarpeta para crear una colección.

Cada publicación actualiza automáticamente la lista de fondos que admiten likes. Los fondos nuevos comienzan con cero votos. Puedes renombrar un WebP o cambiarlo de categoría sin perder votos ni alterar su fecha de alta. Si cambias el contenido del archivo, se genera un identificador nuevo.

La publicación valida las dimensiones y el identificador de las vistas nuevas. La validación se ejecuta después del envío a GitHub y solo controla qué archivos pasan a Pages. Comprueba siempre el recorte antes de subirlo. Se pueden copiar las previsualizaciones públicas.
