import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';
import { config } from '../config/index.js';
import exifReader from 'exif-reader';

const { dir: uploadsDir, image: imageConfig } = config.uploads;

const MEDIUM_WIDTH = 800;

/**
 * Process an uploaded image:
 * - Resize to max width (full) + medium variant (~800px) + thumbnail (square crop)
 * - Convert to WebP
 * - Strip EXIF metadata
 *
 * @param {string} inputPath - Path to uploaded temp file
 * @param {string} subDir - Subdirectory (e.g. 'contacts/uuid' or 'posts/uuid')
 * @param {string} filename - Base filename (without extension)
 * @returns {{ filePath: string, mediumPath: string, thumbnailPath: string }}
 */
export async function processImage(inputPath, subDir, filename, { keepOriginal = false } = {}) {
  const outDir = path.join(uploadsDir, subDir);
  await fs.mkdir(outDir, { recursive: true });

  const mainFile = `${filename}.webp`;
  const mediumFile = `${filename}_medium.webp`;
  const thumbFile = `${filename}_thumb.webp`;
  const mainPath = path.join(outDir, mainFile);
  const mediumPath = path.join(outDir, mediumFile);
  const thumbPath = path.join(outDir, thumbFile);

  // Main image: resize + webp + strip metadata
  // failOn:'none' tolerates partially corrupted JPEGs (e.g. invalid SOS headers)
  await sharp(inputPath, { failOn: 'none' })
    .rotate() // auto-rotate based on EXIF
    .resize(imageConfig.maxWidth, null, { withoutEnlargement: true })
    .webp({ quality: imageConfig.quality })
    .toFile(mainPath);

  // Medium variant: ~800px wide, good for inline timeline display
  await sharp(inputPath, { failOn: 'none' })
    .rotate()
    .resize(MEDIUM_WIDTH, null, { withoutEnlargement: true })
    .webp({ quality: imageConfig.quality })
    .toFile(mediumPath);

  // Thumbnail: square crop + webp
  await sharp(inputPath, { failOn: 'none' })
    .rotate()
    .resize(imageConfig.thumbnailSize, imageConfig.thumbnailSize, { fit: 'cover' })
    .webp({ quality: imageConfig.quality })
    .toFile(thumbPath);

  // Clean up temp file (unless keepOriginal)
  if (!keepOriginal) {
    await fs.unlink(inputPath).catch(() => {});
  }

  // Return web-accessible paths
  return {
    filePath: `/uploads/${subDir}/${mainFile}`,
    mediumPath: `/uploads/${subDir}/${mediumFile}`,
    thumbnailPath: `/uploads/${subDir}/${thumbFile}`,
  };
}

