import {
  isAttachmentMimeType,
  replaceExtension,
  type PendingAttachment,
} from "@/lib/maintenance-attachments";

/**
 * Reduz fotos de celular (3–8 MB) para algo que sobe rápido em 4G e continua
 * legível como nota de serviço: lado maior em 2000px, JPEG 0,8.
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

export async function compressImage(file: File): Promise<PendingAttachment> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageDecodeError();
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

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
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
  );
  if (!blob) throw new ImageDecodeError();

  // Imagem pequena já otimizada pode crescer ao recomprimir: fica a original.
  if (blob.size >= file.size && isAttachmentMimeType(file.type)) {
    return { blob: file, name: file.name, mimeType: file.type, size: file.size };
  }

  return {
    blob,
    name: replaceExtension(file.name, "jpg"),
    mimeType: "image/jpeg",
    size: blob.size,
  };
}
