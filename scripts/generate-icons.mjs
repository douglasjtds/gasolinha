import sharp from "sharp";
import { mkdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

const SHORTEN_ICON = resolve(root, "public/icons/shortenIcon.png");
const LONG_ICON = resolve(root, "public/icons/longIcon.png");

async function generateIcons() {
  // 1. Trim whitespace from the square icon
  const trimmed = await sharp(SHORTEN_ICON).trim().toBuffer({ resolveWithObject: true });
  console.log(`Trimmed shortenIcon: ${trimmed.info.width}x${trimmed.info.height}`);

  // 2. Pad to square with transparent background (add ~12.5% for maskable safe zone)
  const maxDim = Math.max(trimmed.info.width, trimmed.info.height);
  const paddedSize = Math.round(maxDim * 1.25);

  const squareIcon = await sharp(trimmed.data)
    .resize(paddedSize, paddedSize, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    })
    .toBuffer();

  console.log(`Square padded icon: ${paddedSize}x${paddedSize}`);

  // 3. Generate all sizes from the square icon
  const sizes = [
    { size: 512, output: resolve(root, "public/icons/icon-512x512.png") },
    { size: 192, output: resolve(root, "public/icons/icon-192x192.png") },
    { size: 96, output: resolve(root, "public/icons/icon-96x96.png") },
    { size: 180, output: resolve(root, "public/apple-touch-icon.png") },
    { size: 48, output: resolve(root, "app/icon.png") },
  ];

  for (const { size, output } of sizes) {
    mkdirSync(dirname(output), { recursive: true });
    await sharp(squareIcon).resize(size, size).png().toFile(output);
    console.log(`Generated: ${output} (${size}x${size})`);
  }

  // 4. Trim whitespace from the long icon for header use
  const longTrimmed = await sharp(LONG_ICON).trim().toBuffer({ resolveWithObject: true });
  console.log(`Trimmed longIcon: ${longTrimmed.info.width}x${longTrimmed.info.height}`);

  await sharp(longTrimmed.data)
    .png()
    .toFile(resolve(root, "public/icons/longIcon-trimmed.png"));
  console.log(`Generated: public/icons/longIcon-trimmed.png`);

  console.log("\nAll icons generated successfully!");
}

generateIcons().catch((err) => {
  console.error("Error generating icons:", err);
  process.exit(1);
});
