// 6.1: works of other people that are part of the app, with their authors and licences. The list feeds the "credits and
// licences" window and THIRD_PARTY.md (written by scripts/licences.mjs).

export interface Credit {
  /** What it is called, who made it, and what the app uses it for (Hebrew, for the window). */
  name: string; by: string; use: string;
  licence: string; url: string;
  /** What was changed in it (some licences ask to say so). */
  changes?: string;
}

export const CREDITS: Credit[] = [
  {
    name: 'Intel Open Image Denoise', by: 'Intel Corporation', use: 'רשת הנוירונים שמנקה את הגרעיניות ברינדור המקצועי (המשקלים בלבד; התוכנה שמריצה אותם נכתבה עבור ArchiCut AI)',
    licence: 'Apache License 2.0', url: 'https://github.com/RenderKit/oidn-weights', changes: 'the numbers of the "rt_hdr_calb_cnrm" network were rounded to 10 bits and packed',
  },
];

/** Libraries inside the app (npm packages); their licence texts are collected by scripts/licences.mjs. */
export const LIBRARIES = [
  'react', 'react-dom', 'scheduler', 'three', 'zustand', 'idb-keyval', 'pdfjs-dist', 'jspdf', 'svg2pdf.js', 'cssesc', 'font-family-papandreou', 'specificity', 'svgpath',
  'html2canvas', 'canvg', 'dompurify', 'fflate', 'polygon-clipping', 'robust-predicates', 'splaytree', '@fontsource/rubik',
];
