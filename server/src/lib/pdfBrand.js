/** Alokdaar logo and seal for PDFKit documents (award letter, donation receipt). */
import { fileURLToPath } from 'node:url';

const SEAL_PATH = fileURLToPath(new URL('../assets/award-seal.png', import.meta.url));






// ============================================================================
// LOGO
// CODE SEGMENT 352 - put the logo on a new PDF: drawBrandMark(doc, x, y, size).
// ============================================================================
/** The brand mark as vectors, so it prints sharp. Same shapes as client BrandMark.jsx (64 x 64). */
export function drawBrandMark(doc, x, y, size) {
  const tile = '#2C3B26';
  doc.save().translate(x, y).scale(size / 64);
  doc.roundedRect(0, 0, 64, 64, 16).fill(tile);
  doc.path('M32 9C38.5 17 41.5 23.5 37.6 29.6C35.6 32.6 28.4 32.6 26.4 29.6C22.5 23.5 25.5 17 32 9Z').fill('#F0B429');
  doc.path('M32 18.5C34.8 22.4 35.8 25.5 34.2 28C33.2 29.5 30.8 29.5 29.8 28C28.2 25.5 29.2 22.4 32 18.5Z').fill('#FFF4D6');
  doc.path('M9 37C17 33.2 25 34 32 39.5V52.5C25 47.6 17 47 9 50Z').fill('#A9C89A');
  doc.path('M55 37C47 33.2 39 34 32 39.5V52.5C39 47.6 47 47 55 50Z').fill('#E3EEDB');
  doc.path('M32 39.5V52.5').lineWidth(1.6).lineCap('round').stroke(tile);
  doc.restore();
}






// ============================================================================
// ROUND SEAL
// CODE SEGMENT 353 - put the seal on a new PDF: drawSeal(doc, x, y, size).
// ============================================================================
/** The round seal, with the name set along its slanted centre band. */
export function drawSeal(doc, x, y, size) {
  doc.image(SEAL_PATH, x, y, { width: size, height: size });
  const cx = x + size * 0.5;
  const cy = y + size * 0.497;
  const fontSize = size * 0.098;
  doc.save().rotate(-10.8, { origin: [cx, cy] });
  doc.font('Helvetica-Bold').fontSize(fontSize).fillColor('#3B2A7E')
    .text('ALOKDAAR', cx - size / 2, cy - fontSize * 0.36, { width: size, align: 'center', lineBreak: false });
  doc.restore();
}
