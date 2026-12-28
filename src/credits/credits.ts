// 6.1: works of other people that are part of the app, with their authors and licences. The list feeds the "credits and
// licences" window and THIRD_PARTY.md (written by scripts/licences.mjs).

export interface Credit {
  /** What it is called, who made it, and what the app uses it for (Hebrew, for the window). */
  name: string; by: string; use: string;
  licence: string; url: string;
  /** Where the licence itself can be read. */
  licenceUrl?: string;
  /** What was changed in it (some licences ask to say so). */
  changes?: string;
}

export const CREDITS: Credit[] = [
  {
    name: 'Intel Open Image Denoise', by: 'Intel Corporation', use: 'רשת הנוירונים שמנקה את הגרעיניות ברינדור המקצועי (המשקלים בלבד; התוכנה שמריצה אותם נכתבה עבור ArchiCut AI)',
    licence: 'Apache License 2.0', url: 'https://github.com/RenderKit/oidn-weights', changes: 'the numbers of the "rt_hdr_calb_cnrm" network were rounded to 10 bits and packed',
  },
  {
    name: 'Amazon Berkeley Objects (ABO)', by: '3D models and data: Amazon.com. Dataset built by Matthieu Guillaumin, Thomas Dideriksen, Kenan Deng, Himanshu Arora (Amazon.com), Jasmine Collins and Jitendra Malik (UC Berkeley)',
    use: 'רוב הדגמים המפורטים בספרייה: ספות, מיטות, שולחנות, כיסאות, ארונות, מנורות, שטיחים ואביזרים; וגם צילומי עץ, שיש, בטון, בד ועור שמהם מורכבים החומרים. השמות העבריים כלליים, ואין לאמזון קשר לתוכנה או חסות עליה',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', url: 'https://amazon-berkeley-objects.s3.amazonaws.com/index.html',
    changes: 'changed for this app: fewer triangles, smaller pictures, turned and set to the size of the item, split into parts by material, named by what they are; plan symbols and photos were made from the changed models; pictures of materials were cut, evened out, closed so that they repeat without a seam, and recoloured in the app',
  },
  {
    name: 'Poly Haven', by: 'Poly Haven and its artists', use: '14 דגמים בספרייה: אגרטלים, ספרים, צמחים, תמונות ממוסגרות, ספריות, מנורה ופינת קפה לגינה; וגם צילומי טיח, בטון, אבן חול, אדמה וקליפת עץ, וצילומי שמיים שמהם נלקחו צורות העננים',
    licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', url: 'https://polyhaven.com',
    changes: 'fewer triangles, smaller pictures, split into parts by material; pictures of materials were evened out; the shapes of the clouds were taken out of photographs of whole skies and are lit by the app',
  },
  {
    name: 'ambientCG', by: 'Lennart Demes', use: 'צילום המתכת המוברשת',
    licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', url: 'https://ambientcg.com', changes: 'cut, evened out and closed so that it repeats without a seam',
  },
];

/** Libraries inside the app (npm packages); their licence texts are collected by scripts/licences.mjs. */
export const LIBRARIES = [
  'react', 'react-dom', 'scheduler', 'three', 'zustand', 'idb-keyval', 'pdfjs-dist', 'jspdf', 'svg2pdf.js', 'cssesc', 'font-family-papandreou', 'specificity', 'svgpath',
  'html2canvas', 'canvg', 'dompurify', 'fflate', 'polygon-clipping', 'robust-predicates', 'splaytree', '@fontsource/rubik',
];
