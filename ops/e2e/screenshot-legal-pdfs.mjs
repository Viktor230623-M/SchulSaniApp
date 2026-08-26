#!/usr/bin/env node
/**
 * Screenshot all legal PDFs for visual verification.
 * Uses Playwright to render PDFs in a browser and capture screenshots.
 */
import { chromium } from 'playwright';
import { readdir, mkdir } from 'fs/promises';
import { join, basename } from 'path';

const PDF_DIR = '/tmp/legal-pdf-check';
const SHOT_DIR = '/tmp/legal-pdf-shots';

async function main() {
  await mkdir(SHOT_DIR, { recursive: true });
  const files = (await readdir(PDF_DIR)).filter(f => f.endsWith('.pdf')).sort();
  
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setViewportSize({ width: 900, height: 1200 });

  for (const file of files) {
    const pdfPath = join(PDF_DIR, file);
    const name = basename(file, '.pdf');
    
    // Convert PDF to images using pdf.js via page.goto
    // We'll use a simple HTML wrapper that embeds the PDF
    const html = `<!DOCTYPE html>
<html><head><style>
  body { margin: 0; background: #f0f0f0; display: flex; justify-content: center; }
  embed { width: 800px; height: 1100px; }
</style></head><body>
  <embed src="file://${pdfPath}" type="application/pdf" />
</body></html>`;
    
    await page.setContent(html);
    await page.waitForTimeout(2000);
    
    // Take screenshot
    await page.screenshot({ 
      path: join(SHOT_DIR, `${name}.png`),
      fullPage: false
    });
    console.log(`Screenshot: ${name}.png`);
  }

  await browser.close();
  console.log('Done. Screenshots in', SHOT_DIR);
}

main().catch(e => { console.error(e); process.exit(1); });
