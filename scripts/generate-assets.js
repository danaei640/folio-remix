import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { Resvg } from '@resvg/resvg-js';

const rootDir = process.cwd();
const publicDir = path.join(rootDir, 'public');
const tauriIconsDir = path.join(rootDir, 'src-tauri', 'icons');

if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });
if (!fs.existsSync(tauriIconsDir)) fs.mkdirSync(tauriIconsDir, { recursive: true });

const BOOK_PATH = `M3.36328,60.5117 L8.53125,60.5117 C10.6914,60.5117 11.8945,59.2812 11.8945,57.1484 L11.8945,10.9648 C11.8945,8.80469 10.6914,7.57422 8.53125,7.57422 L3.36328,7.57422 C1.17578,7.57422 0,8.80469 0,10.9648 L0,57.1484 C0,59.2812 1.17578,60.5117 3.36328,60.5117 Z M18.457,60.5117 L29.5312,60.5117 C31.7188,60.5117 32.8945,59.2812 32.8945,57.1484 L32.8945,20.2891 C32.8945,18.1562 31.7188,16.9258 29.5312,16.9258 L18.457,16.9258 C16.2695,16.9258 15.0664,18.1562 15.0664,20.2891 L15.0664,57.1484 C15.0664,59.2812 16.2695,60.5117 18.457,60.5117 Z M21.0547,26.6875 C20.0703,26.6875 19.332,25.9492 19.332,24.9922 C19.332,24.0625 20.0703,23.3242 21.0547,23.3242 L26.9883,23.3242 C27.9453,23.3242 28.6562,24.0625 28.6562,24.9922 C28.6562,25.9492 27.9453,26.6875 26.9883,26.6875 L21.0547,26.6875 Z M21.0547,54.1406 C20.0703,54.1406 19.332,53.4023 19.332,52.4453 C19.332,51.5156 20.0703,50.7773 21.0547,50.7773 L26.9883,50.7773 C27.9453,50.7773 28.6562,51.5156 28.6562,52.4453 C28.6562,53.4023 27.9453,54.1406 26.9883,54.1406 L21.0547,54.1406 Z M39.457,60.5117 L46.2109,60.5117 C48.3984,60.5117 49.5742,59.2812 49.5742,57.1484 L49.5742,3.39062 C49.5742,1.23047 48.3984,0 46.2109,0 L39.457,0 C37.2695,0 36.0938,1.23047 36.0938,3.39062 L36.0938,57.1484 C36.0938,59.2812 37.2695,60.5117 39.457,60.5117 Z M58.0508,60.6484 L62.4531,60.0195 C64.5859,59.7461 65.625,58.4336 65.3789,56.2734 L60.1562,10.9102 C59.9102,8.77734 58.625,7.65625 56.4375,7.95703 L52.0625,8.58594 C49.9023,8.85938 48.8633,10.1719 49.1094,12.3047 L54.3594,57.668 C54.6055,59.8008 55.8906,60.9219 58.0508,60.6484 Z`;

// Variant 1: Base Logo (Tight 66x63 viewBox with reinforced stroke for Black weight matching)
const logoSvg = `<svg width="66" height="63" viewBox="0 0 66 63" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="folio-grad-brand" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.95" />
      <stop offset="100%" stop-color="#1E40AF" />
    </linearGradient>
  </defs>
  <path d="${BOOK_PATH}" fill="url(#folio-grad-brand)" stroke="url(#folio-grad-brand)" stroke-width="0.5" stroke-linejoin="round" fill-rule="nonzero" />
</svg>`;

// Variant 2: App Icon with Dual-Color Gradient Background & White Books (Enlarged books for maximum presence)
const logoGradientBgSvg = `<svg width="1024" height="1024" viewBox="0 0 1024 1024" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="folio-bg-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8" />
      <stop offset="50%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#1E3A8A" />
    </linearGradient>
    <filter id="folio-shadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="16" stdDeviation="24" flood-color="#0F172A" flood-opacity="0.32" />
    </filter>
  </defs>
  <!-- Squircle / Rounded Background -->
  <rect x="0" y="0" width="1024" height="1024" rx="224" fill="url(#folio-bg-gradient)" />
  <!-- Subtle Inner Specular Highlight -->
  <rect x="4" y="4" width="1016" height="1016" rx="220" stroke="white" stroke-width="4" stroke-opacity="0.25" fill="none" />
  <!-- Center Book Glyph with Drop Shadow and Enhanced Scale (~18% larger footprint) -->
  <g filter="url(#folio-shadow)" transform="translate(157, 175) scale(10.8)">
    <path d="${BOOK_PATH}" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="0.6" stroke-linejoin="round" fill-rule="nonzero" />
  </g>
</svg>`;

// Variant 3: Dark Mode Variant
const logoDarkSvg = `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="folio-dark-books" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8" />
      <stop offset="100%" stop-color="#60A5FA" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="512" height="512" rx="112" fill="#0B111E" stroke="#1E293B" stroke-width="8" />
  <g transform="translate(78, 87) scale(5.4)">
    <path d="${BOOK_PATH}" fill="url(#folio-dark-books)" stroke="url(#folio-dark-books)" stroke-width="0.5" stroke-linejoin="round" fill-rule="nonzero" />
  </g>
</svg>`;

// Variant 4: Light Mode Variant
const logoLightSvg = `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="folio-light-books" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1E40AF" />
      <stop offset="100%" stop-color="#1E3A8A" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="512" height="512" rx="112" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="8" />
  <g transform="translate(78, 87) scale(5.4)">
    <path d="${BOOK_PATH}" fill="url(#folio-light-books)" stroke="url(#folio-light-books)" stroke-width="0.5" stroke-linejoin="round" fill-rule="nonzero" />
  </g>
</svg>`;