/** The file on disk behind a web path (/uploads/…), never outside the uploads folder. */
function uploadedFile(filePath) {
  const rel = filePath.replace(/^\/uploads\//, '');
  const absPath = path.resolve(uploadsDir, rel);
  if (!absPath.startsWith(path.resolve(uploadsDir) + path.sep)) throw new Error('Outside uploads');
  return absPath;
}

/**
 * A square piece of a stored picture around a box given in fractions of it (a tag on a
 * photo), written as a new picture (full, medium, thumbnail) under `subDir`: a profile
 * picture cut from a family photo, without anyone uploading it again. Room is left around
 * the box, as a portrait has, as far as the picture allows.
 * @param {string} filePath - Web path of the photo, e.g. /uploads/posts/uuid/media_0.webp
 * @param {{ x: number, y: number, w: number, h: number }} box - Fractions (0–1) of the photo
 * @returns {Promise<{ filePath: string, mediumPath: string, thumbnailPath: string }>}
 */
export async function cropSquareAs(filePath, box, subDir, filename) {
  const input = await fs.readFile(uploadedFile(filePath));
  const { width = 0, height = 0 } = await sharp(input, { failOn: 'none' }).metadata();
  if (!width || !height) throw new Error('Not a picture');
  const side = Math.max(1, Math.round(Math.min(Math.max(box.w * width, box.h * height) * 1.4, width, height)));
  const cx = (box.x + box.w / 2) * width;
  const cy = (box.y + box.h / 2) * height;
  const left = Math.round(Math.min(Math.max(cx - side / 2, 0), width - side));
  const top = Math.round(Math.min(Math.max(cy - side / 2, 0), height - side));
  const piece = await sharp(input, { failOn: 'none' })
    .extract({ left, top, width: side, height: side })
    .toBuffer();
  return processImage(piece, subDir, filename, { keepOriginal: true });
}

/**
 * Rotate an image 90° clockwise into new files (full, medium, thumb), next to the old ones,
 * which are left for the caller to remove. New names, so browsers that cached the old
 * picture (uploads are cached for a day) fetch the turned one.
 * @param {string} filePath - Web path e.g. /uploads/posts/uuid/media_0.webp
 * @returns {Promise<{ filePath: string, mediumPath: string | null, thumbnailPath: string }>}
 */
export async function rotateImageAs(filePath) {
  const absPath = uploadedFile(filePath);
  const dir = path.dirname(absPath);
  const ext = path.extname(absPath);
  const base = path.basename(absPath, ext);
  // media_1_2 → media_1_2_r<time>; turned again, the old mark is replaced
  const next = `${base.replace(/_r\d+$/, '')}_r${Date.now()}`;
  const webDir = path.posix.dirname(filePath);
  const oldMedium = path.join(dir, `${base}_medium${ext}`);

  const mainBuf = await sharp(await fs.readFile(absPath), { failOn: 'none' })
    .rotate(90)
    .webp({ quality: imageConfig.quality })
    .toBuffer();
  await fs.writeFile(path.join(dir, `${next}.webp`), mainBuf);

  // The medium picture, when there is one
  let mediumPath = null;
  try {
    const medBuf = await sharp(await fs.readFile(oldMedium), { failOn: 'none' })
      .rotate(90)
      .webp({ quality: imageConfig.quality })
      .toBuffer();
    await fs.writeFile(path.join(dir, `${next}_medium.webp`), medBuf);
    mediumPath = `${webDir}/${next}_medium.webp`;
  } catch {
    // none, or unreadable: the full picture is used instead
  }

  await sharp(mainBuf, { failOn: 'none' })
    .resize(imageConfig.thumbnailSize, imageConfig.thumbnailSize, { fit: 'cover' })
    .webp({ quality: imageConfig.quality })
    .toFile(path.join(dir, `${next}_thumb.webp`));

  return {
    filePath: `${webDir}/${next}.webp`,
    mediumPath,
    thumbnailPath: `${webDir}/${next}_thumb.webp`,
  };
}

/**
 * Extract date and GPS from image EXIF metadata.
 * Uses exif-reader for full EXIF parsing including GPS coordinates.
 * @param {string} inputPath - Path to image file
 * @returns {{ date: string|null, latitude: number|null, longitude: number|null }}
 */
export async function extractImageMetadata(inputPath) {
  try {
    const meta = await sharp(inputPath, { failOn: 'none' }).metadata();
    if (!meta.exif) return { date: null, latitude: null, longitude: null };

    const exif = exifReader(meta.exif);

    // Date: prefer DateTimeOriginal, fall back to DateTime
    let date = null;
    const dateObj = exif.Photo?.DateTimeOriginal || exif.Image?.DateTime || exif.exif?.DateTimeOriginal;
    if (dateObj instanceof Date && !isNaN(dateObj.getTime())) {
      date = dateObj.toISOString().split('T')[0];
    }

    // GPS coordinates
    let latitude = null, longitude = null;
    const gps = exif.GPSInfo || exif.gps;
    if (gps?.GPSLatitude && gps?.GPSLongitude) {
      latitude = dmsToDecimal(gps.GPSLatitude, gps.GPSLatitudeRef);
      longitude = dmsToDecimal(gps.GPSLongitude, gps.GPSLongitudeRef);
    }

    return { date, latitude, longitude };
  } catch {
    return { date: null, latitude: null, longitude: null };
  }
}

// Convert GPS DMS (degrees/minutes/seconds) to decimal
function dmsToDecimal(dms, ref) {
  if (!Array.isArray(dms) || dms.length < 3) return null;
  let decimal = dms[0] + dms[1] / 60 + dms[2] / 3600;
  if (ref === 'S' || ref === 'W') decimal = -decimal;
  return Math.round(decimal * 10000000) / 10000000;
}
