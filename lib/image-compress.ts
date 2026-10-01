import {
  isAttachmentMimeType,
  replaceExtension,
  type PendingAttachment,
} from "@/lib/maintenance-attachments";

/**
 * Reduz fotos de celular (3–8 MB) para algo que sobe rápido em 4G e continua
 * legível como nota de serviço: lado maior em 2000px, JPEG 0,8. A foto de
 * perfil usa as opções para sair menor e quadrada (ver lib/avatar.ts).
 *
 * Só roda no navegador (canvas). Sem lib: createImageBitmap decodifica o que o
 * navegador souber abrir — no Safari isso inclui HEIC, que sai daqui como JPEG.
 */

const MAX_DIMENSION = 2000;
const JPEG_QUALITY = 0.8;

export class ImageDecodeError extends Error {
  constructor() {
    super("Não foi possível ler esta imagem. Tente JPG ou PNG.");
    this.name = "ImageDecodeError";
  }
}

type CompressOptions = {
  /** Lado maior da saída, em px. */
  maxDimension?: number;
  /**
   * Recorta o centro num quadrado antes de reduzir. É o que a foto de perfil
   * quer: o círculo do avatar mostra sempre a mesma região, e o arquivo sai
   * menor do que a foto inteira reduzida.
   */
  square?: boolean;
};

export async function compressImage(
  file: File,
  { maxDimension = MAX_DIMENSION, square = false }: CompressOptions = {}
): Promise<PendingAttachment> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageDecodeError();
  }

  const side = Math.min(bitmap.width, bitmap.height);
  const src = square
    ? {
        x: Math.round((bitmap.width - side) / 2),
        y: Math.round((bitmap.height - side) / 2),
        w: side,
        h: side,
      }
    : { x: 0, y: 0, w: bitmap.width, h: bitmap.height };

  const scale = Math.min(1, maxDimension / Math.max(src.w, src.h));
  const width = Math.round(src.w * scale);
  const height = Math.round(src.h * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new ImageDecodeError();
  }
  // PNG com transparência viraria fundo preto no JPEG.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, src.x, src.y, src.w, src.h, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
  );
  if (!blob) throw new ImageDecodeError();

  // Imagem pequena já otimizada pode crescer ao recomprimir: fica a original.
  // Com recorte não: a original não é quadrada.
  if (!square && blob.size >= file.size && isAttachmentMimeType(file.type)) {
    return { blob: file, name: file.name, mimeType: file.type, size: file.size };
  }

  return {
    blob,
    name: replaceExtension(file.name, "jpg"),
    mimeType: "image/jpeg",
    size: blob.size,
  };
}