// Variant 5: Solid Brand Color (Transparent Background)
const logoSolidSvg = `<svg width="66" height="63" viewBox="0 0 66 63" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="${BOOK_PATH}" fill="#1E40AF" stroke="#1E40AF" stroke-width="0.5" stroke-linejoin="round" fill-rule="nonzero" />
</svg>`;

// Variant 6: White on Transparent
const logoWhiteSvg = `<svg width="66" height="63" viewBox="0 0 66 63" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="${BOOK_PATH}" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="0.5" stroke-linejoin="round" fill-rule="nonzero" />
</svg>`;

// Variant 7: Responsive SVG Favicon (+15% larger footprint, reinforced stroke for optical balance with tab title)
const faviconSvg = `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="fav-grad-light" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#1E3A8A" />
    </linearGradient>
    <linearGradient id="fav-grad-dark" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8" />
      <stop offset="100%" stop-color="#60A5FA" />
    </linearGradient>
  </defs>
  <style>
    .book-glyph { fill: url(#fav-grad-light); stroke: #1E3A8A; stroke-width: 0.8; }
    @media (prefers-color-scheme: dark) {
      .book-glyph { fill: url(#fav-grad-dark); stroke: #38BDF8; stroke-width: 0.8; }
    }
  </style>
  <g transform="translate(4.5, 5.8) scale(0.835)">
    <path class="book-glyph" d="${BOOK_PATH}" fill-rule="nonzero" stroke-linejoin="round" />
  </g>
</svg>`;

// Dedicated high-contrast standalone Favicon raster base (for 16x16, 32x32, 48x48 ICO)
const faviconRasterSvg = `<svg width="128" height="128" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="fav-raster-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8" />
      <stop offset="100%" stop-color="#1E40AF" />
    </linearGradient>
  </defs>
  <g transform="translate(8.8, 11.2) scale(1.68)">
    <path d="${BOOK_PATH}" fill="url(#fav-raster-grad)" stroke="#1E40AF" stroke-width="1.2" stroke-linejoin="round" fill-rule="nonzero" />
  </g>
</svg>`;

console.log('Writing SVG variants to public/ ...');
fs.writeFileSync(path.join(publicDir, 'logo.svg'), logoSvg);
fs.writeFileSync(path.join(publicDir, 'logo-gradient-bg.svg'), logoGradientBgSvg);
fs.writeFileSync(path.join(publicDir, 'logo-dark.svg'), logoDarkSvg);
fs.writeFileSync(path.join(publicDir, 'logo-light.svg'), logoLightSvg);
fs.writeFileSync(path.join(publicDir, 'logo-solid.svg'), logoSolidSvg);
fs.writeFileSync(path.join(publicDir, 'logo-white.svg'), logoWhiteSvg);
fs.writeFileSync(path.join(publicDir, 'favicon.svg'), faviconSvg);

// Render PNGs
function renderPng(svgContent, targetPath, size) {
  const resvg = new Resvg(svgContent, {
    fitTo: { mode: 'width', value: size }
  });
  const pngData = resvg.render().asPng();
  fs.writeFileSync(targetPath, pngData);
  console.log(`Rendered: ${path.relative(rootDir, targetPath)} (${size}x${size})`);
}

console.log('\nRendering Web PNG Assets...');
renderPng(logoGradientBgSvg, path.join(publicDir, 'app-icon.png'), 1024);
renderPng(faviconRasterSvg, path.join(publicDir, 'favicon-16x16.png'), 16);
renderPng(faviconRasterSvg, path.join(publicDir, 'favicon-32x32.png'), 32);
renderPng(logoGradientBgSvg, path.join(publicDir, 'apple-touch-icon.png'), 180);
renderPng(logoGradientBgSvg, path.join(publicDir, 'android-chrome-192x192.png'), 192);
renderPng(logoGradientBgSvg, path.join(publicDir, 'android-chrome-512x512.png'), 512);

// Generate multi-resolution favicon.ico via Python PIL using both rasterized 16 and 32 sizes
console.log('\nGenerating multi-resolution favicon.ico...');
execSync(`python3 -c "
from PIL import Image
im16 = Image.open('public/favicon-16x16.png')
im32 = Image.open('public/favicon-32x32.png')
im_app = Image.open('public/app-icon.png')
im32.save('public/favicon.ico', format='ICO', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64)])
print('favicon.ico successfully generated with increased optical weight.')
"`, { stdio: 'inherit' });

// Generate Web App Manifest
const webManifest = {
  name: "فولیو — نشریه هنر، تاریخ و فرهنگ",
  short_name: "Folio",
  description: "سامانه خودمیزبان نشر تک‌نگاری‌های هنر و تاریخ، استودیو نگارش تعاملی و بایگانی اسناد با پشتیبانی کامل از زبان فارسی.",
  start_url: "/",
  display: "standalone",
  background_color: "#F8FAFC",
  theme_color: "#1E40AF",
  icons: [
    {
      src: "/favicon-32x32.png",
      sizes: "32x32",
      type: "image/png"
    },
    {
      src: "/android-chrome-192x192.png",
      sizes: "192x192",
      type: "image/png"
    },
    {
      src: "/android-chrome-512x512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "any maskable"
    }
  ]
};
fs.writeFileSync(path.join(publicDir, 'site.webmanifest'), JSON.stringify(webManifest, null, 2));
console.log('Generated public/site.webmanifest');

// Regenerate all Tauri Icons with the updated, bolder master artwork
console.log('\nRegenerating all Tauri visual assets with tauri-cli...');
execSync(`pnpm tauri icon public/app-icon.png -o src-tauri/icons`, { stdio: 'inherit' });

console.log('\nAll visual assets successfully refreshed with enhanced sizes and optical weights!');
